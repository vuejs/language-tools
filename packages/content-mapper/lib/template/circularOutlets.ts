import * as CompilerDOM from '@vue/compiler-dom';
import { forEachElementNode } from './forEachTemplateNode.js';
import { parseVForNode } from './templateExpressions.js';
import type { TemplateScope } from './templateScope.js';

/**
 * The slot outlets of a template that renders the component itself which pass on what the slots of the component are
 * given, so that their props are of a type that leads back to itself:
 *
 *     <slot :item="item" />
 *     <Tree v-for="child in item.children" :item="child" v-slot="props"><slot v-bind="props" /></Tree>
 *
 * The slot is given `item` by the first outlet, and by the second what it is given. TypeScript infers no such type
 * (TS7022). An outlet is one of them when its props read a parameter of a slot of the component, itself or by a
 * variable of the template that has its type from there, and that slot leads back to the outlet by its name. A parameter
 * that is written with its type has it from there. `isSelf` tells the tags of the component.
 */
export function getCircularOutlets(
	root: CompilerDOM.RootNode,
	scope: TemplateScope,
	isSelf: (tag: string) => boolean,
): Set<CompilerDOM.ElementNode> {
	const { slots, dynamicSlots, slotParameters } = scope;
	/** A name of a slot; `undefined` is any, of a dynamic name. */
	type SlotName = string | undefined;
	/** The slots of the component that the variables of a `v-for` or a slot have their types from, by its declaration. */
	const sources = new Map<number, Set<SlotName>>();
	const names = new Map<CompilerDOM.ElementNode, SlotName>([
		...slots.map(({ node, name }) => [node, name] as const),
		...dynamicSlots.map(node => [node, undefined] as const),
	]);
	const outlets: { node: CompilerDOM.ElementNode; name: SlotName; sources: Set<SlotName> }[] = [];
	if (names.size && [...forEachElementNode(root)].some(node => isSelf(node.tag))) {
		visit(root, undefined);
	}
	return new Set(
		outlets
			.filter(({ name, sources }) => [...sources].some(source => leadsTo(source, name, new Set())))
			.map(({ node }) => node),
	);

	function visit(
		node: CompilerDOM.RootNode | CompilerDOM.TemplateChildNode,
		component: CompilerDOM.ElementNode | undefined,
	) {
		if (node.type === CompilerDOM.NodeTypes.IF) {
			for (const branch of node.branches) {
				visit(branch, component);
			}
			return;
		}
		if (node.type === CompilerDOM.NodeTypes.FOR) {
			const { leftExpressionRange } = parseVForNode(node);
			if (leftExpressionRange) {
				sources.set(leftExpressionRange.start, getSources([node.parseResult.source.loc]));
			}
		}
		else if (node.type === CompilerDOM.NodeTypes.ELEMENT) {
			if (node.tagType === CompilerDOM.ElementTypes.COMPONENT) {
				component = node;
			}
			const slotDir = node.props.find(CompilerDOM.isVSlot);
			if (component && slotDir?.exp) {
				sources.set(slotDir.exp.loc.start.offset, getParameterSources(component, slotDir));
			}
			if (names.has(node)) {
				outlets.push({ node, name: names.get(node), sources: getSources(node.props.map(({ loc }) => loc)) });
			}
		}
		if ('children' in node) {
			for (const child of node.children) {
				if (typeof child === 'object' && child.type !== CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
					visit(child, component);
				}
			}
		}
	}

	function getParameterSources(component: CompilerDOM.ElementNode, slotDir: CompilerDOM.DirectiveNode): Set<SlotName> {
		if (slotParameters.get(slotDir)?.types.every(type => type)) {
			return new Set();
		}
		if (!isSelf(component.tag)) {
			// a generic component infers them from its props
			return getSources(component.props.filter(prop => prop !== slotDir).map(({ loc }) => loc));
		}
		const { arg } = slotDir;
		return new Set([
			arg?.type !== CompilerDOM.NodeTypes.SIMPLE_EXPRESSION ? 'default' : arg.isStatic ? arg.content : undefined,
		]);
	}

	function getSources(ranges: CompilerDOM.SourceLocation[]) {
		const all = new Set<SlotName>();
		for (const { offset, declaration } of scope.variableAccesses) {
			if (
				declaration !== undefined
				&& ranges.some(({ start, end }) => offset >= start.offset && offset < end.offset)
			) {
				sources.get(declaration)?.forEach(source => all.add(source));
			}
		}
		return all;
	}

	/** Whether what the slot `from` is given is among what the slot `to` is given. */
	function leadsTo(from: SlotName, to: SlotName, seen: Set<CompilerDOM.ElementNode>): boolean {
		return isSame(from, to) || outlets.some(outlet => {
			if (seen.has(outlet.node) || !isSame(outlet.name, from)) {
				return false;
			}
			seen.add(outlet.node);
			return [...outlet.sources].some(source => leadsTo(source, to, seen));
		});
	}

	function isSame(a: SlotName, b: SlotName) {
		return a === undefined || b === undefined || a === b;
	}
}
