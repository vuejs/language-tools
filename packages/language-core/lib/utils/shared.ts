import type * as CompilerDOM from '@vue/compiler-dom';
import { hyphenate, isHTMLTag, isMathMLTag, isSVGTag } from '@vue/shared';
import type * as ts from 'typescript';
import type { IR, IRTemplate, TextRange } from '../types';

export { hyphenate as hyphenateTag } from '@vue/shared';

/**
 * Whether `offset` of the file is in the template. The template of a page (VitePress, petite-vue) is the whole page
 * with its blocks blanked out, so an offset in one of them, or in a repeated block the page drops, is not in it.
 */
export function isInTemplate(ir: IR, offset: number) {
	const { template } = ir;
	return !!template
		&& offset >= template.startTagEnd
		&& offset <= template.endTagStart
		&& (offset === template.endTagStart || template.content[offset - template.startTagEnd] === ir.content[offset])
		&& ![ir.script, ir.scriptSetup, ...ir.styles, ...ir.customBlocks].some(block =>
			block && offset >= block.start && offset < block.end
		);
}

/** Whether `tag` is that of an element of HTML, SVG or MathML, as the compiler has it for the DOM. */
export function isNativeTag(tag: string) {
	return isHTMLTag(tag) || isSVGTag(tag) || isMathMLTag(tag);
}

export function hyphenateAttr(str: string) {
	let hyphencase = hyphenate(str);
	// fix https://github.com/vuejs/core/issues/8811
	if (str.length && str[0] !== str[0]!.toLowerCase()) {
		hyphencase = '-' + hyphencase;
	}
	return hyphencase;
}

export function normalizeAttributeValue(node: CompilerDOM.TextNode) {
	const { source, start } = node.loc;
	if (
		(source.startsWith('"') && source.endsWith('"'))
		|| (source.startsWith("'") && source.endsWith("'"))
	) {
		return [source.slice(1, -1), start.offset + 1] as const;
	}
	return [source, start.offset] as const;
}

// as the parser reads an end tag: its name may follow whitespace and runs to a whitespace or `>`, so `</div/>` names
// `div/`
const endTagRE = /^(\s*<\/\s*)([^\s>]+)[^>]*>$/;

/**
 * The offsets in the content of `template` of the tag of `node` where the source writes it: of its start tag, and of
 * its end tag if it has one. None when the source does not write the tag, as the `div` that Pug adds to `.foo`.
 */
export function getElementTagOffsets(
	node: CompilerDOM.ElementNode,
	template: IRTemplate,
): [] | [number] | [number, number] {
	const startTagOffset = template.content.indexOf(node.tag, node.loc.start.offset);
	if (startTagOffset < 0) {
		return [];
	}
	// a template compiled by a plugin of its own may not state where the content ends: no end tag is found then
	if (template.lang === 'html' && node.innerLoc) {
		// the parser ends an element after its content, at the end of its end tag if it has one: what lies between can
		// only be that end tag, whose name is matched as the parser matches it
		const contentEnd = node.innerLoc.end.offset;
		const match = endTagRE.exec(template.content.slice(contentEnd, node.loc.end.offset));
		if (match && match[2]!.toLowerCase() === node.tag.toLowerCase()) {
			return [startTagOffset, contentEnd + match[1]!.length];
		}
	}
	return [startTagOffset];
}

/**
 * The offsets of the tag of `node`, an element whose tag the source always writes: a component, a `<template>` or a
 * `<slot>`. Throws when the source does not write it.
 */
export function getWrittenTagOffsets(
	node: CompilerDOM.ElementNode,
	template: IRTemplate,
): [number] | [number, number] {
	const offsets = getElementTagOffsets(node, template);
	if (!offsets.length) {
		throw new Error(`The template does not write the tag '${node.tag}' of the element at ${node.loc.start.offset}.`);
	}
	return offsets;
}

export function getStartEnd<T extends ts.Node>(
	ts: typeof import('typescript'),
	node: T,
	ast: ts.SourceFile,
): TextRange<T> {
	return {
		node,
		start: (ts as any).getTokenPosOfNode(node, ast) as number,
		end: node.end,
	};
}

export function getNodeText(
	ts: typeof import('typescript'),
	node: ts.Node,
	ast: ts.SourceFile,
) {
	const { start, end } = getStartEnd(ts, node, ast);
	return ast.text.slice(start, end);
}
