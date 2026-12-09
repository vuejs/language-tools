import type * as CompilerDOM from '@vue/compiler-dom';
import { hyphenate } from '@vue/shared';
import type * as ts from 'typescript';
import type { IRTemplate, TextRange } from '../types';

export { hyphenate as hyphenateTag } from '@vue/shared';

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
	if (!node.isSelfClosing && template.lang === 'html') {
		// an element without an end tag, such as the void `<input :value="input">`, must not match its attributes
		const endTagStart = node.loc.source.lastIndexOf(`</${node.tag}`);
		if (endTagStart >= 0 && /^\s*>$/.test(node.loc.source.slice(endTagStart + 2 + node.tag.length))) {
			const endTagOffset = node.loc.start.offset + endTagStart + 2;
			if (endTagOffset > startTagOffset) {
				return [startTagOffset, endTagOffset];
			}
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
