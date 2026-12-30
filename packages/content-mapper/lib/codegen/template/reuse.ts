import * as CompilerDOM from '@vue/compiler-dom';
import { ownText } from '../../names.js';
import type { RenderedCode } from '../../result/renderedCode.js';
import { forEachElementNode } from '../../template/forEachTemplateNode.js';
import type { TemplateNode } from '../../template/templateScope.js';
import type { IRTemplate } from '../../types.js';
import { isSlice } from '../plugin.js';
import { PlacedCode, type TsCode, type TsPiece } from '../tsCode.js';
import type { MemberList, TemplateElementCode, TemplateElementInput } from './context.js';
import type { TemplateCodegenOptions } from './index.js';
import { type AskedValues, getChangedNames, hasNoOther, isSameData } from './tracked.js';

/** The options that are one for all nodes: the code of an element asks their lists for some names each (`trackOptions`). */
type SharedOptions = Omit<TemplateCodegenOptions, 'template' | 'facts'>;

/** The code of an element with the input that it was made from, both plain data that holds nothing of the source. */
interface ElementRecord {
	/** What the code asks the code around it for. */
	answers: Partial<TemplateElementInput>;
	/** The offset of the node when the code was made, from which all offsets of the code are. */
	start: number;
	code: RenderedElement;
	/** The names that the code asks the options for, without the elements in it. */
	askedNames: readonly string[];
}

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
	options: SharedOptions;
	template: IRTemplate;
	ast: CompilerDOM.RootNode;
	facts: TemplateCodegenOptions['facts'];
	getRecord(node: TemplateNode): ElementRecord | undefined;
}

/** The code of the elements of a version of the template: of those of the last version whose input is the same. */
export interface ElementCodes {
	get(node: TemplateNode, input: AskedValues<TemplateElementInput>): TemplateElementCode | undefined;
	/**
	 * `answers`: what the code of `node` asks the code around it for, with the elements in it. `askedNames`: what it asks
	 * the options for, without these.
	 */
	set(
		node: TemplateNode,
		answers: Partial<TemplateElementInput>,
		code: TemplateElementCode,
		askedNames: readonly string[],
	): void;
	/** All elements of the version have their code. */
	end(): void;
}

/**
 * Keeps the code of the elements of the template of a file for its next version. The code of an element is a function of
 * its input: the nodes of the element, what the scope analysis and the codegen plugins have for them, what the code
 * around it decides (`TemplateElementInput`), and what it asks the options for, which is noted as it asks (`AskedNames`).
 * The next version takes the code only where all of the input is the same, but for how far the element is from the start
 * of the template: its code has offsets from where it was made.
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
		const { template, facts, ...shared } = options;
		const { ast, html, blanks } = template;
		if (!ast) {
			// one that does not compile, as it is being typed: the next one goes on from the last one that did
			return;
		}
		if (html || blanks?.length) {
			last = undefined;
			return;
		}
		/** The elements whose code is new: a file that is only opened needs no record of them. */
		const generated = new Map<
			TemplateNode,
			{ answers: Partial<TemplateElementInput>; code: TemplateElementCode; askedNames: readonly string[] }
		>();
		const version: Version = {
			options: shared,
			template,
			ast,
			facts,
			getRecord(node) {
				const element = generated.get(node);
				if (element) {
					generated.delete(node);
					const code = toRendered(element.code);
					if (code) {
						records.set(node, {
							answers: element.answers,
							start: node.loc.start.offset,
							code,
							askedNames: element.askedNames.map(ownText),
						});
					}
				}
				return records.get(node);
			},
		};
		const changedNames = last && getChangedNames(last.options, version.options);
		const records = last && changedNames
			? matchRecords(last, version, changedNames)
			: new Map<TemplateNode, ElementRecord>();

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
				if (record && input.hasSame(record.answers)) {
					return placeElement(record.code, template, node.loc.start.offset - record.start, getElement);
				}
			},
			set(node, answers, code, askedNames) {
				records.delete(node);
				generated.set(node, { answers, code, askedNames });
			},
			end() {
				last = version;
			},
		};
	}
}

// input ------------------------------------------------------------------------

/**
 * The records of the nodes of `version` that are the same as one of the last version, with all that is in them. A node is
 * compared to one with the same text, wherever that is in the tree: an edit that opens or closes an element moves the
 * ones after it to another parent, and puts others before them. Each node is compared once, with the largest one around
 * it that has the text of one of the last version. An element that asks for one of `changedNames` has no record, and
 * neither do the ones around it.
 */
function matchRecords(last: Version, version: Version, changedNames: ReadonlySet<string>) {
	const kept = new Map<TemplateNode, ElementRecord>();
	const lastNodes = getNodesByText(last.ast);
	const lastFacts = getFacts(last);
	const facts = getFacts(version);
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
			if (record?.askedNames.some(name => changedNames.has(name))) {
				isSame = false;
			}
			else if (record) {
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
		return isSameData(lastFacts.get(a), facts.get(b), (a, b) => {
			if (isNode(a) && isNode(b)) {
				// one that is in the node, and is compared there
				return a.loc.start.offset + shift === b.loc.start.offset;
			}
			if (isPiece(a) && isPiece(b)) {
				// one of another block is not rendered
				return a.source === last.template && b.source === version.template
					&& a.start + shift === b.start
					&& a.end + shift === b.end
					&& a.text === b.text
					&& isSameData(a.data, b.data);
			}
		});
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

/** What `facts` have for each node, by the names of the facts. */
function getFacts({ facts }: Version) {
	const byNode = new Map<CompilerDOM.Node, Record<string, unknown>>();
	for (
		const [key, nodes] of Object.entries(facts) as [string, ReadonlyMap<unknown, unknown> | ReadonlySet<unknown>][]
	) {
		for (const [node, fact] of nodes.entries()) {
			if (typeof node !== 'object' || !node || !isNode(node)) {
				// a block, whose scope is around all nodes, or no root
				continue;
			}
			let nodeFacts = byNode.get(node);
			if (!nodeFacts) {
				byNode.set(node, nodeFacts = {});
			}
			// a set has the node itself
			nodeFacts[key] = fact;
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

function isPiece(value: object): value is Exclude<TsPiece, string> {
	return 'source' in value && 'data' in value && !isSlice(value as TsCode);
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
