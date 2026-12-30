import type * as CompilerDOM from '@vue/compiler-dom';
import type { TemplateText } from '../types.js';

// as the parser reads an end tag: its name may follow whitespace and runs to a whitespace or `>`, so `</div/>` names
// `div/`
const endTagRE = /^(\s*<\/\s*)([^\s>]+)[^>]*>$/;

/**
 * The offsets in the content of `template` of the tag of `node` where the source writes it: of its start tag, and of
 * its end tag if it has one. None when the source does not write the tag, as the `div` that Pug adds to `.foo`.
 */
export function getElementTagOffsets(
	node: CompilerDOM.ElementNode,
	template: TemplateText,
): [] | [number] | [number, number] {
	const { start, end } = node.loc;
	const tagIndex = template.content.slice(start.offset, end.offset).indexOf(node.tag);
	if (tagIndex < 0) {
		return [];
	}
	const startTagOffset = start.offset + tagIndex;
	// a template compiled by a plugin of its own may not state where the content ends: no end tag is found then
	if (template.lang === 'html' && node.innerLoc) {
		// the parser ends an element after its content, at the end of its end tag if it has one: what lies between can
		// only be that end tag, whose name is matched as the parser matches it
		const contentEnd = node.innerLoc.end.offset;
		const match = endTagRE.exec(template.content.slice(contentEnd, end.offset));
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
	template: TemplateText,
): [number] | [number, number] {
	const offsets = getElementTagOffsets(node, template);
	if (!offsets.length) {
		throw new Error(`The template does not write the tag '${node.tag}' of the element at ${node.loc.start.offset}.`);
	}
	return offsets;
}
