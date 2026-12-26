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
	facts: NodeFacts;
	records: Map<TemplateNode, ElementRecord>;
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
		const version: Version = {
			environment: { ...rest, dollarVars, slots: environmentSlots },
			template,
			ast,
			facts: { ...scopeFacts, elementEnd, instances },
			records: new Map(),
		};
		const kept = last && isSameEnvironment(last.environment, version.environment)
			? matchRecords(last, version)
			: new Map<TemplateNode, ElementRecord>();
		version.records = kept;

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
				const record = kept.get(node);
				const start = node.loc.start.offset;
				if (record && isSameData(record.input, getComparedInput(input, start, getScopeNames))) {
					return placeElement(record.code, template, start - record.start, getElement);
				}
			},
			set(node, input, code) {
				const start = node.loc.start.offset;
				const rendered = toRendered(code);
				if (rendered) {
					version.records.set(node, { input: getComparedInput(input, start, getScopeNames), start, code: rendered });
				}
				else {
					version.records.delete(node);
				}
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
			const record = last.records.get(a as TemplateNode);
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
		for (const key in b) {
			if (!(key in a)) {
				isSame = false;
			}
		}
		return isSame;
	}

	function isSameValue(a: unknown, b: unknown, shift: number): boolean {
		if (a === b) {
			return true;
		}
		if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) {
			return false;
		}
		if (Array.isArray(a) || Array.isArray(b)) {
			return Array.isArray(a) && Array.isArray(b) && isSameList(a, b, shift);
		}
		if (isLocation(a) || isLocation(b)) {
			return isLocation(a) && isLocation(b)
				&& a.start.offset + shift === b.start.offset
				&& a.end.offset + shift === b.end.offset
				&& a.source === b.source;
		}
		if (isNode(a) || isNode(b)) {
			return isNode(a) && isNode(b) && isSameNode(a, b, shift);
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
		for (const key in factComparers) {
			const facts = key as keyof NodeFacts;
			const lastFact = getFact(last.facts[facts], a);
			const fact = getFact(version.facts[facts], b);
			if (
				lastFact !== fact
				&& (lastFact === undefined || fact === undefined
					|| !(factComparers[facts] as FactComparer<unknown>)(lastFact, fact, { shift, last, version }))
			) {
				return false;
			}
		}
		return true;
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

function getFact(facts: ReadonlyMap<never, unknown> | ReadonlySet<unknown>, node: CompilerDOM.Node) {
	return 'get' in facts ? facts.get(node as never) : facts.has(node);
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
	last: Version;
	version: Version;
}

type FactComparer<T> = (a: T, b: T, move: Move) => boolean;

type Fact<T> = T extends ReadonlyMap<infer _K, infer V> ? V : boolean;

const factComparers: { [K in keyof NodeFacts]: FactComparer<Fact<NodeFacts[K]>> } = {
	// the expressions and the members are those of the nodes in the block scope
	blockScopes: (a, b) => isSameData([...a.declared], [...b.declared]) && isSameData(a.locals, b.locals),
	nodeScopes: (a, b, move) =>
		isSameItems(
			a.expressions,
			b.expressions,
			([aStart, a], [bStart, b]) =>
				aStart + move.shift === bStart && isSameExcept<TemplateExpression>(a, b, {
					offsets: (a, b) => isSameOffsets(a, b, move.shift),
				}),
		)
		&& isSameItems(a.members, b.members, (a, b) =>
			isSameExcept<TemplateScopeMember>(a, b, {
				block: (a, b) => a === move.last.template && b === move.version.template,
				offset: (a, b) => a + move.shift === b,
				places: (a, b) => isSameItems(a, b, (a, b) => a[0] + move.shift === b[0] && a[1] + move.shift === b[1]),
			})),
	elementMembers: (a, b) => a[1] - a[0] === b[1] - b[0],
	handlerForms: (a, b) => a === b,
	vForAliases: (a, b, { shift }) =>
		isSameExcept<VForAliases>(a, b, {
			start: (a, b) => a + shift === b,
			offsets: (a, b) => isSameOffsets(a, b, shift),
		}),
	slotParameters: isSameData,
	// the syntax tree is that of its text
	classBindings: (a, b, { shift }) =>
		isSameExcept<ClassBinding>(a, b, {
			ast: (a, b) => a.text === b.text,
			offsets: (a, b) => isSameOffsets(a, b, shift),
		}),
	singleRootNodes: (a, b) => a === b,
	elementEnd: (a, b, move) =>
		isSameItems(a, b, (a, b) =>
			a === b && typeof a === 'string'
			|| isPiece(a) && isPiece(b) && isSameExcept<Exclude<TsPiece, string>>(a, b, {
					// one of another block is not rendered
					source: (a, b) => a === move.last.template && b === move.version.template,
					start: (a, b) => a + move.shift === b,
					end: (a, b) => a + move.shift === b,
				})),
	instances: isSameData,
};

function isPiece(code: TsCode): code is Exclude<TsPiece, string> {
	return typeof code === 'object' && !isSlice(code) && !(code instanceof PlacedCode);
}

function isSameOffsets(a: DecodedOffsets | undefined, b: DecodedOffsets | undefined, shift: number) {
	return a && b ? a.isSameAt(b, shift) : a === b;
}

function isSameItems<T>(a: readonly T[], b: readonly T[], isSame: (a: T, b: T) => boolean) {
	return a.length === b.length && a.every((item, i) => isSame(item, b[i]!));
}

/** Whether the fields of `a` and `b` are the same data, those of `comparers` by these. */
function isSameExcept<T extends object>(
	a: T,
	b: T,
	comparers: { [K in keyof T]?: (a: T[K], b: T[K]) => boolean },
) {
	for (const key in a) {
		const comparer = comparers[key];
		if (comparer ? !comparer(a[key], b[key]) : !isSameData(a[key], b[key])) {
			return false;
		}
	}
	for (const key in b) {
		if (!(key in a)) {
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
	return prototype === Object.prototype && isSameExcept(a, b, {});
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
