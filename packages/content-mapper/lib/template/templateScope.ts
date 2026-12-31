import * as CompilerDOM from '@vue/compiler-dom';
import { camelize, capitalize, isBuiltInDirective } from '@vue/shared';
import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import { hyphenateTag, identifierRE } from '../names.js';
import { collectBindingNames } from '../script/bindingPatterns.js';
import type { EventName } from '../script/eventNames.js';
import type { IR, IRBlock, IRStyle, IRTemplate, TypeScript, VueCompilerOptions } from '../types.js';
import { getTypeScriptASTs } from '../typescript/typescriptAST.js';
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
import {
	type BlockScopeRead,
	type ElementRead,
	type ElementScopeInput,
	ElementScopeReader,
	type ElementScopeSource,
	type ExpressionOptions,
	type ExpressionRead,
	type Given,
	type ListedText,
	type ScopeRead,
	type ScopeReading,
} from './elementScope.js';
import { getWrittenTagOffsets } from './elementTag.js';
import { getRange, getStart } from './elementText.js';
import { type ExpressionRepair, isParameterList, notParameters } from './expressionRepair.js';
import { forEachElementNode } from './forEachTemplateNode.js';
import type { TemplateScopeReuse } from './scopeReuse.js';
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
import { AskedNames, AskedValues, trackOptions } from './tracked.js';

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
	/** The names in the strings of the first argument of a call of it, which are of events if it is `emit`. */
	eventNames?: EventName[];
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
	/** Of a member or a key, the names that the expression declares around it, which the block scope does not list. */
	expressionLocals?: readonly string[];
	/** The body whose statement the reference starts, a statement of its own: an inline handler or a function. */
	statementStart?: 'handler' | 'function' | 'async function';
	/** Whether the name is missing where an argument, an array element or the value of a property is. */
	isMissingValue?: boolean;
	/**
	 * Whether the code is a place of a key in an object literal, with the key if it has one, and no name. TypeScript completes
	 * none there, as it would list what the generated code sees where the object has no type: the language server does.
	 */
	isObjectKey?: boolean;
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
	/** The names that the expression declares around it, which hide those of the block scope. */
	expressionLocals?: readonly string[];
}

/**
 * What a block scope has in one node: in the one that it belongs to, or in one that the traversal enters within it. What is
 * in a node that is entered within that one is a part of its own. A node that is moved has the same: all offsets are from
 * its start, those of a style from the start of the style.
 */
export interface ScopePart {
	/** The expressions by their offsets. */
	expressions: Map<number, TemplateExpression>;
	/** What the block scope lists, in the order of the first reference: members, and what it has in each element in it. */
	members: (TemplateScopeMember | ScopePart)[];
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

/** An element, or a style, as the traversal leaves it to be read, with what is around it for those who ask (`input`). */
class TraversedElement implements ElementScopeSource {
	readonly input = new AskedValues<ElementScopeInput>(this);
	/** The names that the traversal asks the options for. */
	askedNames: readonly string[] = [];
	/** What reads the element around it, when it is read. */
	reader: ElementScopeReader | undefined;

	constructor(
		readonly node: ScopePartOwner,
		readonly reads: ScopeRead[],
		private readonly isFragment: boolean,
		private readonly around: TraversedElement | undefined,
		/** Whether it is in a component of the element around it. */
		private readonly isInOwnComponent: boolean,
	) {}

	isInComponent() {
		return this.isInOwnComponent || !!this.around?.input.get('isInComponent');
	}

	treatTemplateAsFragment() {
		return this.isFragment;
	}

	readVariables() {
		return this.reader!.getReadVariables();
	}
}

/** What a block scope has in an element, and where the element is in the template. */
export interface PlacedScopePart {
	part: ScopePart;
	start: number;
}

/** A block scope of the template, whose names are declared at `declaration`. Two that are alike can have one `scope`. */
export interface PlacedBlockScope {
	scope: TemplateBlockScope;
	declaration: number | undefined;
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
 * what is to be read from the syntax trees and the scopes, in order (`reads`), which each element has its own of and which
 * are read once the list is parsed (`ElementScopeReader`). The texts that depend on a syntax tree are listed in between
 * (`relists`) and take a second request.
 */
export function collectTemplateScope(
	ts: TypeScript,
	ir: IR,
	templateOptions: TemplateScopeOptions,
	reuse?: TemplateScopeReuse,
) {
	const { vueCompilerOptions, isVapor, hasDefineSlots, ...lists } = templateOptions;
	const blockScopes = new Map<TemplateBlockScopeOwner, TemplateBlockScope>();
	const scopeParts = new Map<ScopePartOwner, ScopePart>();
	const templateRefs = new Map<string, TemplateRef[]>();
	const slots: TemplateSlot[] = [];
	const dynamicSlots: CompilerDOM.ElementNode[] = [];
	const singleRootNodes = new Set<CompilerDOM.ElementNode | null>();
	const rootElements: CompilerDOM.ElementNode[] = [];
	const handlerForms = new Map<CompilerDOM.DirectiveNode, HandlerForm>();
	const vForAliases = new Map<CompilerDOM.ForNode, VForAliases>();
	const slotParameters = new Map<CompilerDOM.DirectiveNode, SlotParameters>();
	const classBindings = new Map<CompilerDOM.DirectiveNode, ClassBinding>();

	const dollarVars = new Set<string>();
	if (ir.template) {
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
	}

	/** Whether each node of the template is at one place of its text. */
	const hasPlaces = !ir.template?.html && !ir.template?.blanks?.length;
	const elementScopes = ir.template && reuse?.start(ir.template, templateOptions);
	const asked = new AskedNames();
	const options = { ...lists, dollarVars };
	const { setupBindings, localDirectives } = trackOptions(options, asked);

	let listed: ListedText[] = [];
	const relists: (() => void)[] = [];

	const elements: TraversedElement[] = [];
	/** The element that the traversal is in. */
	let element: TraversedElement | undefined;
	/** What is to be read of the element, or of a block scope of it. */
	let reads: ScopeRead[] = [];
	/** How many components of the element the traversal is in. */
	let components = 0;
	let vForDepth = 0;
	const commentBuffer: CompilerDOM.CommentNode[] = [];

	if (ir.template) {
		const template = ir.template;
		visitBlockScope(template, () => {
			if (!template.ast) {
				return;
			}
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
		});
	}
	const templateReads = reads;

	reads = [];
	if (ir.styles.length) {
		visitBlockScope(ir.styles, () => {
			for (const style of ir.styles) {
				visitElementOf(style, false, () => {
					for (const binding of style.bindings) {
						visitInterpolation(style, binding.text, binding.offset, `(`, `)`);
					}
				});
			}
		});
	}
	const styleReads = reads;

	parseListed();
	for (const relist of relists) {
		relist();
	}
	parseListed();

	const reading: ScopeReading = { ts, options: trackOptions(options, asked), asked, readElement };
	const templateNames = new Set<string>();
	const styleNames = new Set<string>();
	const dotValueBindings = new Set<string>();
	let readsSlotsDynamically = false;
	const given = collect(templateReads, templateNames);
	collect(styleReads, styleNames);
	elementScopes?.end(scopeParts);

	return withPlaced(given, {
		templateNames,
		styleNames,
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
	});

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

	/** Lists what `visit` visits to be read in the block scope of `owner`. */
	function visitBlockScope(owner: TemplateBlockScopeOwner, visit: () => void) {
		const around = reads;
		reads = [];
		around.push({ read: 'blockScope', owner, reads });
		visit();
		reads = around;
	}

	/** What `visit` visits is read as an element, from the text and in the place of `node`. */
	function visitElementOf(node: ScopePartOwner, treatTemplateAsFragment: boolean, visit: () => void) {
		const around = { element, reads, components };
		const current = new TraversedElement(node, [], treatTemplateAsFragment, around.element, around.components > 0);
		reads.push({ read: 'element', element: elements.length, start: getStart(node) });
		elements.push(current);
		({ reads } = element = current);
		components = 0;
		[, current.askedNames] = asked.collect(visit);
		({ element, reads, components } = around);
	}

	function readElement(index: number, around: ElementScopeReader) {
		const element = elements[index]!;
		const { node, input } = element;
		const namesAround = around.getNamesAround();
		element.reader = around;
		let scope = elementScopes?.get(node, input, namesAround);
		if (!scope) {
			const isTemplate = 'loc' in node;
			// a node of a template that is written in another language or format is not at one place of its text
			const range = isTemplate && hasPlaces ? getRange(node) : undefined;
			const start = getStart(node);
			const reader = new ElementScopeReader(
				reading,
				start,
				range ? { content: ir.template!.content.slice(range.start, range.end) } : isTemplate ? ir.template! : node,
				start - (range?.start ?? 0),
				isTemplate,
				input,
				namesAround,
				// the body of a pug mixin is in an element for each call, and in the block scope around these once
				range ? undefined : around.getMemberOffsets(),
			);
			scope = reader.read(element.reads, element.askedNames);
		}
		return scope;
	}

	/** Reads what the traversal lists, and collects what the elements give. */
	function collect(reads: readonly ScopeRead[], names: Set<string>) {
		const input = new AskedValues<ElementScopeInput>({
			isInComponent: () => false,
			treatTemplateAsFragment: () => false,
			readVariables: () => [],
		});
		const { given } = new ElementScopeReader(reading, 0, { content: '' }, 0, false, input, new Set()).read(reads, []);
		add(given, reads);
		return given;

		function add(given: readonly Given[], reads: readonly ScopeRead[]) {
			// the block scopes and the elements, in the order in which they are given
			const inner = getInnerReads(reads).values();
			for (const item of given) {
				if (typeof item === 'string') {
					names.add(item);
					continue;
				}
				switch (item.kind) {
					case 'element': {
						const { node, reads } = elements[(inner.next().value as ElementRead).element]!;
						scopeParts.set(node, item.scope);
						add(item.scope.given, reads);
						break;
					}
					case 'blockScope': {
						const { owner, reads } = inner.next().value as BlockScopeRead;
						blockScopes.set(owner, item.scope);
						add(item.given, reads);
						break;
					}
					case 'dotValueBinding': {
						dotValueBindings.add(item.name);
						break;
					}
					case 'dynamicSlotRead': {
						readsSlotsDynamically = true;
						break;
					}
					case 'variableAccess':
					case 'inlayHint':
					case 'slotRead': {
						// `withPlaced`
						break;
					}
					default: {
						item satisfies never;
					}
				}
			}
		}
	}

	/** The code between `prefix` and `suffix` is an expression, which is read where it is visited. */
	function visitInterpolation(
		block: IRBlock,
		code: string,
		start: number,
		prefix = '',
		suffix = '',
		options: ExpressionOptions = {},
	) {
		const read = createExpressionRead(block, code, start, prefix, suffix, options);
		reads.push(read);
		if (read.item && prefix.endsWith('(')) {
			relists.push(() => {
				if (isParameterList(ts, read.item!.ast!, prefix.length)) {
					read.item = list(block, prefix + notParameters + code + suffix);
					read.prefix = prefix + notParameters;
					read.options = { ...options, readsAsParameters: true };
				}
			});
		}
	}

	function createExpressionRead(
		block: IRBlock,
		code: string,
		start: number,
		prefix: string,
		suffix: string,
		options: ExpressionOptions = {},
	): ExpressionRead {
		return {
			read: 'expression',
			code,
			start,
			prefix,
			item: listExpression(block, code, prefix, suffix),
			options,
		};
	}

	function visitIdentifier(name: string, start: number, isValue = false) {
		reads.push({ read: 'identifier', name, start, isValue });
	}

	/** Lists what `read` gives to be read here, which it knows once the texts that the traversal lists are parsed. */
	function visitParsed(read: () => ScopeRead[]) {
		const item: ScopeRead & { reads: ScopeRead[] } = { read: 'list', reads: [] };
		reads.push(item);
		relists.push(() => {
			item.reads = read();
		});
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

	function enterNode(node: TemplateNode) {
		if (node.type === CompilerDOM.NodeTypes.COMMENT) {
			commentBuffer.push(node);
			return false;
		}
		const comments = commentBuffer.splice(0);
		return !comments.some(comment => comment.loc.source.match(directiveCommentRE)?.groups!.name === 'skip');
	}

	/** `isEntered`: whether the node is an element of its own rather than a part of the one that the traversal is in. */
	function visitTemplateChild(
		template: IRTemplate,
		isVapor: boolean,
		node: TemplateNode,
		isEntered = true,
		treatTemplateAsFragment = false,
	) {
		if (!isEntered) {
			visitNode(template, isVapor, node, () => treatTemplateAsFragment);
			return;
		}
		if (enterNode(node)) {
			if (node.type !== CompilerDOM.NodeTypes.TEXT) {
				visitElementOf(
					node,
					treatTemplateAsFragment,
					() => visitNode(template, isVapor, node, () => element!.input.get('treatTemplateAsFragment')),
				);
			}
			commentBuffer.length = 0;
		}
	}

	function visitNode(
		template: IRTemplate,
		isVapor: boolean,
		node: TemplateNode,
		treatTemplateAsFragment: () => boolean,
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
				const isTemplate = node.tagType === CompilerDOM.ElementTypes.TEMPLATE;
				const slotDir = isTemplate ? node.props.find(CompilerDOM.isVSlot) : undefined;
				if (slotDir && (components || element!.input.get('isInComponent'))) {
					visitVSlot(template, isVapor, node, slotDir);
				}
				else if (isTemplate && treatTemplateAsFragment()) {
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
				visitIdentifier(matchedBinding, tagOffset);
				if (endTagOffset !== undefined) {
					visitIdentifier(matchedBinding, endTagOffset);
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
		reads.push({ read: 'inlayHint', hint });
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
				relists.push(() =>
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
		const exp = slotDir?.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION ? slotDir.exp : undefined;
		visitBlockScope(node, () => {
			if (exp) {
				const { content, loc } = exp;
				const prefix = `(`;
				const item = list(template, `${prefix}${content}) => {}`);
				visitParsed(() => {
					const ast = item.ast!;
					const statement = ast.statements[0];
					const names: ScopeRead = { read: 'names', names: collectBindingNames(ts, ast), start: loc.start.offset };
					if (statement && ts.isExpressionStatement(statement) && ts.isArrowFunction(statement.expression)) {
						slotParameters.set(slotDir!, {
							types: statement.expression.parameters.map(({ name, type }) =>
								type && [name.end - prefix.length, type.end - prefix.length]
							),
						});
						return [
							{ read: 'expression', code: content, start: loc.start.offset, prefix, item, options: {} },
							names,
						];
					}
					return [names];
				});
			}
			for (const child of node.children) {
				visitTemplateChild(template, isVapor, child);
			}
		});
	}

	function visitVFor(template: IRTemplate, isVapor: boolean, node: CompilerDOM.ForNode) {
		const { source } = node.parseResult;
		const { leftExpressionRange, leftExpressionText } = parseVForNode(node);
		if (source.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
			visitInterpolation(template, source.content, source.loc.start.offset, `(`, `)`);
		}
		visitBlockScope(node, () => {
			if (leftExpressionRange && leftExpressionText) {
				const item = list(template, getVForAliasesCode(leftExpressionText));
				visitParsed(() => {
					const runs = readCodeRuns(template, leftExpressionRange.start, leftExpressionText);
					const offsets = new DecodedOffsets(runs, leftExpressionRange.start);
					const aliases: VForAliases = {
						text: leftExpressionText,
						start: leftExpressionRange.start - node.loc.start.offset,
						runs,
						...readVForAliases(ts, item.ast!),
					};
					vForAliases.set(node, aliases);
					return [
						{ read: 'names', names: aliases.bindingNames, start: leftExpressionRange.start },
						...aliases.defaultInitializerRanges.map(([start, end]) =>
							createExpressionRead(template, leftExpressionText.slice(start, end), offsets.toSource(start), '', '')
						),
					];
				});
			}
			vForDepth++;
			for (const child of node.children) {
				visitTemplateChild(template, isVapor, child, false, true);
			}
			vForDepth--;
		});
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
				visitIdentifier(propVariableName, exp.loc.start.offset, true);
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
		visitParsed(() => {
			// the form of the handler decides its wrapping
			const form = getHandlerForm(ts, body.ast!);
			handlerForms.set(prop, form);
			if (!isHandlerBody(form)) {
				return [createExpressionRead(template, code, start, `(`, `)`, { isHandler: true })];
			}
			return [
				{
					read: 'blockScope',
					owner: prop,
					reads: [
						{ read: 'names', names: ['$event'] },
						createExpressionRead(template, code, start, '', '', { isHandler: true }),
					],
				},
				{
					read: 'inlayHint',
					hint: {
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
					},
				},
			];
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
				visitIdentifier(directiveName, prop.loc.start.offset);
			}
			else if (!isBuiltInDirective(prop.name)) {
				reads.push({
					read: 'member',
					name: directiveName,
					start: prop.loc.start.offset,
					sourceName: 'v-' + prop.name,
				});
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

/**
 * `scope` with what the elements of the template give that has a place in it, which few ask for: it is placed then. A
 * function in the one that makes the analysis would keep all of what that has.
 */
function withPlaced<T extends object>(given: readonly Given[], scope: T) {
	let placedParts: Map<PlacedBlockScope, PlacedScopePart[]> | undefined;
	let variableAccesses: VariableAccess[] | undefined;
	let inlayHints: InlayHintInfo[] | undefined;
	let slotReads: TemplateSlotRead[] | undefined;
	return {
		...scope,
		/** Each block scope of the template with all that it has, in the order of its members. */
		get placedParts(): ReadonlyMap<PlacedBlockScope, readonly PlacedScopePart[]> {
			return placedParts ??= place(
				given,
				new Map<PlacedBlockScope, PlacedScopePart[]>(),
				(parts, item, start, scopes) => {
					if (item.kind === 'blockScope') {
						parts.set(scopes[0]!, [{ part: item.scope, start }]);
					}
					else if (item.kind === 'element') {
						parts.get(scopes[0]!)!.push({ part: item.scope, start });
					}
				},
			);
		},
		/** The reads of variables, in template order. */
		get variableAccesses(): readonly VariableAccess[] {
			return variableAccesses ??= place(given, [] as VariableAccess[], (accesses, item, offset, scopes) => {
				if (item.kind === 'variableAccess') {
					const { name, model } = item;
					const declaration = item.isDeclared
						? scopes.find(({ scope }) => scope.names.declared.has(name))?.declaration
						: undefined;
					accesses.push({ name, offset, ...declaration !== undefined && { declaration }, model });
				}
			});
		},
		/** In template order. */
		get inlayHints(): readonly InlayHintInfo[] {
			return inlayHints ??= place(given, [] as InlayHintInfo[], (hints, item, offset) => {
				if (item.kind === 'inlayHint') {
					hints.push({ ...item.hint, offset });
				}
			});
		},
		/** The slots that the template reads from `$slots` by a static name, in template order. */
		get slotReads(): readonly TemplateSlotRead[] {
			return slotReads ??= place(given, [] as TemplateSlotRead[], (reads, item, offset) => {
				if (item.kind === 'slotRead') {
					reads.push({ name: item.name, offset });
				}
			});
		},
	};
}

/**
 * Adds to `list` what `add` takes of all that the elements give but the names, in template order. `start`: where the item is
 * in the template; that of a block scope is the one of its element. `scopes`: the block scopes that it is in, the innermost
 * first, which is itself for a block scope.
 */
function place<T>(
	given: readonly Given[],
	list: T,
	add: (list: T, item: Exclude<Given, string>, start: number, scopes: readonly PlacedBlockScope[]) => void,
): T {
	visit(given, 0, []);
	return list;

	function visit(given: readonly Given[], elementStart: number, scopes: readonly PlacedBlockScope[]) {
		for (const item of given) {
			if (typeof item === 'string') {
				continue;
			}
			if (item.kind === 'blockScope') {
				const declaration = item.start === undefined ? undefined : elementStart + item.start;
				const inner = [{ scope: item.scope, declaration }, ...scopes];
				add(list, item, elementStart, inner);
				visit(item.given, elementStart, inner);
				continue;
			}
			const start = elementStart + ('start' in item ? item.start : 0);
			add(list, item, start, scopes);
			if (item.kind === 'element') {
				visit(item.scope.given, start, scopes);
			}
		}
	}
}

/** The block scopes and the elements among `reads`, in order. */
function getInnerReads(reads: readonly ScopeRead[], inner: (BlockScopeRead | ElementRead)[] = []) {
	for (const read of reads) {
		if (read.read === 'list') {
			getInnerReads(read.reads, inner);
		}
		else if (read.read === 'blockScope' || read.read === 'element') {
			inner.push(read);
		}
	}
	return inner;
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
