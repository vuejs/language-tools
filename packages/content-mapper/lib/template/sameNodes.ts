import * as CompilerDOM from '@vue/compiler-dom';
import { getRange } from './elementText.js';
import type { TemplateNode } from './templateScope.js';
import { isSameData } from './tracked.js';

/** A node that is the same as one of the last version of the template, but for its place. */
export interface SameNode {
	node: CompilerDOM.Node;
	last: CompilerDOM.Node;
	/** How many of the list are in the node: those right before it, and itself. */
	size: number;
}

/**
 * Finds the nodes that a version of a template has of the last one. What is made of the nodes, one after another, asks for
 * the same two versions; the last one asks to forget them, so that the nodes of the last version are not kept.
 */
export function createNodeMatcher() {
	let kept: { last: CompilerDOM.RootNode; ast: CompilerDOM.RootNode; nodes: SameNode[] } | undefined;
	return {
		match(last: CompilerDOM.RootNode, ast: CompilerDOM.RootNode): readonly SameNode[] {
			if (kept?.last !== last || kept.ast !== ast) {
				kept = { last, ast, nodes: matchNodes(last, ast) };
			}
			return kept.nodes;
		},
		forget() {
			kept = undefined;
		},
	};
}

export type NodeMatcher = ReturnType<typeof createNodeMatcher>;

/**
 * The nodes of `ast` that are the same as one of `last`, with all that is in them, each after the ones in it. A node is
 * compared to one with the same text, wherever that is in the tree: an edit that opens or closes an element moves the
 * ones after it to another parent, and puts others before them. Each node is compared once, with the largest one around
 * it that has the text of one of the last version.
 *
 * All fields are compared as they are, those that this does not know included, so that an offset that is not listed as one
 * here makes a node that moves another one, never a node the same that is not. The lines and columns are not compared:
 * nothing that is made of the nodes for the next version has them.
 */
function matchNodes(last: CompilerDOM.RootNode, ast: CompilerDOM.RootNode): SameNode[] {
	const same: SameNode[] = [];
	const lastNodes = getNodesByText(last);
	/** How far what is after the edit moved. */
	const growth = ast.source.length - last.source.length;
	match(ast);
	return same;

	function match(node: TemplateNode) {
		const text = getText(node, ast);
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
		const before = same.length;
		if (!isSameFields(a, b, ownShift)) {
			return false;
		}
		same.push({ node: b, last: a, size: same.length - before + 1 });
		return ownShift === shift;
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
}

/** The nodes of `ast` that can be elements of their own, by their type, their text and their offset. */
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

/** The text of all of `node`: the one that it has, whose hash is known since the last version, where that is all. */
function getText(node: TemplateNode, ast: CompilerDOM.RootNode) {
	const { start, end } = getRange(node);
	const { loc } = node;
	return start === loc.start.offset && end === loc.end.offset ? loc.source : ast.source.slice(start, end);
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

/** Whether `a` has no field that `b` does not have. */
function hasNoOther(a: object, b: object) {
	for (const key in a) {
		if (!(key in b)) {
			return false;
		}
	}
	return true;
}

function isLocation(value: object): value is CompilerDOM.SourceLocation {
	return 'start' in value && 'end' in value && 'source' in value;
}

export function isNode(value: object): value is CompilerDOM.Node {
	return 'type' in value && 'loc' in value;
}
