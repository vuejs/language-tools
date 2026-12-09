import {
	advancePositionWithClone,
	type CompilerOptions,
	type ElementNode,
	getBaseTransformPreset,
	NodeTypes,
	parse,
	type RootNode,
	transform,
} from '@vue/compiler-dom';
import { transformElement } from './transforms/transformElement';
import { transformText } from './transforms/transformText';
import { transformFor } from './transforms/vFor';
import { transformIf } from './transforms/vIf';

export function compileTemplate(source: string, options: CompilerOptions) {
	const [nodeTransforms, directiveTransforms] = getBaseTransformPreset();
	const resolvedOptions: CompilerOptions = {
		...options,
		comments: true,
		nodeTransforms: [
			nodeTransforms[0]!, // transformVBindShorthand
			transformIf,
			transformFor,
			transformElement,
			transformText,
			...options.nodeTransforms || [],
		],
		directiveTransforms: {
			...directiveTransforms,
			...options.directiveTransforms,
		},
	};

	const ast = parse(source, resolvedOptions);
	setInnerLocs(ast, source);
	transform(ast, resolvedOptions);
	return ast;
}

/**
 * Gives every element the location of its content, from the end of its start tag to the end of its last child, as the
 * parser does for the root blocks of an SFC only. It is taken before the transforms, which remove `v-if` and `v-for`
 * from the props and replace children by nodes whose locations no longer show where the content ends.
 */
export function setInnerLocs(parent: RootNode | ElementNode, source: string) {
	for (const node of parent.children) {
		if (node.type !== NodeTypes.ELEMENT) {
			continue;
		}
		const { loc, props, children } = node;
		const startTagEnd = source.indexOf(
			'>',
			Math.max(loc.start.offset + 1 + node.tag.length, ...props.map(prop => prop.loc.end.offset)),
		) + 1;
		const start = advancePositionWithClone(loc.start, source.slice(loc.start.offset, startTagEnd));
		const end = children.length ? { ...children[children.length - 1]!.loc.end } : { ...start };
		node.innerLoc = { start, end, source: source.slice(start.offset, end.offset) };
		setInnerLocs(node, source);
	}
}
