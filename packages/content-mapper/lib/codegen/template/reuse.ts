import * as CompilerDOM from '@vue/compiler-dom';
import type { RenderedCode } from '../../result/renderedCode.js';
import type { DecodedOffsets } from '../../template/characterReferences.js';
import { forEachElementNode } from '../../template/forEachTemplateNode.js';
import type { VForAliases } from '../../template/templateExpressions.js';
import type {
	ClassBinding,
	TemplateExpression,
	TemplateNode,
	TemplateScope,
	TemplateScopeMember,
} from '../../template/templateScope.js';
import type { IRTemplate } from '../../types.js';
import { isSlice } from '../plugin.js';
import { PlacedCode, type TsCode, type TsPiece } from '../tsCode.js';
import type {
	MemberList,
	TemplateBlockScopes,
	TemplateDirectives,
	TemplateElementCode,
	TemplateElementInput,
	TemplateSurroundings,
} from './context.js';
import type { TemplateCodegenOptions } from './index.js';

/** What the code of the template reads of the scope analysis. */
export type TemplateCodegenScope = Pick<
	TemplateScope,
	| 'blockScopes'
	| 'nodeScopes'
	| 'elementMembers'
	| 'handlerForms'
	| 'vForAliases'
	| 'slotParameters'
	| 'classBindings'
	| 'singleRootNodes'
	| 'dollarVars'
>;

/** What the code of the elements reads that is of a node of the template. */
type NodeFacts =
	& Omit<TemplateCodegenScope, 'dollarVars'>
	& Pick<TemplateCodegenOptions['slots'], 'elementEnd' | 'instances'>;

/** What the code of all elements reads: every option but those of the nodes. */
type Environment =
	& Omit<TemplateCodegenOptions, 'template' | 'templateScope' | 'slots' | 'render' | 'reuse'>
	& Pick<TemplateCodegenScope, 'dollarVars'>
	& { slots: Omit<TemplateCodegenOptions['slots'], 'elementEnd' | 'instances'> };

/** The code of an element with the input that it was made from, both plain data that holds nothing of the source. */
interface ElementRecord {
	input: ComparedInput;
	/** The offset of the node when the code was made, from which all offsets of the code are. */
	start: number;
	code: RenderedElement;
}

/** The input of an element besides its nodes, without the offset of the element. */
type ComparedInput = { readonly [K in keyof TemplateElementInput]-?: unknown };

/** The code of an element (`TemplateElementCode`), with the offsets of the nodes that it names in place of the nodes. */
interface RenderedElement {
	codes: RenderedCode | undefined;
	variables: number;
	members: [
		key: string,
		{ expressionLocals: string[]; typed?: RenderedCode; ends?: RenderedCode; starts?: RenderedCode },
	][];
	bindingReferences: RenderedCode | undefined;
	syntaxReports: RenderedCode | undefined;
	readsSelfMark: boolean;
	componentInstanceVars: [offset: number, vars: { instanceVar: string; hoistedVar?: string }][];
	slotVars: [offset: number, vars: { propsVar: string; expVar?: string }][];
	inheritedAttrTypes: string[];
	fallthroughTargets: [
		type: string,
		target: { root: boolean; name?: string; maybeSelf?: boolean; component?: boolean },
	][];
	hoistVars: [variable: string, hoisted: string][];
}

interface Version {
	environment: Environment;
	template: IRTemplate;
	ast: CompilerDOM.RootNode;
	/** What the scope analysis and the codegen plugins have for each node, in the order of `factComparers`. */
	getFacts: () => ReadonlyMap<CompilerDOM.Node, readonly unknown[]>;
	getRecord(node: TemplateNode): ElementRecord | undefined;
}

/** The code of the elements of a version of the template: of those of the last version whose input is the same. */
export interface ElementCodes {
	get(node: TemplateNode, input: TemplateElementInput): TemplateElementCode | undefined;
	set(node: TemplateNode, input: TemplateElementInput, code: TemplateElementCode): void;
	/** All elements of the version have their code. */
	end(): void;
}

/**
 * Keeps the code of the elements of the template of a file for its next version. The code of an element is a function of
 * its input: the nodes of the element, what the scope analysis and the codegen plugins have for them, what the code
 * around it decides (`TemplateElementInput`), and what is one for all elements (`Environment`). The next version takes
 * the code only where all of the input is the same, but for how far the element is from the start of the template: its
 * code has offsets from where it was made.
 *
 * All is compared here. What an input has is compared as it is, fields that this does not know included, so that an offset
 * that is not listed as one here makes the code of an element that moves anew, never wrong. The lines and columns of the
 * nodes are not compared: the code does not have them.
 */
export function createTemplateReuse() {
	let last: Version | undefined;
	return { start };

	/** `undefined` for a template of a language or a format whose nodes are not at one place of the text each. */
	function start(options: TemplateCodegenOptions): ElementCodes | undefined {
		const { template, templateScope, slots, render: _render, reuse: _reuse, ...rest } = options;
		const { ast, html, blanks } = template;
		if (!ast) {
			// one that does not compile, as it is being typed: the next one goes on from the last one that did
			return;
		}
		if (html || blanks?.length) {
			last = undefined;
			return;
		}
		const { dollarVars, ...scopeFacts } = templateScope;
		const { elementEnd, instances, ...environmentSlots } = slots;
		let facts: ReturnType<typeof getFacts> | undefined;
		/** The elements whose code is new: a file that is only opened needs no record of them. */
		const generated = new Map<TemplateNode, { input: TemplateElementInput; code: TemplateElementCode }>();
		const version: Version = {
			environment: { ...rest, dollarVars, slots: environmentSlots },
			template,
			ast,
			getFacts: () => facts ??= getFacts({ ...scopeFacts, elementEnd, instances }),
			getRecord(node) {
				const element = generated.get(node);
				if (element) {
					generated.delete(node);
					const code = toRendered(element.code);
					if (code) {
						const start = node.loc.start.offset;
						records.set(node, { input: getComparedInput(element.input, start, getScopeNames), start, code });
					}
				}
				return records.get(node);
			},
		};
		const records = last && isSameEnvironment(last.environment, version.environment)
			? matchRecords(last, version)
			: new Map<TemplateNode, ElementRecord>();

		const scopeNames = new Map<TemplateBlockScopes[number], string>();
		const getScopeNames = (scope: TemplateBlockScopes[number]) => {
			let names = scopeNames.get(scope);
			if (names === undefined) {
				scopeNames.set(scope, names = JSON.stringify([[...scope.declared], scope.locals]));
			}
			return names;
		};
		const elements = new Map<number, CompilerDOM.ElementNode>();
		const getElement = (offset: number) => {
			if (!elements.size) {
				for (const node of forEachElementNode(ast)) {
					elements.set(node.loc.start.offset, node);
				}
			}
			return elements.get(offset)!;
		};
		return {
			get(node, input) {
				const record = records.get(node);
				const start = node.loc.start.offset;
				if (record && isSameData(record.input, getComparedInput(input, start, getScopeNames))) {
					return placeElement(record.code, template, start - record.start, getElement);
				}
			},
			set(node, input, code) {
				records.delete(node);
				generated.set(node, { input, code });
			},
			end() {
				last = version;
			},
		};
	}
}

/** `T` has no functions: one can be the same and have other answers. */
function isSameEnvironment<T extends { [K in keyof T]: T[K] extends (...args: never) => unknown ? never : unknown }>(
	a: T,
	b: T,
) {
	return isSameData(a, b);
}

// input ------------------------------------------------------------------------

function getComparedInput(
	{ directives, surroundings, firstVariable, treatTemplateAsFragment }: TemplateElementInput,
	start: number,
	getScopeNames: (scope: TemplateBlockScopes[number]) => string,
): ComparedInput {
	const { ignore, expectError, generic } = directives;
	const { blockScopes, conditions, componentCtxVar } = surroundings;
	return {
		directives: {
			ignore: ignore && [ignore.start - start, ignore.end - start],
			expectError: expectError && [expectError.start - start, expectError.end - start],
			generic: generic && { ...generic, content: ownText(generic.content), offset: generic.offset - start },
		} satisfies { [K in keyof Required<TemplateDirectives>]: unknown },
		surroundings: {
			// the expressions and the members of the scopes that are in the element are those of its nodes
			blockScopes: blockScopes.map(getScopeNames),
			conditions,
			componentCtxVar,
		} satisfies { [K in keyof TemplateSurroundings]: unknown },
		firstVariable,
		treatTemplateAsFragment,
	};
}

/**
 * The records of the nodes of `version` that are the same as one of the last version, with all that is in them. A node is
 * compared to one with the same text, wherever that is in the tree: an edit that opens or closes an element moves the
 * ones after it to another parent, and puts others before them. Each node is compared once, with the largest one around
 * it that has the text of one of the last version.
 */
function matchRecords(last: Version, version: Version) {
	const kept = new Map<TemplateNode, ElementRecord>();
	const lastNodes = getNodesByText(last.ast);
	const lastFacts = last.getFacts();
	const facts = version.getFacts();
	/** How far what is after the edit moved. */
	const growth = version.ast.source.length - last.ast.source.length;
	match(version.ast);
	return kept;

	function match(node: TemplateNode) {
		const text = getText(node, version.ast);
		const nodes = lastNodes.get(node.type)?.get(text);
		if (nodes) {
			// of several with the text, the one that is where this one was; another one is likely to have other names
			const start = node.loc.start.offset;
			const lastNode = nodes.get(start) ?? nodes.get(start - growth) ?? [...nodes.values()][0]!;
			isSameNode(lastNode, node, start - lastNode.loc.start.offset);
			return;
		}
		for (const child of getChildren(node)) {
			match(child);
		}
	}

	/**
	 * Whether `b` is `a`, moved by `shift`, as what is around it is. A walk from the leaves: whether the nodes in it are the
	 * same is known however the ones around them are.
	 */
	function isSameNode(a: CompilerDOM.Node, b: CompilerDOM.Node, shift: number) {
		if (a.type !== b.type) {
			return false;
		}
		const ownShift = b.loc.start.offset - a.loc.start.offset;
		let isSame = isSameFields(a, b, ownShift);
		if (isSame && isSameFacts(a, b, ownShift)) {
			const record = last.getRecord(a as TemplateNode);
			if (record) {
				kept.set(b as TemplateNode, record);
			}
		}
		else {
			isSame = false;
		}
		return isSame && ownShift === shift;
	}

	function isSameFields(a: object, b: object, shift: number) {
		let isSame = true;
		for (const key in a) {
			if (!isSameValue(a[key as never], b[key as never], shift)) {
				isSame = false;
			}
		}
		return isSame && hasNoOther(b, a);
	}

	function isSameValue(a: unknown, b: unknown, shift: number): boolean {
		if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) {
			return a === b;
		}
		// also those of a template that the edit leaves as it is, whose nodes have records too
		if (Array.isArray(a) || Array.isArray(b)) {
			return Array.isArray(a) && Array.isArray(b) && isSameList(a, b, shift);
		}
		if (isNode(a) || isNode(b)) {
			return isNode(a) && isNode(b) && isSameNode(a, b, shift);
		}
		if (a === b) {
			return true;
		}
		if (isLocation(a) || isLocation(b)) {
			return isLocation(a) && isLocation(b)
				&& a.start.offset + shift === b.start.offset
				&& a.end.offset + shift === b.end.offset
				&& a.source === b.source;
		}
		return a instanceof Set || a instanceof Map ? isSameData(a, b) : isSameFields(a, b, shift);
	}

	function isSameList(a: readonly unknown[], b: readonly unknown[], shift: number) {
		let isSame = a.length === b.length;
		for (let i = 0; i < a.length && i < b.length; i++) {
			if (!isSameValue(a[i], b[i], shift)) {
				isSame = false;
			}
		}
		return isSame;
	}

	function isSameFacts(a: CompilerDOM.Node, b: CompilerDOM.Node, shift: number) {
		const aFacts = lastFacts.get(a);
		const bFacts = facts.get(b);
		if (!aFacts || !bFacts) {
			return aFacts === bFacts;
		}
		const move: Move = { shift, last: last.template, template: version.template };
		return comparers.every((isSame, i) =>
			aFacts[i] === bFacts[i]
			|| aFacts[i] !== undefined && bFacts[i] !== undefined && isSame(aFacts[i], bFacts[i], move)
		);
	}
}

/** The nodes of `ast` that can have code of their own, by their type, their text and their offset. */
function getNodesByText(ast: CompilerDOM.RootNode) {
	const byType = new Map<CompilerDOM.NodeTypes, Map<string, Map<number, TemplateNode>>>();
	add(ast);
	return byType;

	function add(node: TemplateNode) {
		let byText = byType.get(node.type);
		if (!byText) {
			byType.set(node.type, byText = new Map());
		}
		const text = getText(node, ast);
		let nodes = byText.get(text);
		if (!nodes) {
			byText.set(text, nodes = new Map());
		}
		nodes.set(node.loc.start.offset, node);
		for (const child of getChildren(node)) {
			add(child);
		}
	}
}

/** The text of all of `node`: the location of a `v-if` chain and of neighboring interpolations is that of the first. */
function getText(node: TemplateNode, ast: CompilerDOM.RootNode) {
	const last = node.type === CompilerDOM.NodeTypes.IF
		? node.branches.at(-1)!
		: node.type === CompilerDOM.NodeTypes.COMPOUND_EXPRESSION
		? node.children.at(-1) as CompilerDOM.InterpolationNode | CompilerDOM.TextNode
		: undefined;
	return last ? ast.source.slice(node.loc.start.offset, last.loc.end.offset) : node.loc.source;
}

function getChildren(node: TemplateNode): readonly TemplateNode[] {
	const children = node.type === CompilerDOM.NodeTypes.IF
		? node.branches.flatMap(branch => branch.children)
		: node.type === CompilerDOM.NodeTypes.ELEMENT
				|| node.type === CompilerDOM.NodeTypes.FOR
				|| node.type === CompilerDOM.NodeTypes.ROOT
		? node.children
		: [];
	return children.filter(({ type }) => type !== CompilerDOM.NodeTypes.TEXT && type !== CompilerDOM.NodeTypes.COMMENT);
}

function getFacts(facts: NodeFacts) {
	const byNode = new Map<CompilerDOM.Node, unknown[]>();
	for (const [i, key] of factKeys.entries()) {
		for (const [node, fact] of facts[key].entries()) {
			if (node === null || !('type' in node)) {
				// a block, whose scope is around all nodes, or no root
				continue;
			}
			let nodeFacts = byNode.get(node as CompilerDOM.Node);
			if (!nodeFacts) {
				byNode.set(node as CompilerDOM.Node, nodeFacts = []);
			}
			nodeFacts[i] = fact;
		}
	}
	return byNode;
}

function isLocation(value: object): value is CompilerDOM.SourceLocation {
	return 'start' in value && 'end' in value && 'source' in value;
}

function isNode(value: object): value is CompilerDOM.Node {
	return 'type' in value && 'loc' in value;
}

interface Move {
	/** How far the node is from where it was. */
	shift: number;
	/** The template of the last version, and the one of this version. */
	last: IRTemplate;
	template: IRTemplate;
}

type Comparer<T> = (a: T, b: T, move: Move) => boolean;

/** How the fields of `T` are compared that are not the same data where the node moved. */
type FieldComparers<T> = { [K in keyof T]?: Comparer<T[K]> };

type Fact<T> = T extends ReadonlyMap<infer _K, infer V> ? V : unknown;

const isMoved: Comparer<number> = (a, b, { shift }) => a + shift === b;
const isSameOffsets: Comparer<DecodedOffsets | undefined> = (a, b, { shift }) =>
	a && b ? a.isSameAt(b, shift) : a === b;
const isSameBlock: Comparer<unknown> = (a, b, { last, template }) => a === last && b === template;

const expressionComparers: FieldComparers<TemplateExpression> = { offsets: isSameOffsets };
const memberComparers: FieldComparers<TemplateScopeMember> = {
	block: isSameBlock,
	offset: isMoved,
	places: (a, b, move) => isSameItems(a, b, (a, b) => isMoved(a[0], b[0], move) && isMoved(a[1], b[1], move)),
};
const vForAliasesComparers: FieldComparers<VForAliases> = { start: isMoved, offsets: isSameOffsets };
const classBindingComparers: FieldComparers<ClassBinding> = {
	// the syntax tree is that of its text
	ast: (a, b) => a.text === b.text,
	offsets: isSameOffsets,
};
// a piece of another block is not rendered
const pieceComparers: FieldComparers<Exclude<TsPiece, string>> = { source: isSameBlock, start: isMoved, end: isMoved };

const factComparers: { [K in keyof NodeFacts]: Comparer<Fact<NodeFacts[K]>> } = {
	// the expressions and the members are those of the nodes in the block scope
	blockScopes: (a, b) => isSameData([...a.declared], [...b.declared]) && isSameData(a.locals, b.locals),
	nodeScopes: (a, b, move) =>
		isSameItems(
			a.expressions,
			b.expressions,
			([aStart, a], [bStart, b]) => isMoved(aStart, bStart, move) && isSameExcept(a, b, expressionComparers, move),
		)
		&& isSameItems(a.members, b.members, (a, b) => isSameExcept(a, b, memberComparers, move)),
	elementMembers: (a, b) => a[1] - a[0] === b[1] - b[0],
	handlerForms: isSameData,
	vForAliases: (a, b, move) => isSameExcept(a, b, vForAliasesComparers, move),
	slotParameters: isSameData,
	classBindings: (a, b, move) => isSameExcept(a, b, classBindingComparers, move),
	// of a set: any node of it is as another
	singleRootNodes: () => true,
	elementEnd: (a, b, move) =>
		isSameItems(a, b, (a, b) =>
			typeof a === 'string'
				? a === b
				: isPiece(a) && isPiece(b) && isSameExcept(a, b, pieceComparers, move)),
	instances: isSameData,
};
const factKeys = Object.keys(factComparers) as (keyof NodeFacts)[];
const comparers = Object.values(factComparers) as Comparer<unknown>[];

function isPiece(code: TsCode): code is Exclude<TsPiece, string> {
	return typeof code === 'object' && !isSlice(code) && !(code instanceof PlacedCode);
}

function isSameItems<T>(a: readonly T[], b: readonly T[], isSame: (a: T, b: T) => boolean) {
	return a.length === b.length && a.every((item, i) => isSame(item, b[i]!));
}

/** Whether the fields of `a` and `b` are the same data, those of `comparers` by these. */
function isSameExcept<T extends object>(a: T, b: T, comparers: FieldComparers<T>, move: Move) {
	for (const key in a) {
		const isSame = comparers[key];
		if (isSame ? !isSame(a[key], b[key], move) : !isSameData(a[key], b[key])) {
			return false;
		}
	}
	return hasNoOther(b, a);
}

/** Whether `a` has no field that `b` does not have. */
function hasNoOther(a: object, b: object) {
	for (const key in a) {
		if (!(key in b)) {
			return false;
		}
	}
	return true;
}

/** Whether two values are the same plain data, in the same order; anything else is only the same as itself. */
function isSameData(a: unknown, b: unknown): boolean {
	if (a === b) {
		return true;
	}
	if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) {
		return false;
	}
	const prototype = Object.getPrototypeOf(a);
	if (prototype !== Object.getPrototypeOf(b)) {
		return false;
	}
	if (Array.isArray(a)) {
		return isSameItems(a, b as unknown[], isSameData);
	}
	if (prototype === Set.prototype || prototype === Map.prototype) {
		return (a as Set<unknown>).size === (b as Set<unknown>).size
			&& isSameData([...a as Set<unknown>], [...b as Set<unknown>]);
	}
	if (prototype !== Object.prototype) {
		return false;
	}
	for (const key in a) {
		if (!isSameData(a[key as never], b[key as never])) {
			return false;
		}
	}
	return hasNoOther(b, a);
}

// output -----------------------------------------------------------------------

/** The data of `code`; `undefined` if a plugin has slices in it, or pieces of other blocks, which are not rendered. */
function toRendered(
	{
		codes,
		variables,
		members,
		bindingReferences,
		syntaxReports,
		readsSelfMark,
		componentInstanceVars,
		slotVars,
		inheritedAttrTypes,
		fallthroughTargets,
		hoistVars,
		...others
	}: TemplateElementCode,
): RenderedElement | undefined {
	others satisfies Record<string, never>;
	const lists = [codes, bindingReferences, syntaxReports, ...[...members.values()].flatMap(getLists)];
	if (!lists.every(codes => !codes.length || codes.length === 1 && isRenderedHere(codes[0]!))) {
		return;
	}
	const getRendered = (codes: readonly TsCode[]) => (codes[0] as PlacedCode | undefined)?.code;
	return {
		codes: getRendered(codes),
		variables,
		members: [...members].map(([key, { expressionLocals, typed, ends, starts }]) => [ownText(key), {
			expressionLocals: expressionLocals.map(ownText),
			typed: getRendered(typed),
			ends: getRendered(ends),
			starts: getRendered(starts),
		}]),
		bindingReferences: getRendered(bindingReferences),
		syntaxReports: getRendered(syntaxReports),
		readsSelfMark,
		componentInstanceVars: [...componentInstanceVars].map(([node, vars]) => [node.loc.start.offset, vars]),
		slotVars: [...slotVars].map(([node, vars]) => [node.loc.start.offset, vars]),
		inheritedAttrTypes: [...inheritedAttrTypes].map(ownText),
		fallthroughTargets: [...fallthroughTargets].map(([type, { name, ...target }]) => [
			ownText(type),
			{ ...target, ...name !== undefined && { name: ownText(name) } },
		]),
		hoistVars: [...hoistVars].map(([variable, hoisted]) => [ownText(variable), hoisted]),
	};
}

function getLists({ typed, ends, starts }: MemberList) {
	return [typed, ends, starts];
}

function isRenderedHere(code: TsCode) {
	return !isSlice(code) && code instanceof PlacedCode && !code.shift;
}

function placeElement(
	code: RenderedElement,
	template: IRTemplate,
	shift: number,
	getElement: (offset: number) => CompilerDOM.ElementNode,
): TemplateElementCode {
	const place = (code: RenderedCode | undefined): TsCode[] => code ? [new PlacedCode(template, code, shift)] : [];
	return {
		codes: place(code.codes),
		variables: code.variables,
		members: new Map(
			code.members.map(([key, { expressionLocals, typed, ends, starts }]) => [key, {
				expressionLocals,
				typed: place(typed),
				ends: place(ends),
				starts: place(starts),
			}]),
		),
		bindingReferences: place(code.bindingReferences),
		syntaxReports: place(code.syntaxReports),
		readsSelfMark: code.readsSelfMark,
		componentInstanceVars: new Map(
			code.componentInstanceVars.map(([offset, vars]) => [getElement(offset + shift), vars]),
		),
		slotVars: new Map(code.slotVars.map(([offset, vars]) => [getElement(offset + shift), vars])),
		inheritedAttrTypes: new Set(code.inheritedAttrTypes),
		fallthroughTargets: new Map(code.fallthroughTargets),
		hoistVars: new Map(code.hoistVars),
	};
}

/** `text` as a string of its own: one that is a part of the source would keep all of it. */
export function ownText(text: string) {
	return text.length < 13 ? text : (text + '\0').slice(0, text.length);
}
