import * as CompilerDOM from '@vue/compiler-dom';
import { camelize, capitalize, isBuiltInDirective } from '@vue/shared';
import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import { hyphenateTag, identifierRE, ownText } from '../names.js';
import { collectBindingNames } from '../script/bindingPatterns.js';
import { getUnwrappedExpression } from '../script/scriptBindings.js';
import type { IR, IRBlock, IRStyle, IRTemplate, TypeScript, VueCompilerOptions } from '../types.js';
import { getNodeText, getStartEnd, hasSyntaxError, isStringLiteralLike } from '../typescript/nodes.js';
import { getTypeScriptASTs } from '../typescript/typescriptAST.js';
import {
	type ExpressionScope,
	forEachDeclarations,
	isLiteralWhitelisted,
	shouldIdentifierSkipped,
	statementsGoOn,
} from './bindingReferences.js';
import { type CodeRun, DecodedOffsets, readCodeRuns } from './characterReferences.js';
import {
	getComponentIsBinding,
	getDynamicArgExpression,
	getDynamicArgKey,
	getModelPropName,
	getTemplateRef,
	hasDataAttributes,
	normalizeAttributeValue,
} from './elements.js';
import { getWrittenTagOffsets } from './elementTag.js';
import { type ExpressionRepair, isParameterList, notParameters, repairExpression } from './expressionRepair.js';
import { forEachElementNode } from './forEachTemplateNode.js';
import {
	getHandlerForm,
	getVForAliasesCode,
	type HandlerForm,
	isHandlerBody,
	parseInterpolationNode,
	parseVForNode,
	readVForAliases,
	type VForAliases,
} from './templateExpressions.js';

export interface InlayHintInfo {
	blockName: string;
	offset: number;
	/** The setting of the editor that shows the hint. */
	setting: 'vue.inlayHints.inlineHandlerLeading' | 'vue.inlayHints.optionsWrapper' | 'vue.inlayHints.vBindShorthand';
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
	 * of a statement, argument or array element that the code may go on with is empty, and so is the one of a place before
	 * or after an expression or a statement where a name may be typed: the code is as written there.
	 */
	local: boolean;
	/**
	 * A member of the nearest block scope, which completes the name. A name that the expression itself declares, like
	 * the parameter of a callback, is a member that the block scope does not list: it is among `expressionLocals`.
	 */
	member: boolean;
	/**
	 * Of a member with a name, the number of chars before the name that are its place too: the blanks and comments after
	 * the token before it, where a name may be typed as at its start (not inside a comment).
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
	/**
	 * What the code is read from (`DecodedOffsets`), as every other offset is one in the code, whose character references
	 * are decoded. An identifier like a component tag has none, as the block can have it in another spelling.
	 */
	runs?: readonly CodeRun[];
	references: TemplateReference[];
	/** The code does not parse as the code generation writes it, like `foo.` or `foo(` being typed. */
	hasError: boolean;
	/** How the code is written where it does not parse and what is wrong is at its end. */
	repair?: ExpressionRepair;
	/** Whether a token is missing inside the code, which is written as it is: no copy of the code parses. */
	isBroken?: boolean;
	/**
	 * Whether the code after a `(` reads as the parameters of an arrow function, like `a ? : b` being typed, so that what
	 * is before it has to end with `notParameters`.
	 */
	readsAsParameters?: boolean;
	/** The offsets in the code where a name is missing that no reference names, like the name of a member. */
	missingNames?: number[];
	/** Of a narrowing position, whether the code accesses a property, like `a.b` or `a[b]`. */
	accessesProperty?: boolean;
}

/** The parameters of a slot, which the value of its directive is. */
export interface SlotParameters {
	/** The range in the value of the type annotation of each parameter, if it has one. */
	types: ([start: number, end: number] | undefined)[];
}

/** A `:class` binding: the syntax tree of its code in parentheses, and what the code is read from. */
export interface ClassBinding {
	ast: ts.SourceFile;
	runs: readonly CodeRun[];
}

/** A name, or a place for one, that a block scope completes. Its offsets are from the start of its `ScopePart`. */
export interface TemplateScopeMember {
	/** The spelling in the generated code, including any Unicode escapes, for completion inside the name. */
	name: string;
	offset: number;
	/** The name as written, like the hyphenated `v-my-dir` of `vMyDir`. */
	sourceName: string;
	/**
	 * The ranges of the block where the name is typed but for the inside of the name: its start with the blanks before it,
	 * and the blanks where a name is missing or may be typed. Each range is of blanks as the code has them: a comment,
	 * which may be a directive of TypeScript, or a blank that the block writes as a character reference is between two.
	 */
	places: (readonly [start: number, end: number])[];
	/** The name of a shorthand property, at whose start the code before it completes the keys of the object. */
	isShorthand?: boolean;
	/** The names that the expression declares around it, which hide those of the block scope. */
	expressionLocals?: string[];
}

/**
 * What a block scope has in one node: in the one that it belongs to, or in one that the traversal enters within it. What is
 * in a node that is entered within that one is a part of its own. A node that is moved has the same: all offsets are from
 * its start, those of a style from the start of the style.
 */
export interface ScopePart {
	/** The expressions by their offsets. */
	expressions: Map<number, TemplateExpression>;
	/** What the block scope lists, in the order of the first reference: members, and nodes or styles with their own. */
	members: (TemplateScopeMember | ScopePartOwner)[];
}

export type ScopePartOwner = TemplateNode | IRStyle;

/** The names that a block scope declares, and those that it lists as its own. */
export interface ScopeNames {
	/** The names that the block scope declares, like the aliases of a `v-for`. */
	declared: ReadonlySet<string>;
	/**
	 * The declared names of the block scope and the block scopes around it that their members reference when the
	 * block scope ends, and the names that the code of the block scope always reads, like `$event`. A member that
	 * references another variable of the name, which the block scope hides, does not count.
	 */
	locals: readonly string[];
}

/** The template, a `v-for`, a slot, an inline handler, or the styles. */
export interface TemplateBlockScope extends ScopePart {
	names: ScopeNames;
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

/** A node of the template that the traversal enters, or that a compound expression has. */
export type TemplateNode = CompilerDOM.RootNode | CompilerDOM.TemplateChildNode | CompilerDOM.SimpleExpressionNode;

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

const noNames: ScopeNames = { declared: new Set(), locals: [] };

class BlockScope extends Scope {
	readonly data: TemplateBlockScope = {
		// known when the block scope ends
		names: noNames,
		expressions: new Map(),
		members: [],
	};
	/** The part that the traversal is in, and what its offsets are from. */
	part: ScopePart = this.data;
	start = 0;
	/** Of a `v-for` or a slot, the offset in the template's content of the code that declares its names. */
	declaration?: number;
	read = new Set<string>();
	memberNames = new Set<string>();
	memberOffsets = new Map<IRBlock, Set<number>>();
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
 * generation, which reads `blockScopes` by the node of each block scope, and `scopeParts` by the node that it is in.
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
	const scopeParts = new Map<ScopePartOwner, ScopePart>();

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
		reads.push(() => openBlockScope(scope, template));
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
			visitTemplateChild(template, isVapor, template.ast);
			// of the elements that the traversal skips too, whose class names refer to the styles all the same
			for (const node of forEachElementNode(template.ast)) {
				for (const prop of node.props) {
					visitClassBinding(template, prop);
				}
			}
		}
		reads.push(() => closeBlockScope(scope));
	}

	if (ir.styles.length) {
		const scope = new BlockScope();
		reads.push(() => {
			names = styleNames;
			openBlockScope(scope, ir.styles);
		});
		for (const style of ir.styles) {
			visitPart(style, () => {
				for (const binding of style.bindings) {
					visitInterpolation(style, binding.text, binding.offset, `(`, `)`);
				}
			});
		}
		reads.push(() => closeBlockScope(scope));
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
		/** In the order of the code that completes their members, which each has at its start. */
		blockScopes: blockScopes as ReadonlyMap<TemplateBlockScopeOwner, TemplateBlockScope>,
		/** What the block scope around it has in each node that the traversal enters, and in each style. */
		scopeParts: scopeParts as ReadonlyMap<ScopePartOwner, ScopePart>,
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
		/** The form of each inline handler. One that is the body of the handler has a block scope. */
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

	function openBlockScope(scope: BlockScope, owner: TemplateBlockScopeOwner) {
		blockScopes.set(owner, scope.data);
		scope.start = getStart(owner);
		return openScope(scope);
	}

	/** What `visit` visits is in `owner`, which starts at `start`: a part of the block scope around it. */
	function visitPart(owner: ScopePartOwner, visit: () => void) {
		let around: Pick<BlockScope, 'part' | 'start'>;
		reads.push(() => {
			const scope = getBlockScope();
			around = { part: scope.part, start: scope.start };
			scope.part.members.push(owner);
			scope.part = { expressions: new Map(), members: [] };
			scope.start = getStart(owner);
			scopeParts.set(owner, scope.part);
		});
		visit();
		reads.push(() => Object.assign(getBlockScope(), around));
	}

	function closeBlockScope(scope: BlockScope) {
		scope.end();
		const around = scopes.filter(scope => scope instanceof BlockScope);
		const readVariables = getReadVariables([...around, scope]);
		const ownNames = [...scope.memberNames].filter(name => readVariables.has(name));
		scope.data.names = {
			declared: new Set([...scope].map(ownText)),
			locals: [...new Set([...scope.read, ...ownNames, ...readVariables])].map(ownText),
		};
	}

	function getBlockScope() {
		return [...scopes].reverse().find(scope => scope instanceof BlockScope)!;
	}

	function addExpression(start: number, expression: TemplateExpression) {
		const scope = getBlockScope();
		scope.part.expressions.set(start - scope.start, expression);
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
		places: TemplateScopeMember['places'] = [[offset, offset]],
		isShorthand = false,
		expressionLocals?: string[],
		spelling = name,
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
				if (!offsets.has(offset)) {
					offsets.add(offset);
					if (isListed) {
						scope.memberNames.add(name);
					}
					expressionLocals ??= getExpressionLocals(i + 1);
					const { start } = scope;
					scope.part.members.push({
						name: spelling,
						offset: offset - start,
						sourceName,
						places: places.map(([from, end]) => [from - start, end - start]),
						...isShorthand && { isShorthand },
						...expressionLocals.length && { expressionLocals },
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

	/** The names that the scopes of an expression declare, which are those from `depth` on. */
	function getExpressionLocals(depth: number) {
		return getNames(scopes.slice(depth));
	}

	function addExpressionLocals(reference: TemplateReference, depth: number) {
		const expressionLocals = getExpressionLocals(depth);
		if (reference.member && expressionLocals.length) {
			reference.expressionLocals = expressionLocals;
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
		let item = listExpression(block, code, prefix, suffix);
		let readsAsParameters = false;
		if (item && prefix.endsWith('(')) {
			relists.push(() => {
				readsAsParameters = isParameterList(ts, item!.ast!, prefix.length);
				if (readsAsParameters) {
					item = list(block, prefix + notParameters + code + suffix);
				}
			});
		}
		reads.push(() =>
			readInterpolation(block, code, start, readsAsParameters ? prefix + notParameters : prefix, item, {
				...options,
				readsAsParameters,
			})
		);
	}

	/** `item`: the code after `prefix`, or `undefined` for an identifier. */
	function readInterpolation(
		block: IRBlock,
		code: string,
		start: number,
		prefix: string,
		item: ListedText | undefined,
		{
			isWriteBack = false,
			inNarrowing = false,
			isEndTag = false,
			isBlankValid = false,
			isHandler = false,
			readsAsParameters = false,
		} = {},
	) {
		const references: TemplateReference[] = [];
		const runs = readCodeRuns(block, start, code);
		const offsets = new DecodedOffsets(runs, start);
		const expression: TemplateExpression = {
			code,
			runs,
			references,
			hasError: false,
			...readsAsParameters && { readsAsParameters },
		};
		addExpression(start, expression);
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
				// a name may be typed before and after a keyword, as around any other expression
				member: record(block, code, start, sourceText(0, code.length))
					|| record(block, '', start, '', [[start, start], [toSource(code.length), toSource(code.length)]]),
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
			&& [...ast.statements, ast.endOfFileToken].some(node => hasSyntaxError(ts, node));
		if (inNarrowing) {
			expression.accessesProperty = accessesProperty(ts, ast);
		}
		let missingNames: ts.Node[] = [];
		if (expression.hasError) {
			const { isBroken, ...result } = repairExpression(ts, ast, prefix, code);
			({ repair: expression.repair, missingNames } = result);
			if (isBroken) {
				expression.isBroken = true;
			}
		}
		// the code that TypeScript does not take into the expression is not written
		const cut = expression.repair?.end ?? code.length;
		/** The offsets of the code from `offset` to `end`, trivia of it, that are not in a comment. */
		const getBlanks = (offset: number, end: number) =>
			getBlankOffsets(ts, ast.text, offset + prefix.length, end + prefix.length).map(blank => blank - prefix.length);
		/** The ranges of the block that `blanks`, offsets of the code in order, are. */
		const toPlaces = (blanks: number[]) => {
			const places: [start: number, end: number][] = [];
			for (const [i, blank] of blanks.entries()) {
				const offset = toSource(blank);
				const last = places.at(-1);
				if (
					last && blank === blanks[i - 1]! + 1 && offset === last[1] + 1
					&& block.content[last[1]] === code[blank - 1]
				) {
					last[1] = offset;
				}
				else {
					places.push([offset, offset]);
				}
			}
			return places;
		};
		const recordMissing = (offset: number, blanks: number[], expressionLocals?: string[]) =>
			record(block, '', toSource(offset), '', toPlaces(blanks), false, expressionLocals);
		/**
		 * The offsets before the name at `offset` of the code that are its place too, after the token that ends at `pos` of
		 * the text of the syntax tree, but for the one right after a word, which a name there would go on with.
		 */
		const getBlanksBefore = (pos: number, offset: number) => {
			const from = pos - prefix.length + (/[\w$]/.test(ast.text[pos - 1] ?? '') ? 1 : 0);
			return getBlanks(Math.max(pos - prefix.length, 0), offset).filter(blank => from <= blank && blank < offset);
		};
		// the edges of the expressions and statements, by their offset in the text of the syntax tree, with the scopes of
		// the expression around them
		const edges = new Map<number, { scopes: Scope[]; statementStart?: TemplateReference['statementStart'] }>();
		/** Whether a name may be typed at the end of a word: of a keyword or a number, not of a name, which goes on there. */
		const wordEnds = new Map<number, boolean>();
		/** The ends of the nodes whose last token is missing, like the name after `a.` or the type after `a as`. */
		const unfinished = new Set<number>();
		let writes: Set<ts.Node> | undefined;
		const slotsIds: ts.Identifier[] = [];
		for (const item of forEachDeclarations(ts, ast, ast, ctx, scope, inNarrowing)) {
			if ('edgesOf' in item) {
				const { edgesOf: node } = item;
				for (const pos of [node.pos, node.end]) {
					if (!edges.has(pos)) {
						edges.set(pos, { scopes: scopes.slice(depth) });
					}
				}
				if (ts.isStatement(node) && !ts.isBlock(node)) {
					edges.get(node.pos)!.statementStart = getStatementBody(ts, node.parent, isHandler);
				}
				if (expression.hasError && endsWithMissing(node)) {
					unfinished.add(node.end);
				}
				if (/[\w$\P{ASCII}]/u.test(ast.text[node.end - 1] ?? '')) {
					// the innermost node that ends there comes last
					wordEnds.set(node.end, !ts.isIdentifier(node) && !node.forEachChild(() => true));
				}
				continue;
			}
			if ('missing' in item) {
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
					member: recordMissing(offset, getBlanks(offset, end)),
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
			const name = id.text;
			if (name && getStartEnd(id, ast).start - prefix.length >= cut) {
				continue;
			}
			const offset = Math.min(getStartEnd(id, ast).start - prefix.length, cut);
			// the start of a missing name is before the trivia, which the next token ends
			const end = name ? id.end - prefix.length : Math.min(ts.skipTrivia(ast.text, id.pos) - prefix.length, cut);
			missingNames = missingNames.filter(node => node !== id);
			// the blanks before a name are its place too, but those before the key of a shorthand property or in a type
			const blanks = name && !isShorthand && !inTypeQuery ? getBlanksBefore(id.pos, offset) : [];
			const member = name
				? record(
					block,
					name,
					toSource(offset),
					sourceText(offset, end),
					toPlaces([...blanks, offset]),
					isShorthand,
					undefined,
					name.length === end - offset ? name : code.slice(offset, end),
				)
				: recordMissing(offset, getBlanks(offset, end));
			const reach = blanks.length && offset - blanks[0]!;
			references.push({
				name,
				offset,
				end,
				isShorthand,
				inTypeQuery,
				isNewOperand,
				local: skipped,
				member,
				...member && reach && { leading: reach },
			});
			addExpressionLocals(references.at(-1)!, depth);
			const statementStart = getStatementStart(ts, id, isHandler);
			if (statementStart) {
				references.at(-1)!.statementStart = statementStart;
			}
			if (!name && ts.isPropertyAssignment(id.parent) && id.parent.initializer === id) {
				references.at(-1)!.isMissingValue = true;
			}
			if (!isEndTag) {
				writes ??= collectWrites(ts, ast, isWriteBack);
				visitVariableAccess(block, name, toSource(offset), skipped, writes.has(id));
			}
			if (!skipped) {
				visitNarrowing(name, isNarrowing || inTypeQuery);
				if (name === '$slots' && block === ir.template && !isEndTag) {
					slotsIds.push(id);
				}
			}
		}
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
					member: recordMissing(offset, getBlanks(offset, cut)),
					statementStart: 'handler',
				});
				addExpressionLocals(references.at(-1)!, depth);
			}
		}
		// The places around the expressions and statements that no name takes, as before a number and after an expression.
		const taken = new Set<number>();
		for (const { member, offset, leading = 0, end } of references) {
			for (let place = offset - leading; member && place <= end; place++) {
				taken.add(place);
			}
		}
		for (const [pos, { scopes, statementStart }] of edges) {
			const from = pos - prefix.length;
			if (from < 0 || from > cut || unfinished.has(pos)) {
				continue;
			}
			const end = Math.min(ts.skipTrivia(ast.text, pos) - prefix.length, cut);
			const blanks = getBlanks(from, end)
				.filter(blank => !taken.has(blank) && (blank > from || wordEnds.get(pos) !== false));
			if (blanks.length) {
				const expressionLocals = getNames(scopes);
				references.push({
					name: '',
					offset: blanks[0]!,
					end: blanks.at(-1)!,
					isShorthand: false,
					inTypeQuery: false,
					isNewOperand: false,
					local: true,
					member: recordMissing(blanks[0]!, blanks, expressionLocals),
					...expressionLocals.length && { expressionLocals },
					...statementStart && { statementStart },
				});
			}
		}
		scope.end();
		if (missingNames.length) {
			// after the blanks, which are the place of the name too
			expression.missingNames = missingNames.map(({ pos }) =>
				Math.min(pos + /^\s*/.exec(ast.text.slice(pos))![0].length - prefix.length, cut)
			);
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
		addExpression(start, { code: name, references: [reference], hasError: false });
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
			const [key, closer] = getDynamicArgKey(arg);
			visitInterpolation(template, key, arg.loc.start.offset, '', closer);
		}
	}

	function enter(node: TemplateNode) {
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
		node: TemplateNode,
		enterNode = true,
		treatTemplateAsFragment = false,
	) {
		if (!enterNode) {
			visitNode(template, isVapor, node, treatTemplateAsFragment);
			return;
		}
		if (enter(node)) {
			if (node.type !== CompilerDOM.NodeTypes.TEXT) {
				visitPart(node, () => visitNode(template, isVapor, node, treatTemplateAsFragment));
			}
			commentBuffer.length = 0;
		}
	}

	function visitNode(
		template: IRTemplate,
		isVapor: boolean,
		node: TemplateNode,
		treatTemplateAsFragment: boolean,
	) {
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
						runs: readCodeRuns(template, loc.start.offset, content),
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
		reads.push(() => openBlockScope(scope, node));
		if (slotDir?.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
			scope.declaration = slotDir.exp.loc.start.offset;
			const { content, loc } = slotDir.exp;
			const prefix = `(`;
			const item = list(template, `${prefix}${content}) => {}`);
			reads.push(() => {
				const ast = item.ast!;
				const statement = ast.statements[0];
				if (statement && ts.isExpressionStatement(statement) && ts.isArrowFunction(statement.expression)) {
					slotParameters.set(slotDir, {
						types: statement.expression.parameters.map(({ name, type }) =>
							type && [name.end - prefix.length, type.end - prefix.length]
						),
					});
					readInterpolation(template, content, loc.start.offset, prefix, item);
				}
				scope.declare(...collectBindingNames(ts, ast));
			});
		}
		for (const child of node.children) {
			visitTemplateChild(template, isVapor, child);
		}
		reads.push(() => closeBlockScope(scope));
	}

	function visitVFor(template: IRTemplate, isVapor: boolean, node: CompilerDOM.ForNode) {
		const { source } = node.parseResult;
		const { leftExpressionRange, leftExpressionText } = parseVForNode(node);
		if (source.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
			visitInterpolation(template, source.content, source.loc.start.offset, `(`, `)`);
		}
		const scope = new BlockScope();
		reads.push(() => openBlockScope(scope, node));
		if (leftExpressionRange && leftExpressionText) {
			scope.declaration = leftExpressionRange.start;
			const item = list(template, getVForAliasesCode(leftExpressionText));
			const defaults: (() => void)[] = [];
			relists.push(() => {
				const runs = readCodeRuns(template, leftExpressionRange.start, leftExpressionText);
				const offsets = new DecodedOffsets(runs, leftExpressionRange.start);
				const aliases: VForAliases = {
					text: leftExpressionText,
					start: leftExpressionRange.start - node.loc.start.offset,
					runs,
					...readVForAliases(ts, item.ast!),
				};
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
		reads.push(() => closeBlockScope(scope));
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
					const [key, closer] = getDynamicArgKey(arg);
					failedExpressions.push(
						() => visitInterpolation(template, key, arg.loc.start.offset, `(`, `${closer})`),
						() => visitEventExpression(template, prop),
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
				if (propName === undefined || (hasDataAttributes(node) && vueCompilerOptions.isDataAttribute(propName))) {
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
			item = isHandlerBody(form)
				? listExpression(template, code, '', '')
				: listExpression(template, code, `(`, `)`);
		});
		reads.push(() => {
			if (!isHandlerBody(handlerForms.get(prop)!)) {
				readInterpolation(template, code, start, `(`, item, { isHandler: true });
				return;
			}
			const scope = openBlockScope(new BlockScope(), prop);
			scope.declare('$event');
			scope.read.add('$event');
			readInterpolation(template, code, start, '', item, { isHandler: true });
			closeBlockScope(scope);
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

/** What the offsets of a block scope, or of a part of one, are from. */
export function getStart(owner: TemplateBlockScopeOwner | ScopePartOwner) {
	return 'loc' in owner ? owner.loc.start.offset : 0;
}

/**
 * The range of all of `node`: the location of a `v-if` chain and of neighboring interpolations is that of the first, and
 * the one of a `v-for` is that of the directive.
 */
export function getRange(node: TemplateNode) {
	const nodes = node.type === CompilerDOM.NodeTypes.IF
		? node.branches
		: node.type === CompilerDOM.NodeTypes.COMPOUND_EXPRESSION
		? node.children.filter(child => typeof child === 'object')
		: node.type === CompilerDOM.NodeTypes.FOR
		? node.children
		: [node];
	return { start: (nodes[0] ?? node).loc.start.offset, end: (nodes.at(-1) ?? node).loc.end.offset };
}

/** Whether the last token of `node` is a name that the code misses. */
function endsWithMissing(node: ts.Node) {
	for (let last: ts.Node | undefined = node; last;) {
		node = last;
		last = undefined;
		node.forEachChild(child => {
			last = child;
		});
	}
	return node.pos === node.end;
}

/**
 * The variables that the members of `scopes` read, from the outermost one on. A scope hides those of its names around it:
 * a member of one of these reads another variable.
 */
function getReadVariables(scopes: readonly BlockScope[]) {
	const declared = new Set<string>();
	const read = new Set<string>();
	for (const scope of scopes) {
		for (const name of scope) {
			declared.add(name);
			read.delete(name);
		}
		for (const name of scope.memberNames) {
			if (declared.has(name)) {
				read.add(name);
			}
		}
	}
	return read;
}

function getNames(scopes: readonly Scope[]) {
	return [...new Set(scopes.flatMap(scope => [...scope]))];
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

/**
 * The nodes that an expression writes, without the `!`, `as` or parentheses around them: the targets of its assignments,
 * increments and decrements, and itself where the template writes it (`isWriteBack`).
 */
function collectWrites(ts: TypeScript, ast: ts.SourceFile, isWriteBack: boolean) {
	const writes = new Set<ts.Node>();
	const statement = isWriteBack ? ast.statements[0] : undefined;
	if (statement && ts.isExpressionStatement(statement)) {
		writes.add(getUnwrappedExpression(ts, statement.expression));
	}
	ast.forEachChild(function visit(node) {
		if (
			ts.isBinaryExpression(node)
			&& node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment
			&& node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
		) {
			writes.add(getUnwrappedExpression(ts, node.left));
		}
		else if (
			(ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node))
			&& (node.operator === ts.SyntaxKind.PlusPlusToken || node.operator === ts.SyntaxKind.MinusMinusToken)
		) {
			writes.add(getUnwrappedExpression(ts, node.operand));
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
