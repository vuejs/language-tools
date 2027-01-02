import type { VueFormatRange } from '../types.js';

/**
 * The text of the file with blanks for what is outside of `ranges`, which are in order and do not overlap. White space
 * outside of them stays as it is, and is not one of the `blanks`.
 */
export function blankOutside(source: string, ranges: VueFormatRange[]) {
	const blanks: VueFormatRange[] = [];
	let content = '';
	for (const { start, end } of [...ranges, { start: source.length, end: source.length }]) {
		const outside = source.slice(content.length, start);
		const blankEnd = content.length + outside.trimEnd().length;
		const blankStart = start - outside.trimStart().length;
		if (blankStart < blankEnd) {
			blanks.push({ start: blankStart, end: blankEnd });
			content += source.slice(content.length, blankStart) + ' '.repeat(blankEnd - blankStart);
		}
		content += source.slice(content.length, end);
	}
	return { content, blanks };
}
