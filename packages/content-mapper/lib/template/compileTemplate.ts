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
import { transformElement } from './transforms/transformElement.js';
import { transformText } from './transforms/transformText.js';
import { transformFor } from './transforms/vFor.js';
import { transformIf } from './transforms/vIf.js';

export function compileTemplate(source: string, options: CompilerOptions) {
	const resolvedOptions = resolveOptions(options);
	const ast = parseTemplate(source, resolvedOptions);
	transform(ast, resolvedOptions);
	return ast;
}

/** The options of the parse and the transforms of a template, with the transforms of this compiler. */
export function resolveOptions(options: CompilerOptions): CompilerOptions {
	const [nodeTransforms, directiveTransforms] = getBaseTransformPreset();
	return {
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
}

/** The AST of a template before the transforms, which `transform` with the same options completes. */
export function parseTemplate(source: string, resolvedOptions: CompilerOptions) {
	const ast = parse(source, resolvedOptions);
	setInnerLocs(ast, source);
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
