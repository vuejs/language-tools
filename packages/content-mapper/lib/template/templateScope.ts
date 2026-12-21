import * as CompilerDOM from '@vue/compiler-dom';
import { camelize, capitalize, isBuiltInDirective } from '@vue/shared';
import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import { hyphenateTag } from '../names.js';
import { collectBindingNames } from '../script/bindingPatterns.js';
import type { IR, IRBlock, IRStyle, IRTemplate, TypeScript, VueCompilerOptions } from '../types.js';
import { getNodeText, getStartEnd, isStringLiteralLike } from '../typescript/nodes.js';
import { getTypeScriptASTs } from '../typescript/typescriptAST.js';
import {
	type ExpressionScope,
	forEachDeclarations,
	isLiteralWhitelisted,
	shouldIdentifierSkipped,
	statementsGoOn,
} from './bindingReferences.js';
import { DecodedOffsets } from './characterReferences.js';
import {
	getComponentIsBinding,
	getDynamicArgExpression,
	getModelPropName,
	getTemplateRef,
	normalizeAttributeValue,
} from './elements.js';
import { getWrittenTagOffsets } from './elementTag.js';
import { type ExpressionRepair, repairExpression } from './expressionRepair.js';
import { forEachElementNode } from './forEachTemplateNode.js';
import {
	getHandlerForm,
	getVForAliasesCode,
	type HandlerForm,
	parseInterpolationNode,
	parseVForNode,
	readVForAliases,
	type VForAliases,
} from './templateExpressions.js';

export interface InlayHintInfo {
	blockName: string;
	offset: number;
	setting: string;
	label: string;
	tooltip?: string;
	paddingRight?: boolean;
	paddingLeft?: boolean;
}

/**
 * A read of the template of a variable that the expression does not declare itself: a property of the template context,
 * a setup binding, or a variable that a block of the template declares, like the alias of a `v-for`.
 */
export interface VariableAccess {
	name: string;
	/** The offset of the name in the template's content. */
	offset: number;
	/** Of a variable that a block of the template declares, the offset in the template's content of its declaration. */
	declaration?: number;
	/** Whether the template writes the variable: assigns it, increments or decrements it, or binds it with `v-model`. */
	model: boolean;
}

/** An identifier that a template expression references, at its offset in the code of the expression. */
export interface TemplateReference {
	name: string;
	offset: number;
	/**
	 * The end of the code that the reference takes, where its name ends. A name that the code misses takes the blanks
	 * and comments up to the next token, where TypeScript reports it.
	 */
	end: number;
	/** The name of a shorthand property assignment, like `{ name }`. */
	isShorthand: boolean;
	inTypeQuery: boolean;
	/** The callee of a `new` expression. */
	isNewOperand: boolean;
	/**
	 * A local of the expression or of a block scope around it, or a global: the code reads the name as is. The name
	 * is empty where the code may go on with one and is as written: a statement, argument or array element that it
	 * leaves out, and the blanks around an expression or a statement.
	 */
	local: boolean;
	/**
	 * A member of the nearest block scope, which completes the name. A name that the expression itself declares, like
	 * the parameter of a callback, is a member that the block scope does not list: it is among `expressionLocals`.
	 */
	member: boolean;
	/**
	 * Of a member with a name, the number of chars before the name that are its place too: the blanks after the token
	 * before it, where a name may be typed as at its start.
	 */
	leading?: number;
	/** Of a member, the names that the expression declares around it, which the block scope does not list. */
	expressionLocals?: string[];
	/** The body whose statement the reference starts, a statement of its own: an inline handler or a function. */
	statementStart?: 'handler' | 'function' | 'async function';
	/** Whether the name is missing where an argument, an array element or the value of a property is. */
	isMissingValue?: boolean;
}

/** The identifiers that the code of a template expression, or an identifier like a component tag, references. */
export interface TemplateExpression {
	code: string;
	references: TemplateReference[];
	/** The code does not parse as the code generation writes it, like `foo.` or `foo(` being typed. */
	hasError: boolean;
	/** How the code is written where it does not parse and what is wrong is at its end. */
	repair?: ExpressionRepair;
	/** The offsets in the code where a name is missing that no reference names, like the name of a member. */
	missingNames?: number[];
	/** Of a narrowing position, whether the code accesses a property, like `a.b` or `a[b]`. */
	accessesProperty?: boolean;
}

/** The parameters of a slot, as the expression `code` at `start` of the template: an arrow function. */
export interface SlotParameters {
	code: string;
	start: number;
	/** The range in `code` of the type annotation of each parameter, if it has one. */
	types: ([start: number, end: number] | undefined)[];
}

/** A `:class` binding: the syntax tree of its code in parentheses, and the offsets of the code in the source. */
export interface ClassBinding {
	ast: ts.SourceFile;
	offsets: DecodedOffsets;
}

export type TemplateExpressions = ReadonlyMap<IRBlock, ReadonlyMap<number, TemplateExpression>>;

export interface TemplateScopeMember {
	name: string;
	/** The block that references the member. */
	block: IRBlock;
	offset: number;
	/**
	 * The source that the member takes: its name as written, like the hyphenated `v-my-dir` of `vMyDir`, or the blanks
	 * and comments before a name that the code misses.
	 */
	sourceName: string;
	/**
	 * Of a member with no name, the offsets in the block where a name may be typed: where the code misses a name, or
	 * around an expression or a statement, its `sourceName` outside comments.
	 */
	blanks?: number[];
	/** Of a name, the number of chars of the block before it that are its place too: blanks as the code has them. */
	leading?: number;
	/** The name of a shorthand property, at whose start the code before it completes the keys of the object. */
	isShorthand?: boolean;
}

/** The template, a `v-for`, a slot, an inline handler, or the styles. */
export interface TemplateBlockScope {
	/** The names that the block scope declares, like the aliases of a `v-for`. */
	declared: ReadonlySet<string>;
	/** The references that the block scope lists, in the order of their first reference. */
	members: TemplateScopeMember[];
	/**
	 * The expressions that have no nearer block scope, by their offset in the block. Another block scope can have the
	 * same source with other references: the body of a pug mixin is in the scope of each of its calls.
	 */
	expressions: TemplateExpressions;
	/**
	 * The declared names of the block scope and the block scopes around it that their members reference when the
	 * block scope ends, and the names that the code of the block scope always reads, like `$event`.
	 */
	locals: string[];
}

/**
 * The node a block scope belongs to: the template, the styles, a `v-for`, the element of a slot, or the directive
 * of an inline handler.
 */
export type TemplateBlockScopeOwner =
	| IRTemplate
	| readonly IRStyle[]
	| CompilerDOM.ForNode
	| CompilerDOM.ElementNode
	| CompilerDOM.DirectiveNode;

export type TemplateScope = ReturnType<typeof collectTemplateScope>;

/** An element with a static `ref`: the name of the ref, its offset, and whether a `v-for` repeats the element. */
export interface TemplateRef {
	node: CompilerDOM.ElementNode;
	offset: number;
	inVFor: boolean;
}

/** A read of a slot by a static name, like `$slots.icon` or `$slots['icon']`: the name, and its offset. */
export interface TemplateSlotRead {
	name: string;
	offset: number;
}

/** A slot outlet with a static name, or the default one: the offset of the name, and the range of the tag name. */
export interface TemplateSlot {
	node: CompilerDOM.ElementNode;
	name: string;
	offset?: number;
	tagRange: [start: number, end: number];
}

export interface TemplateScopeOptions {
	vueCompilerOptions: VueCompilerOptions;
	isVapor: boolean;
	setupBindings: Set<string>;
	setupConsts: Set<string>;
	setupRefs: Set<string>;
	/** The setup bindings that a template directive refers to by its name, like `vFoo` for `v-foo`. */
	localDirectives: Set<string>;
	hasDefineSlots: boolean;
}

export const directiveCommentRE = /^<!--\s*@vue-(?<name>[-\w]+)\b(?<content>[\s\S]*)-->$/;

const identifierRE = /^[a-zA-Z_$][0-9a-zA-Z_$]*$/;

class Scope extends Set<string> implements ExpressionScope {
	scopes: Scope[] = [];

	declare(...names: string[]) {
		for (const name of names) {
			this.add(name);
		}
	}

	end() {
		this.scopes.pop();
	}
}

class BlockScope extends Scope {
	/** Of a `v-for` or a slot, the offset in the template's content of the code that declares its names. */
	declaration?: number;
	read = new Set<string>();
	members: TemplateScopeMember[] = [];
	memberNames = new Set<string>();
	memberOffsets = new Map<IRBlock, Set<number>>();
	/** The offsets of each block where a name may be typed, which members with no name have: each is of one member. */
	blankOffsets = new Map<IRBlock, Set<number>>();
	expressions = new Map<IRBlock, Map<number, TemplateExpression>>();
}

/** A text that the template scope lists to be parsed. */
interface ListedText {
	block: IRBlock;
	text: string;
	/** Set once the list is parsed, before anything reads it. */
	ast?: ts.SourceFile;
}

/**
 * The scope analysis of the template and the style `v-bind()`s, which a TypeScript code generation reads
 * instead of walking the scopes itself: the identifiers that each expression references
 * and whether they are locals or members of a block scope, the block scopes, the names that the block scopes list,
 * the setup bindings that a narrowing position reads, the template's reads of the variables that its expressions do not
 * declare, and the inlay hints of the template. The traversal visits the expressions in the order of the code
 * generation, which reads `blockScopes` by the node of each block scope, and the expressions of a block scope by their
 * offsets.
 *
 * The parser is another process, so the expressions are parsed together: the traversal lists their texts (`list`) and
 * what is to be read from the syntax trees and the scopes, in order (`reads`), which runs once the list is parsed. The
 * texts that depend on a syntax tree are listed in between (`relists`) and take a second request.
 */
export function collectTemplateScope(ts: TypeScript, ir: IR, options: TemplateScopeOptions) {
	const { vueCompilerOptions, isVapor, setupBindings, setupConsts, setupRefs, localDirectives, hasDefineSlots } =
		options;
	const templateNames = new Set<string>();
	const styleNames = new Set<string>();
	const variableAccesses: VariableAccess[] = [];
	const inlayHints: InlayHintInfo[] = [];
	const dotValueBindings = new Set<string>();
	const blockScopes = new Map<TemplateBlockScopeOwner, TemplateBlockScope>();

	let names = templateNames;
	const scopes: Scope[] = [];
	const ctx = { scopes, scope: () => openScope(new Scope()) };
	const dollarVars = new Set<string>();
	const commentBuffer: CompilerDOM.CommentNode[] = [];
	const templateRefs = new Map<string, TemplateRef[]>();
	const slots: TemplateSlot[] = [];
	const dynamicSlots: CompilerDOM.ElementNode[] = [];
	const slotReads: TemplateSlotRead[] = [];
	let readsSlotsDynamically = false;
	const singleRootNodes = new Set<CompilerDOM.ElementNode | null>();
	const rootElements: CompilerDOM.ElementNode[] = [];
	let alwaysSingleRoot = false;
	const alwaysRendered = new Set<CompilerDOM.ElementNode>();
	let components = 0;
	let vForDepth = 0;
	const handlerForms = new Map<CompilerDOM.DirectiveNode, HandlerForm>();
	const vForAliases = new Map<CompilerDOM.ForNode, VForAliases>();
	const slotParameters = new Map<CompilerDOM.DirectiveNode, SlotParameters>();
	const classBindings = new Map<CompilerDOM.DirectiveNode, ClassBinding>();

	let listed: ListedText[] = [];
	const relists: (() => void)[] = [];
	const reads: (() => void)[] = [];

	if (ir.template) {
		const template = ir.template;
		const scope = new BlockScope();
		reads.push(() => openScope(scope));
		if (vueCompilerOptions.inferTemplateDollarSlots) {
			dollarVars.add('$slots');
		}
		if (vueCompilerOptions.inferTemplateDollarAttrs) {
			dollarVars.add('$attrs');
		}
		if (vueCompilerOptions.inferTemplateDollarRefs) {
			dollarVars.add('$refs');
		}
		if (vueCompilerOptions.inferTemplateDollarEl) {
			dollarVars.add('$el');
		}
		if (template.ast) {
			for (const node of collectSingleRootNodes(vueCompilerOptions, template.ast.children)) {
				singleRootNodes.add(node);
			}
			alwaysSingleRoot = hasAlwaysSingleRoot(vueCompilerOptions, template.ast.children);
			for (const node of collectAlwaysRendered(template.ast.children)) {
				alwaysRendered.add(node);
			}
			visitTemplateChild(template, isVapor, template.ast);
			// of the elements that the traversal skips too, whose class names refer to the styles all the same
			for (const node of forEachElementNode(template.ast)) {
				for (const prop of node.props) {
					visitClassBinding(template, prop);
				}
			}
		}
		reads.push(() => closeBlockScope(scope, template));
	}

	if (ir.styles.length) {
		const scope = new BlockScope();
		reads.push(() => {
			names = styleNames;
			openScope(scope);
		});
		for (const style of ir.styles) {
			for (const binding of style.bindings) {
				visitInterpolation(style, binding.text, binding.offset, `(`, `)`);
			}
		}
		reads.push(() => closeBlockScope(scope, ir.styles));
	}

	parseListed();
	for (const relist of relists) {
		relist();
	}
	parseListed();
	for (const read of reads) {
		read();
	}

	return {
		templateNames,
		styleNames,
		variableAccesses,
		inlayHints,
		dotValueBindings,
		blockScopes: blockScopes as ReadonlyMap<TemplateBlockScopeOwner, TemplateBlockScope>,
		/** The `$` names that the template reads from the variable of the code generation rather than the context. */
		dollarVars: dollarVars as ReadonlySet<string>,
		/** The elements with a static `ref`, by the name of the ref, in template order. */
		templateRefs: templateRefs as ReadonlyMap<string, readonly TemplateRef[]>,
		/** Without `defineSlots`: the slot outlets with a static name or the default one, in template order. */
		slots: slots as readonly TemplateSlot[],
		/** Without `defineSlots`: the slot outlets with a dynamic name, in template order. */
		dynamicSlots: dynamicSlots as readonly CompilerDOM.ElementNode[],
		/** The slots that the template reads from `$slots` by a static name, in template order. */
		slotReads: slotReads as readonly TemplateSlotRead[],
		/**
		 * Whether the template uses `$slots` other than by a static name, like `$slots[name]` or `v-for="(_, name) in
		 * $slots"`, so that its reads do not list the slots that it uses.
		 */
		readsSlotsDynamically,
		/**
		 * The roots of a template with a single root in each branch of its root `v-if`, and of fallthrough components;
		 * `null` when a root is not an element.
		 */
		singleRootNodes: singleRootNodes as ReadonlySet<CompilerDOM.ElementNode | null>,
		/** The single roots that are elements rather than fallthrough components, in template order. */
		rootElements: rootElements as readonly CompilerDOM.ElementNode[],
		/**
		 * Whether the template renders one of `singleRootNodes` however it renders: a root `v-if` has a `v-else`, and
		 * each of its branches is one element.
		 */
		alwaysSingleRoot,
		/** The elements and components that the template renders whatever its state: under no `v-if`, `v-for` or slot. */
		alwaysRendered: alwaysRendered as ReadonlySet<CompilerDOM.ElementNode>,
		/** The form of each inline handler. One that is no function has a block scope. */
		handlerForms: handlerForms as ReadonlyMap<CompilerDOM.DirectiveNode, HandlerForm>,
		vForAliases: vForAliases as ReadonlyMap<CompilerDOM.ForNode, VForAliases>,
		/** The parameters of the slots by their `v-slot`, unless their code does not parse as parameters. */
		slotParameters: slotParameters as ReadonlyMap<CompilerDOM.DirectiveNode, SlotParameters>,
		/** The syntax trees of the `:class` bindings, each in parentheses, except those of an identifier. */
		classBindings: classBindings as ReadonlyMap<CompilerDOM.DirectiveNode, ClassBinding>,
	};

	function list(block: IRBlock, text: string) {
		const item: ListedText = { block, text };
		listed.push(item);
		return item;
	}

	/** An identifier is read without a syntax tree. */
	function listExpression(block: IRBlock, code: string, prefix: string, suffix: string) {
		return identifierRE.test(code) ? undefined : list(block, prefix + code + suffix);
	}

	function parseListed() {
		const items = listed;
		listed = [];
		getTypeScriptASTs(ts, items).forEach((ast, i) => {
			items[i]!.ast = ast;
		});
	}

	function openScope<T extends Scope>(scope: T) {
		scope.scopes = scopes;
		scopes.push(scope);
		return scope;
	}

	function closeBlockScope(scope: BlockScope, owner: TemplateBlockScopeOwner) {
		scope.end();
		const isDeclared = (name: string) =>
			scope.has(name) || scopes.some(scope => scope instanceof BlockScope && scope.has(name));
		const memberNames = [scope, ...scopes].flatMap(scope => scope instanceof BlockScope ? [...scope.memberNames] : []);
		blockScopes.set(owner, {
			declared: new Set(scope),
			members: scope.members,
			expressions: scope.expressions,
			locals: [...new Set([...scope.read, ...memberNames.filter(isDeclared)])],
		});
	}

	function addExpression(block: IRBlock, start: number, expression: TemplateExpression) {
		const { expressions } = [...scopes].reverse().find(scope => scope instanceof BlockScope)!;
		let blockExpressions = expressions.get(block);
		if (!blockExpressions) {
			expressions.set(block, blockExpressions = new Map());
		}
		blockExpressions.set(start, expression);
	}

	/**
	 * The nearest block scope completes the name as its member, and lists it, unless a local of the expression around
	 * it declares the name: the template does not read that name, and the block scope has none to read.
	 */
	function record(
		block: IRBlock,
		name: string,
		offset: number,
		sourceName = name,
		blanks?: number[],
		isShorthand = false,
		leading = 0,
	) {
		if (isLiteralWhitelisted(name) || name === 'require' || name.startsWith('__VLS_')) {
			return false;
		}
		let isListed = true;
		for (let i = scopes.length - 1; i >= 0; i--) {
			const scope = scopes[i]!;
			if (scope instanceof BlockScope) {
				let offsets = scope.memberOffsets.get(block);
				if (!offsets) {
					scope.memberOffsets.set(block, offsets = new Set());
				}
				// a name can start where the blanks before it end: each is a member of its own
				const key = name ? offset : ~offset;
				if (!offsets.has(key)) {
					offsets.add(key);
					if (isListed) {
						scope.memberNames.add(name);
					}
					scope.members.push({
						name,
						block,
						offset,
						sourceName,
						blanks,
						...leading && { leading },
						...isShorthand && { isShorthand },
					});
				}
				if (isListed) {
					names.add(name);
				}
				return true;
			}
			if (scope.has(name)) {
				isListed = false;
			}
		}
		return false;
	}

	/** The names that the scopes of the expression declare, which start at `depth`. */
	function getExpressionLocals(depth: number) {
		for (let i = depth; i < scopes.length; i++) {
			if (scopes[i]!.size) {
				return [...new Set(scopes.slice(depth).flatMap(scope => [...scope]))];
			}
		}
	}

	function addExpressionLocals(reference: TemplateReference, depth: number) {
		const locals = reference.member && getExpressionLocals(depth);
		if (locals) {
			reference.expressionLocals = locals;
		}
	}

	/**
	 * `isWriteBack`: the template writes the expression, as a `v-model` does.
	 * `inNarrowing`: the expression is a narrowing position, like the condition of a `v-if`.
	 * `isEndTag`: the expression repeats the start tag at the end tag, and the start tag reports the context accesses.
	 * `isBlankValid`: code of blanks is no error, as the code generation completes it (an interpolation of blanks).
	 * `isHandler`: the code is the body of an inline handler, where a statement starts after the last one that ends.
	 */
	function visitInterpolation(
		block: IRBlock,
		code: string,
		start: number,
		prefix = '',
		suffix = '',
		options?: Parameters<typeof readInterpolation>[5],
	) {
		const item = listExpression(block, code, prefix, suffix);
		reads.push(() => readInterpolation(block, code, start, prefix, item, options));
	}

	/** `item`: the code after `prefix`, or `undefined` for an identifier. */
	function readInterpolation(
		block: IRBlock,
		code: string,
		start: number,
		prefix: string,
		item: ListedText | undefined,
		{ isWriteBack = false, inNarrowing = false, isEndTag = false, isBlankValid = false, isHandler = false } = {},
	) {
		const references: TemplateReference[] = [];
		const expression: TemplateExpression = { code, references, hasError: false };
		addExpression(block, start, expression);
		// the code is the source text with its character references decoded
		const offsets = new DecodedOffsets(block.content, start, code);
		const toSource = (offset: number) => offsets.toSource(offset);
		const sourceText = (offset: number, end: number) => block.content.slice(toSource(offset), toSource(end));
		if (!item) {
			const local = shouldIdentifierSkipped(ctx, code);
			references.push({
				name: code,
				offset: 0,
				end: code.length,
				isShorthand: false,
				inTypeQuery: false,
				isNewOperand: false,
				local,
				member: record(block, code, start, sourceText(0, code.length)),
			});
			if (isHandler) {
				references[0]!.statementStart = 'handler';
			}
			if (!isEndTag) {
				visitVariableAccess(block, code, start, local, isWriteBack);
			}
			if (!local) {
				visitNarrowing(code, inNarrowing);
				if (code === '$slots' && block === ir.template) {
					readsSlotsDynamically = true;
				}
			}
			return;
		}
		const depth = scopes.length;
		const scope = ctx.scope();
		const ast = item.ast!;
		expression.hasError = (!isBlankValid || !!code.trim())
			// an unterminated comment at the end is an error of the end of the file
			&& [...ast.statements, ast.endOfFileToken].some(node => node.flags & ts.NodeFlags.ThisNodeOrAnySubNodesHasError);
		if (inNarrowing) {
			expression.accessesProperty = accessesProperty(ts, ast);
		}
		let missingNames: ts.Node[] = [];
		if (expression.hasError) {
			({ repair: expression.repair, missingNames } = repairExpression(ts, ast, prefix, code));
		}
		// the code that TypeScript does not take into the expression is not written
		const cut = expression.repair?.end ?? code.length;
		// each offset where a name may be typed is of one member of the block scope, also where two expressions meet
		const blockScope = [...scopes].reverse().find(scope => scope instanceof BlockScope)!;
		let blankOffsets = blockScope.blankOffsets.get(block)!;
		if (!blankOffsets) {
			blockScope.blankOffsets.set(block, blankOffsets = new Set());
		}
		const isBlank = (blank: number) => !blankOffsets.has(toSource(blank));
		const recordBlanks = (offset: number, end: number, blanks: number[]) => {
			blanks = blanks.filter(isBlank);
			for (const blank of blanks) {
				blankOffsets.add(toSource(blank));
			}
			return !blanks.length || record(block, '', toSource(offset), sourceText(offset, end), blanks.map(toSource));
		};
		const recordMissing = (offset: number, end: number) =>
			recordBlanks(
				offset,
				end,
				getBlankOffsets(ts, ast.text, offset + prefix.length, end + prefix.length)
					.map(blank => blank - prefix.length),
			);
		/**
		 * The blanks from `from` to `to` of the text of the syntax tree, where a name may be typed beside the code that
		 * is there, as a reference with no name. `from` is none of them where a name there would go on with the token
		 * before it.
		 */
		const isPlace = (blank: number) => blank >= 0 && blank <= cut && isBlank(blank);
		const addBlanks = (
			from: number,
			to: number,
			withFrom: boolean,
			statement: ts.Statement | undefined,
			locals: string[] | undefined,
		) => {
			let blanks: number[];
			// most tokens follow the one before them with nothing between: the one offset, which is often taken
			if (from === to) {
				if (!withFrom || !isPlace(from - prefix.length)) {
					return;
				}
				blanks = [from - prefix.length];
			}
			else {
				blanks = getBlankOffsets(ts, ast.text, from, to)
					.filter(blank => withFrom || blank !== from)
					.map(blank => blank - prefix.length)
					.filter(isPlace);
				if (!blanks.length) {
					return;
				}
			}
			const statementStart = statement && !ts.isFunctionLikeDeclaration(statement.parent)
				? getStatementBody(ts, statement.parent, isHandler)
				: undefined;
			references.push({
				name: '',
				offset: blanks[0]!,
				end: blanks.at(-1)!,
				isShorthand: false,
				inTypeQuery: false,
				isNewOperand: false,
				local: true,
				member: recordBlanks(blanks[0]!, blanks.at(-1)!, blanks),
				...statementStart && { statementStart },
			});
			if (locals && references.at(-1)!.member) {
				references.at(-1)!.expressionLocals = locals;
			}
		};
		// Before an expression or a statement, a value or a statement can start: up to its first token, from the token
		// before, which a name right after a word would be part of.
		const isAfterWord = (pos: number) => /[\w$]/.test(ast.text[pos - 1] ?? '');
		const addBlanksBefore = (node: ts.Node, locals: string[] | undefined) => {
			const start = ts.skipTrivia(ast.text, node.pos);
			// an empty node is a name that the code misses, which has the place
			if (start < node.end) {
				addBlanks(node.pos, start, !isAfterWord(node.pos), ts.isStatement(node) ? node : undefined, locals);
			}
		};
		/**
		 * The number of chars before the name at `offset` of the code that are the blanks before it, which the token
		 * before the name ends at `pos` of the text of the syntax tree: the scope member of the name is written with
		 * them. None (`undefined`) where they are not blanks as the block has them: a comment, which may be a directive
		 * of TypeScript, or a character reference.
		 */
		const getLeading = (pos: number, offset: number) => {
			const from = Math.max(pos - prefix.length + (isAfterWord(pos) ? 1 : 0), 0);
			if (from >= offset) {
				return 0;
			}
			const blanks = code.slice(from, offset);
			return /\S/.test(blanks) || sourceText(from, offset) !== blanks ? undefined : offset - from;
		};
		// After an expression the code may go on, up to the next token. Not where TypeScript completes something else
		// than a value: the name of a member after its `.`, and a type that the code misses. The end itself is a place
		// only after a bracket: a name there would go on with a word or a literal.
		const addBlanksAfter = (node: ts.Node) => {
			const { end } = node;
			const last = ast.text[end - 1]!;
			const isTypeEnd = ts.isAsExpression(node) || ts.isSatisfiesExpression(node);
			// a type that the code misses is being typed
			if (last === '.' || isTypeEnd && ts.skipTrivia(ast.text, node.type.pos) >= node.type.end) {
				return;
			}
			addBlanks(
				end,
				ts.skipTrivia(ast.text, end),
				!isTypeEnd && ')]}'.includes(last),
				undefined,
				getExpressionLocals(depth),
			);
		};
		// The blanks between two tokens are one place, of the first node that starts or ends there: the nodes around it
		// start or end there too. The blanks before a node wait for what starts it (`pending`): a name has them itself.
		let beforePos = -1;
		let afterEnd = -1;
		let pending: { node: ts.Node; locals: string[] | undefined } | undefined;
		const addPending = () => {
			if (pending) {
				addBlanksBefore(pending.node, pending.locals);
				pending = undefined;
			}
		};
		let writes: Set<ts.Node> | undefined;
		const slotsIds: ts.Identifier[] = [];
		for (const item of forEachDeclarations(ts, ast, ast, ctx, scope, inNarrowing)) {
			if ('edge' in item) {
				const { node } = item;
				if (item.edge === 'before') {
					if (node.pos !== beforePos) {
						addPending();
						beforePos = node.pos;
						pending = { node, locals: getExpressionLocals(depth) };
					}
				}
				else {
					addPending();
					if (node.end !== afterEnd) {
						afterEnd = node.end;
						addBlanksAfter(node);
					}
				}
				continue;
			}
			if ('missing' in item) {
				addPending();
				const offset = item.pos - prefix.length;
				const end = Math.min(ts.skipTrivia(ast.text, item.pos) - prefix.length, cut);
				if (offset > end) {
					continue;
				}
				references.push({
					name: '',
					offset,
					end,
					isShorthand: false,
					inTypeQuery: false,
					isNewOperand: false,
					local: true,
					member: recordMissing(offset, end),
					...item.missing === 'statement'
						? { statementStart: getStatementBody(ts, item.node, isHandler) }
						: item.missing === 'item'
						? { isMissingValue: true }
						: {},
				});
				addExpressionLocals(references.at(-1)!, depth);
				continue;
			}
			const { id, isShorthand, isNarrowing, skipped, inTypeQuery, isNewOperand } = item;
			const name = getNodeText(id, ast);
			if (name && getStartEnd(id, ast).start - prefix.length >= cut) {
				addPending();
				continue;
			}
			const offset = Math.min(getStartEnd(id, ast).start - prefix.length, cut);
			// the start of a missing name is before the trivia, which the next token ends
			const end = Math.min(ts.skipTrivia(ast.text, id.pos) - prefix.length, cut) + name.length;
			missingNames = missingNames.filter(node => node !== id);
			// A name is an expression: it has the blanks around it, but as the key of a shorthand property and in a type.
			// The ones before it are of the expression or the statement that it starts, if it starts one.
			const hasEdges = !!name && !isShorthand && !inTypeQuery;
			const before = hasEdges && pending?.node.pos === id.pos ? pending : undefined;
			if (before) {
				pending = undefined;
			}
			else {
				addPending();
			}
			const leading = hasEdges ? getLeading(id.pos, offset) : undefined;
			const member = name
				? record(block, name, toSource(offset), sourceText(offset, end), undefined, isShorthand, leading)
				: recordMissing(offset, end);
			const hasLeading = member && leading !== undefined;
			const statement = before && ts.isStatement(before.node) ? before.node : undefined;
			if (hasEdges && !hasLeading) {
				// no member has them, or not as they are written: they are a place of their own
				addBlanks(
					id.pos,
					offset + prefix.length,
					!isAfterWord(id.pos),
					statement,
					before ? before.locals : getExpressionLocals(depth),
				);
			}
			references.push({
				name,
				offset,
				end,
				isShorthand,
				inTypeQuery,
				isNewOperand,
				local: skipped,
				member,
				...hasLeading && leading && { leading },
			});
			addExpressionLocals(references.at(-1)!, depth);
			const statementStart = hasLeading && statement && !ts.isFunctionLikeDeclaration(statement.parent)
				? getStatementBody(ts, statement.parent, isHandler)
				: getStatementStart(ts, id, isHandler);
			if (statementStart) {
				references.at(-1)!.statementStart = statementStart;
			}
			if (!name && ts.isPropertyAssignment(id.parent) && id.parent.initializer === id) {
				references.at(-1)!.isMissingValue = true;
			}
			if (hasEdges) {
				afterEnd = id.end;
				addBlanksAfter(id);
			}
			if (!isEndTag) {
				writes ??= collectWrites(ts, ast);
				visitVariableAccess(block, name, toSource(offset), skipped, writes.has(id));
			}
			if (!skipped) {
				visitNarrowing(name, isNarrowing || inTypeQuery);
				if (name === '$slots' && block === ir.template && !isEndTag) {
					slotsIds.push(id);
				}
			}
		}
		addPending();
		if (isHandler) {
			// The name of a statement being typed after the blanks that end the code, which reads it as is: nothing.
			// A statement starts at the start of the code and after one that ends.
			const last = ast.statements.at(-1);
			const offset = last ? last.end - prefix.length : 0;
			if (offset <= cut && statementsGoOn(ts, ast, ast.statements)) {
				references.push({
					name: '',
					offset,
					end: cut,
					isShorthand: false,
					inTypeQuery: false,
					isNewOperand: false,
					local: true,
					member: recordMissing(offset, cut),
					statementStart: 'handler',
				});
				addExpressionLocals(references.at(-1)!, depth);
			}
		}
		scope.end();
		if (missingNames.length) {
			expression.missingNames = missingNames.map(node => node.pos - prefix.length);
		}
		if (slotsIds.length) {
			visitSlotsReads(ast, slotsIds, offset => toSource(offset - prefix.length));
		}
	}

	/** Each read of `$slots` by a static name is a slot of the component; any other use leaves its slots unlisted. */
	/** `toSource`: the offset in the source of an offset in the code of `ast`. */
	function visitSlotsReads(ast: ts.SourceFile, ids: ts.Identifier[], toSource: (offset: number) => number) {
		const unread = new Set(ids);
		const visit = (node: ts.Node) => {
			if (
				(ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node))
				&& ts.isIdentifier(node.expression)
				&& unread.has(node.expression)
			) {
				const key = ts.isPropertyAccessExpression(node) ? node.name : node.argumentExpression;
				if (ts.isPropertyAccessExpression(node) ? ts.isIdentifier(key) : isStringLiteralLike(ts, key)) {
					unread.delete(node.expression);
					const quote = ts.isPropertyAccessExpression(node) ? 0 : 1;
					const keyText = getNodeText(key, ast);
					slotReads.push({
						name: keyText.slice(quote, keyText.length - quote),
						offset: toSource(getStartEnd(key, ast).start + quote),
					});
				}
			}
			node.forEachChild(visit);
		};
		visit(ast);
		if (unread.size) {
			readsSlotsDynamically = true;
		}
	}

	/** A setup binding that a narrowing position or a type query reads: the code generation reads its `.value`. */
	function visitNarrowing(name: string, isNarrowing: boolean) {
		if (isNarrowing && setupBindings.has(name) && !setupConsts.has(name) && !setupRefs.has(name)) {
			dotValueBindings.add(name);
		}
	}

	/**
	 * An identifier the code generation references outside of an expression: a component tag, a directive, or the
	 * variable of a `v-bind` shorthand, which is a value that the template reads (`isValue`).
	 */
	function visitIdentifier(block: IRBlock, name: string, start: number, isValue = false) {
		reads.push(() => readIdentifier(block, name, start, isValue));
	}

	function readIdentifier(block: IRBlock, name: string, start: number, isValue: boolean) {
		const reference: TemplateReference = {
			name,
			offset: 0,
			end: name.length,
			isShorthand: false,
			inTypeQuery: false,
			isNewOperand: false,
			local: shouldIdentifierSkipped(ctx, name),
			member: false,
		};
		addExpression(block, start, { code: name, references: [reference], hasError: false });
		if (isValue) {
			visitVariableAccess(block, name, start, reference.local, false);
		}
		if (setupConsts.has(name) || reference.local || setupRefs.has(name)) {
			return;
		}
		if (setupBindings.has(name) || !dollarVars.has(name)) {
			reference.member = record(block, name, start);
		}
	}

	/**
	 * A read of the template of a name that the expression does not declare. A `local` name is a variable when a `v-for`
	 * or a slot around the read declares it; otherwise it is the expression's own, or a global like `Math`.
	 */
	function visitVariableAccess(block: IRBlock, name: string, offset: number, local: boolean, model: boolean) {
		if (block !== ir.template || dollarVars.has(name)) {
			return;
		}
		if (!local) {
			variableAccesses.push({ name, offset, model });
			return;
		}
		const declaring = [...scopes].reverse().find(scope => scope.has(name));
		if (declaring instanceof BlockScope && declaring.declaration !== undefined) {
			variableAccesses.push({ name, offset, declaration: declaring.declaration, model });
		}
	}

	function visitDynamicObjectProperty(
		template: IRTemplate,
		arg: CompilerDOM.SimpleExpressionNode,
		shouldBeConstant = false,
	) {
		if (shouldBeConstant) {
			visitInterpolation(
				template,
				getDynamicArgExpression(arg),
				arg.loc.start.offset + 1,
				`[__VLS_helpers.tryAsConstant(`,
				`)]`,
			);
		}
		else {
			visitInterpolation(template, `[${getDynamicArgExpression(arg)}]`, arg.loc.start.offset);
		}
	}

	function enter(node: CompilerDOM.RootNode | CompilerDOM.TemplateChildNode | CompilerDOM.SimpleExpressionNode) {
		if (node.type === CompilerDOM.NodeTypes.COMMENT) {
			commentBuffer.push(node);
			return false;
		}
		const comments = commentBuffer.splice(0);
		return !comments.some(comment => comment.loc.source.match(directiveCommentRE)?.groups!.name === 'skip');
	}

	function visitTemplateChild(
		template: IRTemplate,
		isVapor: boolean,
		node: CompilerDOM.RootNode | CompilerDOM.TemplateChildNode | CompilerDOM.SimpleExpressionNode,
		enterNode = true,
		treatTemplateAsFragment = false,
	) {
		if (enterNode && !enter(node)) {
			return;
		}
		if (node.type === CompilerDOM.NodeTypes.ROOT) {
			for (const child of node.children) {
				visitTemplateChild(template, isVapor, child);
			}
		}
		else if (node.type === CompilerDOM.NodeTypes.ELEMENT) {
			if (node.tagType === CompilerDOM.ElementTypes.SLOT) {
				visitSlotOutlet(template, isVapor, node);
			}
			else {
				const slotDir = node.props.find(CompilerDOM.isVSlot);
				if (node.tagType === CompilerDOM.ElementTypes.TEMPLATE && components && slotDir) {
					visitVSlot(template, isVapor, node, slotDir);
				}
				else if (node.tagType === CompilerDOM.ElementTypes.TEMPLATE && treatTemplateAsFragment) {
					visitFragment(template, isVapor, node);
				}
				else if (node.tagType === CompilerDOM.ElementTypes.COMPONENT) {
					visitComponent(template, isVapor, node);
				}
				else {
					visitElement(template, isVapor, node);
				}
			}
		}
		else if (node.type === CompilerDOM.NodeTypes.COMPOUND_EXPRESSION) {
			for (const child of node.children) {
				if (typeof child === 'object') {
					visitTemplateChild(template, isVapor, child, false);
				}
			}
		}
		else if (node.type === CompilerDOM.NodeTypes.INTERPOLATION) {
			const [content, start] = parseInterpolationNode(node, template.content);
			visitInterpolation(template, content, start, `(`, `);\n`, { isBlankValid: true });
		}
		else if (node.type === CompilerDOM.NodeTypes.IF) {
			for (let i = 0; i < node.branches.length; i++) {
				const branch = node.branches[i]!;
				if (branch.condition?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
					visitInterpolation(
						template,
						branch.condition.content,
						branch.condition.loc.start.offset,
						`(`,
						`)`,
						{ inNarrowing: true },
					);
				}
				for (const child of branch.children) {
					visitTemplateChild(template, isVapor, child, i !== 0, true);
				}
			}
		}
		else if (node.type === CompilerDOM.NodeTypes.FOR) {
			visitVFor(template, isVapor, node);
		}
		if (enterNode) {
			commentBuffer.length = 0;
		}
	}

	function visitComponent(template: IRTemplate, isVapor: boolean, node: CompilerDOM.ElementNode) {
		let { tag, props } = node;
		let [tagOffset, endTagOffset] = getWrittenTagOffsets(node, template);
		let isExpression = false;
		if (tag.includes('.')) {
			isExpression = true;
		}
		else {
			const isBinding = getComponentIsBinding(node);
			if (isBinding) {
				const { prop, arg, exp } = isBinding;
				if (arg.loc.end.offset === exp.loc.end.offset) {
					visitInlayHint(createVBindShorthandInlayHintInfo(exp.loc, 'is'));
				}
				isExpression = true;
				tag = exp.content;
				tagOffset = exp.loc.start.offset;
				endTagOffset = undefined;
				props = props.filter(p => p !== prop);
			}
		}
		if (isExpression) {
			visitInterpolation(template, tag, tagOffset, `(`, `)`);
			if (endTagOffset !== undefined) {
				visitInterpolation(template, tag, endTagOffset, `(`, `)`, { isEndTag: true });
			}
		}
		else {
			const originalNames = new Set([capitalize(camelize(tag)), camelize(tag), tag]);
			const matchedBinding = [...originalNames].find(name => setupBindings.has(name));
			if (matchedBinding) {
				visitIdentifier(template, matchedBinding, tagOffset);
				if (endTagOffset !== undefined) {
					visitIdentifier(template, matchedBinding, endTagOffset);
				}
			}
		}

		components++;
		visitElementProps(template, node, props, true);
		visitElementEvents(template, node);
		visitElementDirectives(template, isVapor, node);
		visitTemplateRef(node);
		if (singleRootNodes.has(node) && !vueCompilerOptions.fallthroughComponentNames.includes(hyphenateTag(node.tag))) {
			rootElements.push(node);
		}
		const slotDir = node.props.find(CompilerDOM.isVSlot);
		if (slotDir || node.children.length) {
			visitVSlot(template, isVapor, node, slotDir);
		}
		components--;
	}

	/** The hints of the handlers are known once these are parsed, and all are in template order. */
	function visitInlayHint(hint: InlayHintInfo) {
		reads.push(() => inlayHints.push(hint));
	}

	function visitClassBinding(template: IRTemplate, prop: CompilerDOM.ElementNode['props'][number]) {
		if (
			prop.type === CompilerDOM.NodeTypes.DIRECTIVE
			&& prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
			&& prop.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
			&& prop.arg.content === 'class'
		) {
			const { content, loc } = prop.exp;
			const item = listExpression(template, content, `(`, `)`);
			if (item) {
				reads.push(() =>
					classBindings.set(prop, {
						ast: item.ast!,
						offsets: new DecodedOffsets(template.content, loc.start.offset, content),
					})
				);
			}
		}
	}

	function visitTemplateRef(node: CompilerDOM.ElementNode) {
		const templateRef = getTemplateRef(node);
		if (templateRef) {
			const [name, offset] = templateRef;
			let refs = templateRefs.get(name);
			if (!refs) {
				templateRefs.set(name, refs = []);
			}
			refs.push({ node, offset, inVFor: vForDepth > 0 });
		}
	}

	function visitElement(template: IRTemplate, isVapor: boolean, node: CompilerDOM.ElementNode) {
		visitElementProps(template, node, node.props, true);
		visitElementDirectives(template, isVapor, node);
		visitTemplateRef(node);
		if (singleRootNodes.has(node)) {
			rootElements.push(node);
		}
		for (const child of node.children) {
			visitTemplateChild(template, isVapor, child);
		}
	}

	function visitFragment(template: IRTemplate, isVapor: boolean, node: CompilerDOM.ElementNode) {
		if (node.props.length) {
			visitElementProps(template, node, node.props, true);
		}
		for (const child of node.children) {
			visitTemplateChild(template, isVapor, child);
		}
	}

	function visitSlotOutlet(template: IRTemplate, isVapor: boolean, node: CompilerDOM.ElementNode) {
		const nameProp = node.props.find(prop => {
			if (prop.type === CompilerDOM.NodeTypes.ATTRIBUTE) {
				return prop.name === 'name';
			}
			if (prop.name === 'bind' && prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
				return prop.arg.content === 'name';
			}
		});
		const props = node.props.filter(prop => prop !== nameProp);
		if (hasDefineSlots) {
			if (
				nameProp?.type === CompilerDOM.NodeTypes.DIRECTIVE
				&& nameProp.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
			) {
				visitPropExp(template, nameProp, nameProp.exp);
			}
			visitElementProps(template, node, props, false);
		}
		else {
			visitElementProps(template, node, props, false);
			const [startTagOffset] = getWrittenTagOffsets(node, template);
			const tagRange: [number, number] = [startTagOffset, startTagOffset + node.tag.length];
			if (nameProp?.type === CompilerDOM.NodeTypes.ATTRIBUTE && nameProp.value) {
				slots.push({
					node,
					name: nameProp.value.content,
					offset: normalizeAttributeValue(nameProp.value)[1],
					tagRange,
				});
			}
			else if (
				nameProp?.type === CompilerDOM.NodeTypes.DIRECTIVE
				&& nameProp.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
			) {
				if (nameProp.arg?.loc.start.offset === nameProp.exp.loc.start.offset) {
					visitInlayHint(createVBindShorthandInlayHintInfo(nameProp.exp.loc, 'name'));
				}
				visitInterpolation(template, nameProp.exp.content, nameProp.exp.loc.start.offset);
				dynamicSlots.push(node);
			}
			else {
				slots.push({ node, name: 'default', tagRange });
			}
		}
		for (const child of node.children) {
			visitTemplateChild(template, isVapor, child);
		}
	}

	function visitVSlot(
		template: IRTemplate,
		isVapor: boolean,
		node: CompilerDOM.ElementNode,
		slotDir: CompilerDOM.DirectiveNode | undefined,
	) {
		if (
			slotDir?.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION && slotDir.arg.content && !slotDir.arg.isStatic
		) {
			visitDynamicObjectProperty(template, slotDir.arg, true);
		}
		const scope = new BlockScope();
		reads.push(() => openScope(scope));
		if (slotDir?.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
			scope.declaration = slotDir.exp.loc.start.offset;
			const item = list(template, `(${slotDir.exp.content}) => {}`);
			const start = slotDir.exp.loc.start.offset - 1;
			reads.push(() => {
				const ast = item.ast!;
				const statement = ast.statements[0];
				if (statement && ts.isExpressionStatement(statement) && ts.isArrowFunction(statement.expression)) {
					slotParameters.set(slotDir, {
						code: item.text,
						start,
						types: statement.expression.parameters.map(({ name, type }) => type && [name.end, type.end]),
					});
					readInterpolation(template, item.text, start, '', item);
				}
				scope.declare(...collectBindingNames(ts, ast, ast));
			});
		}
		for (const child of node.children) {
			visitTemplateChild(template, isVapor, child);
		}
		reads.push(() => closeBlockScope(scope, node));
	}

	function visitVFor(template: IRTemplate, isVapor: boolean, node: CompilerDOM.ForNode) {
		const { source } = node.parseResult;
		const { leftExpressionRange, leftExpressionText } = parseVForNode(node);
		if (source.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
			visitInterpolation(template, source.content, source.loc.start.offset, `(`, `)`);
		}
		const scope = new BlockScope();
		reads.push(() => openScope(scope));
		if (leftExpressionRange && leftExpressionText) {
			scope.declaration = leftExpressionRange.start;
			const item = list(template, getVForAliasesCode(leftExpressionText));
			const defaults: (() => void)[] = [];
			relists.push(() => {
				const offsets = new DecodedOffsets(template.content, leftExpressionRange.start, leftExpressionText);
				const aliases = readVForAliases(ts, item.ast!, offsets, leftExpressionText);
				vForAliases.set(node, aliases);
				for (const [start, end] of aliases.defaultInitializerRanges) {
					const code = leftExpressionText.slice(start, end);
					const defaultItem = listExpression(template, code, '', '');
					defaults.push(() => readInterpolation(template, code, offsets.toSource(start), '', defaultItem));
				}
			});
			reads.push(() => {
				scope.declare(...vForAliases.get(node)!.bindingNames);
				for (const read of defaults) {
					read();
				}
			});
		}
		vForDepth++;
		for (const child of node.children) {
			visitTemplateChild(template, isVapor, child, false, true);
		}
		vForDepth--;
		reads.push(() => closeBlockScope(scope, node));
	}

	function visitElementProps(
		template: IRTemplate,
		node: CompilerDOM.ElementNode,
		props: CompilerDOM.ElementNode['props'],
		withFailedExpressions: boolean,
	) {
		const isComponent = node.tagType === CompilerDOM.ElementTypes.COMPONENT;
		// the expressions whose code is generated after the element, in the order of their code
		const failedExpressions: (() => void)[] = [];

		for (const prop of props) {
			if (prop.type === CompilerDOM.NodeTypes.DIRECTIVE && prop.name === 'on') {
				const { arg, exp } = prop;
				if (
					arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
					&& arg.isStatic
				) {
					if (!isComponent) {
						visitEventExpression(template, prop);
					}
				}
				else if (
					arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
					&& exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
					&& !arg.isStatic
				) {
					failedExpressions.push(
						() => visitInterpolation(template, `[${getDynamicArgExpression(arg)}]`, arg.loc.start.offset, `(`, `)`),
						() => visitInterpolation(template, exp.content, exp.loc.start.offset, `() => {`, `}`),
					);
				}
				else if (!arg && exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
					failedExpressions.push(() => visitInterpolation(template, exp.content, exp.loc.start.offset, `(`, `)`));
				}
			}
		}

		for (const prop of props) {
			if (
				prop.type === CompilerDOM.NodeTypes.DIRECTIVE
				&& (
					(prop.name === 'bind' && prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION)
					|| prop.name === 'model'
				)
				&& (!prop.exp || prop.exp.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION)
			) {
				let propName: string | undefined;
				if (prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
					propName = prop.arg.constType === CompilerDOM.ConstantTypes.CAN_STRINGIFY
						? prop.arg.content
						: prop.arg.loc.source;
				}
				else {
					propName = getModelPropName(node, vueCompilerOptions);
				}
				if (propName === undefined || (!isComponent && vueCompilerOptions.isDataAttribute(propName))) {
					const exp = prop.exp;
					if (exp && exp.constType !== CompilerDOM.ConstantTypes.CAN_STRINGIFY) {
						failedExpressions.push(() => visitPropExp(template, prop, exp));
					}
					continue;
				}
				if (prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION && !prop.arg.isStatic) {
					visitDynamicObjectProperty(template, prop.arg);
				}
				visitPropExp(template, prop, prop.exp);
			}
			else if (
				prop.type === CompilerDOM.NodeTypes.DIRECTIVE
				&& prop.name === 'bind'
				&& !prop.arg
				&& prop.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
			) {
				if (prop.exp.loc.source === '$attrs') {
					const exp = prop.exp;
					failedExpressions.push(() => visitInterpolation(template, exp.content, exp.loc.start.offset, `(`, `)`));
				}
				else {
					visitPropExp(template, prop, prop.exp);
				}
			}
		}

		if (withFailedExpressions) {
			for (const visit of failedExpressions) {
				visit();
			}
		}
	}

	function visitPropExp(
		template: IRTemplate,
		prop: CompilerDOM.DirectiveNode,
		exp: CompilerDOM.SimpleExpressionNode | undefined,
	) {
		if (!exp) {
			return;
		}
		if (prop.arg?.loc.start.offset !== prop.exp?.loc.start.offset) {
			visitInterpolation(template, exp.content, exp.loc.start.offset, `(`, `)`, { isWriteBack: prop.name === 'model' });
		}
		else {
			const propVariableName = camelize(exp.loc.source);
			if (identifierRE.test(propVariableName)) {
				visitIdentifier(template, propVariableName, exp.loc.start.offset, true);
				visitInlayHint(createVBindShorthandInlayHintInfo(prop.loc, propVariableName));
			}
		}
	}

	function visitElementEvents(template: IRTemplate, node: CompilerDOM.ElementNode) {
		const definitions = new Map<string, CompilerDOM.DirectiveNode[]>();
		const writeBacks: CompilerDOM.DirectiveNode[] = [];
		for (const prop of node.props) {
			if (prop.type === CompilerDOM.NodeTypes.DIRECTIVE && prop.name === 'model' && !prop.arg) {
				const propName = getModelPropName(node, vueCompilerOptions);
				if (propName !== undefined && propName !== 'modelValue') {
					writeBacks.push(prop);
					continue;
				}
			}
			if (
				prop.type === CompilerDOM.NodeTypes.DIRECTIVE
				&& (
					prop.name === 'on'
						&& (prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION && prop.arg.isStatic)
					|| prop.name === 'model'
						&& (!prop.arg || prop.arg.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION && prop.arg.isStatic)
				)
			) {
				let source = prop.arg?.loc.source ?? 'model-value';
				let propPrefix = 'on-';
				if (prop.name === 'model') {
					propPrefix = 'onUpdate:';
				}
				else if (source.startsWith('vue:')) {
					source = source.slice('vue:'.length);
					propPrefix = 'onVnode-';
				}
				const key = [
					prop.name,
					camelize(propPrefix + source),
					...prop.modifiers.map(modifier => modifier.content),
				].join('+');
				let items = definitions.get(key);
				if (!items) {
					definitions.set(key, items = []);
				}
				items.push(prop);
			}
		}
		for (const prop of writeBacks) {
			visitModelEventExpression(template, prop);
		}
		for (const items of definitions.values()) {
			for (const prop of items) {
				if (prop.name === 'on') {
					visitEventExpression(template, prop);
				}
				else {
					visitModelEventExpression(template, prop);
				}
			}
		}
	}

	function visitEventExpression(template: IRTemplate, prop: CompilerDOM.DirectiveNode) {
		if (prop.exp?.type !== CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
			return;
		}
		const { content: code, loc: { start: { offset: start } } } = prop.exp;
		const body = list(template, code);
		// the form of the handler decides its wrapping
		let item: ListedText | undefined;
		relists.push(() => {
			const form = getHandlerForm(ts, body.ast!);
			handlerForms.set(prop, form);
			item = form === 'function'
				? listExpression(template, code, `(`, `)`)
				: listExpression(template, code, '', '');
		});
		reads.push(() => {
			if (handlerForms.get(prop) === 'function') {
				readInterpolation(template, code, start, `(`, item, { isHandler: true });
				return;
			}
			const scope = openScope(new BlockScope());
			scope.declare('$event');
			scope.read.add('$event');
			readInterpolation(template, code, start, '', item, { isHandler: true });
			closeBlockScope(scope, prop);
			inlayHints.push({
				blockName: 'template',
				offset: start,
				setting: 'vue.inlayHints.inlineHandlerLeading',
				label: '$event =>',
				paddingRight: true,
				tooltip: [
					'`$event` is a hidden parameter, you can use it in this callback.',
					'To hide this hint, set `vue.inlayHints.inlineHandlerLeading` to `false` in IDE settings.',
					'[More info](https://github.com/vuejs/language-tools/issues/2445#issuecomment-1444771420)',
				].join('\n\n'),
			});
		});
	}

	function visitModelEventExpression(template: IRTemplate, prop: CompilerDOM.DirectiveNode) {
		if (prop.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
			visitInterpolation(template, prop.exp.content, prop.exp.loc.start.offset, '', '', {
				isWriteBack: true,
				inNarrowing: true,
			});
		}
	}

	function visitElementDirectives(template: IRTemplate, isVapor: boolean, node: CompilerDOM.ElementNode) {
		for (const prop of node.props) {
			if (
				prop.type !== CompilerDOM.NodeTypes.DIRECTIVE
				|| prop.name === 'slot'
				|| prop.name === 'on'
				|| prop.name === 'model'
				|| prop.name === 'bind'
			) {
				continue;
			}
			const directiveName = camelize('v-' + prop.name);
			if (localDirectives.has(directiveName)) {
				visitIdentifier(template, directiveName, prop.loc.start.offset);
			}
			else if (!isBuiltInDirective(prop.name)) {
				reads.push(() => record(template, directiveName, prop.loc.start.offset, 'v-' + prop.name));
			}
			const visitValue = () => {
				if (prop.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
					visitPropExp(template, prop, prop.exp);
				}
			};
			if (isVapor && !isBuiltInDirective(prop.name)) {
				visitValue();
			}
			if (prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION && !prop.arg.isStatic) {
				visitInterpolation(
					template,
					prop.arg.content,
					prop.arg.loc.start.offset + prop.arg.loc.source.indexOf(prop.arg.content),
					`(`,
					`)`,
				);
			}
			if (!(isVapor && !isBuiltInDirective(prop.name))) {
				visitValue();
			}
		}
	}
}

/** The body whose statement the identifier `id` is the start of, if the identifier is the whole statement. */
function getStatementStart(ts: TypeScript, id: ts.Node, isHandler: boolean): TemplateReference['statementStart'] {
	if (!ts.isExpressionStatement(id.parent) || id.parent.expression !== id) {
		return;
	}
	return getStatementBody(ts, id.parent.parent, isHandler);
}

/** The body that holds the statements of `node`. */
function getStatementBody(ts: TypeScript, node: ts.Node, isHandler: boolean): TemplateReference['statementStart'] {
	for (; !ts.isSourceFile(node); node = node.parent) {
		if (ts.isFunctionLikeDeclaration(node)) {
			return node.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.AsyncKeyword)
				? 'async function'
				: 'function';
		}
	}
	return isHandler ? 'handler' : undefined;
}

/** The offsets of the trivia from `start` to `end` that are not in a comment, which a line comment is up to its line break. */
function getBlankOffsets(ts: TypeScript, text: string, start: number, end: number) {
	if (start === end) {
		return [start];
	}
	const comments = [
		...ts.getTrailingCommentRanges(text, start) ?? [],
		...ts.getLeadingCommentRanges(text, start) ?? [],
	];
	const offsets: number[] = [];
	for (let offset = start; offset <= end; offset++) {
		if (
			!comments.some(comment =>
				offset > comment.pos
				&& (offset < comment.end || offset === comment.end && comment.kind === ts.SyntaxKind.SingleLineCommentTrivia)
			)
		) {
			offsets.push(offset);
		}
	}
	return offsets;
}

function accessesProperty(ts: TypeScript, ast: ts.SourceFile) {
	const visit = (node: ts.Node): boolean =>
		ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node) || !!node.forEachChild(visit);
	return !!ast.forEachChild(visit);
}

/** The nodes that an expression writes: the targets of its assignments, increments and decrements. */
function collectWrites(ts: TypeScript, ast: ts.SourceFile) {
	const writes = new Set<ts.Node>();
	ast.forEachChild(function visit(node) {
		if (
			ts.isBinaryExpression(node)
			&& node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment
			&& node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
		) {
			writes.add(node.left);
		}
		else if (
			(ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node))
			&& (node.operator === ts.SyntaxKind.PlusPlusToken || node.operator === ts.SyntaxKind.MinusMinusToken)
		) {
			writes.add(node.operand);
		}
		node.forEachChild(visit);
	});
	return writes;
}

export function createVBindShorthandInlayHintInfo(
	loc: CompilerDOM.SourceLocation,
	variableName: string,
): InlayHintInfo {
	return {
		blockName: 'template',
		offset: loc.end.offset,
		setting: 'vue.inlayHints.vBindShorthand',
		label: `="${variableName}"`,
		tooltip: [
			`This is a shorthand for \`${loc.source}="${variableName}"\`.`,
			'To hide this hint, set `vue.inlayHints.vBindShorthand` to `false` in IDE settings.',
			'[More info](https://github.com/vuejs/core/pull/9451)',
		].join('\n\n'),
	};
}

// Mirrors `collectSingleRootNodes`: whether each way the children render is one of the nodes it collects.
function hasAlwaysSingleRoot(
	vueCompilerOptions: VueCompilerOptions,
	children: CompilerDOM.TemplateChildNode[],
	treatTemplateAsFragment = false,
): boolean {
	children = children.filter(node => node.type !== CompilerDOM.NodeTypes.COMMENT);
	if (children.length !== 1) {
		return false;
	}
	const child = children[0]!;
	if (child.type === CompilerDOM.NodeTypes.IF) {
		return child.branches.some(branch => !branch.condition)
			&& child.branches.every(branch => hasAlwaysSingleRoot(vueCompilerOptions, branch.children, true));
	}
	if (child.type !== CompilerDOM.NodeTypes.ELEMENT) {
		return false;
	}
	if (
		child.tagType === CompilerDOM.ElementTypes.TEMPLATE && treatTemplateAsFragment
		|| vueCompilerOptions.fallthroughComponentNames.includes(hyphenateTag(child.tag))
	) {
		return hasAlwaysSingleRoot(vueCompilerOptions, child.children);
	}
	return true;
}

function* collectAlwaysRendered(children: CompilerDOM.TemplateChildNode[]): Generator<CompilerDOM.ElementNode> {
	for (const child of children) {
		if (child.type !== CompilerDOM.NodeTypes.ELEMENT) {
			continue;
		}
		if (child.tagType === CompilerDOM.ElementTypes.ELEMENT) {
			yield child;
			yield* collectAlwaysRendered(child.children);
		}
		else if (child.tagType === CompilerDOM.ElementTypes.COMPONENT) {
			// its children are the content of its slots, which it may not render
			yield child;
		}
	}
}

function* collectSingleRootNodes(
	vueCompilerOptions: VueCompilerOptions,
	children: CompilerDOM.TemplateChildNode[],
	treatTemplateAsFragment = false,
): Generator<CompilerDOM.ElementNode | null> {
	// Exclude the effect of comments on the root node
	children = children.filter(node => node.type !== CompilerDOM.NodeTypes.COMMENT);

	if (children.length !== 1) {
		// "null" is used to determine whether the component is not always has a single root
		if (children.length > 1) {
			yield null;
		}
		return;
	}

	const child = children[0]!;
	if (child.type === CompilerDOM.NodeTypes.IF) {
		for (const branch of child.branches) {
			yield* collectSingleRootNodes(vueCompilerOptions, branch.children, true);
		}
		return;
	}
	else if (child.type !== CompilerDOM.NodeTypes.ELEMENT) {
		return;
	}

	if (child.tagType === CompilerDOM.ElementTypes.TEMPLATE && treatTemplateAsFragment) {
		yield* collectSingleRootNodes(vueCompilerOptions, child.children);
		return;
	}
	yield child;

	const tag = hyphenateTag(child.tag);
	if (vueCompilerOptions.fallthroughComponentNames.includes(tag)) {
		yield* collectSingleRootNodes(vueCompilerOptions, child.children);
	}
}
