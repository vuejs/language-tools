import type * as CompilerDOM from '@vue/compiler-dom';
import type { IRTemplate } from '../types';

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
		const endTagOffset = node.loc.start.offset + node.loc.source.lastIndexOf(node.tag);
		if (endTagOffset > startTagOffset) {
			return [startTagOffset, endTagOffset];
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
