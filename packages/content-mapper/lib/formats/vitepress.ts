import type { VueFormat, VueFormatRange } from '../types.js';
import { parse } from './parseSfc.js';

const frontmatterRE = /^---[\s\S]*?\n---(?:\r?\n|$)/g;
const codeblockRE = /(`{3}|\${2})[\s\S]+?\1/g;
const codeSnippetImportRE = /^\s*<<<\s*.+/gm;
const sfcBlockRE = /<(script|style)\b[^>]*>([\s\S]*?)<\/\1>/g;
const htmlTagRE = /(?<=<\/?)([a-z][a-z0-9-]*)\b[^>]*(?=>)/gi;
const interpolationRE = /(?<=\{\{)[\s\S]*?(?=\}\})/g;
const inlineCodeRE = /(`{1,2})[^`\n]+\1/g;
const angleBracketRE = /<[^\s:]*:\S*>/g;

/**
 * Treats a file as VitePress markdown: frontmatter, fenced code blocks and code snippet imports
 * are blanked, `<script>` / `<style>` blocks are lifted out of the template, and the remaining
 * markdown becomes the template, over the whole file.
 */
export const vitePressParser: VueFormat = {
	parse(_fileName, source) {
		let content = source;
		const blanks: VueFormatRange[] = [];
		const blank = (start: number, end: number) => {
			content = content.slice(0, start) + ' '.repeat(end - start) + content.slice(end);
			blanks.push({ start, end });
		};

		for (const pattern of [frontmatterRE, codeblockRE, codeSnippetImportRE]) {
			for (const { 0: text, index } of content.matchAll(pattern)) {
				blank(index, index + text.length);
			}
		}

		const ambiguousRanges: [number, number][] = [];
		for (const pattern of [inlineCodeRE, angleBracketRE]) {
			for (const { 0: text, index } of content.matchAll(pattern)) {
				ambiguousRanges.push([index, index + text.length]);
			}
		}

		const semanticRanges: [number, number][] = [];
		for (const pattern of [htmlTagRE, interpolationRE]) {
			for (const { 0: text, index } of content.matchAll(pattern)) {
				semanticRanges.push([index, index + text.length]);
			}
		}

		// The `<script>` / `<style>` blocks as written at their offsets, with the rest of the file blanked, read as an SFC
		let blocksText = ' '.repeat(content.length);

		for (const { 0: text, index } of content.matchAll(sfcBlockRE)) {
			if (ambiguousRanges.some(([start, end]) => index >= start && index < end)) {
				continue;
			}
			blocksText = blocksText.slice(0, index) + source.slice(index, index + text.length)
				+ blocksText.slice(index + text.length);
			blank(index, index + text.length);
		}

		for (const [start, end] of ambiguousRanges) {
			if (semanticRanges.some(range => start >= range[0] && end <= range[1])) {
				continue;
			}
			blank(start, end);
		}

		const sfc = parse(blocksText);
		sfc.template = { content, blanks: mergeRanges(blanks), offset: 0, lang: 'html' };
		return sfc;
	},
};

function mergeRanges(ranges: VueFormatRange[]) {
	const merged: VueFormatRange[] = [];
	for (const { start, end } of ranges.sort((a, b) => a.start - b.start)) {
		const last = merged.at(-1);
		if (last && start <= last.end) {
			last.end = Math.max(last.end, end);
		}
		else {
			merged.push({ start, end });
		}
	}
	return merged;
}
