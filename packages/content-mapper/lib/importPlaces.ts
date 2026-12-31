import { SpanMapKind, type SpanMapping } from './protocol.js';

const placesRE = / ;\(\{((?:[a-z_$]:0,)+)\}\);\n?$/;

/** Where a tag is being written whose name has no letter yet. That a comparison is one as well does no harm. */
const unnamedTagRE = /<(?=[\s<>]|\/>|$)/;

/**
 * Adds a place for each letter that a tag or a name without a setup binding begins with in the template, whose source text is
 * `template`. There the language server asks TypeScript for the names to import: it lists none for a member, and `text` reads
 * those names as members of `scopes`. A tag that has no name yet can get any, and has a place for each letter. The key of an
 * object literal without a type has no error and no hint and refers to nothing, and TypeScript lists there what it lists at an
 * expression.
 *
 * The places stand for the end of the code in the file, as TypeScript imports no name that stands for nothing there. A place
 * takes a kilobyte of memory in TypeScript, so there is none for the other letters. They are in the last line, as TypeScript
 * reports a brace that is missing at the end of the code: what `tsc` prints has the same line with and without them.
 */
export function addImportPlaces(
	text: string,
	mappings: readonly SpanMapping[],
	scopes: readonly string[],
	template: string | undefined,
) {
	const memberRE = new RegExp(String.raw`\b(?:${scopes.join('|')})\.([a-z_$])`, 'gi');
	const letters = [
		...new Set([
			...Array.from(text.matchAll(memberRE), match => match[1]!.toLowerCase()),
			...template !== undefined && unnamedTagRE.test(template) ? 'abcdefghijklmnopqrstuvwxyz' : '',
		]),
	];
	if (!letters.length) {
		return { text, mappings: [...mappings] };
	}
	const [virtualStart, virtualLength, originalStart, originalLength] = mappings.at(-1) ?? [0, 0, 0, 0];
	const originalEnd = originalStart + originalLength;
	const end = Math.max(text.length - Number(text.endsWith('\n')), virtualStart + virtualLength);
	const start = end + ' ;({'.length;
	return {
		text: `${text.slice(0, end)} ;({${letters.map(letter => `${letter}:0,`).join('')}});${text.slice(end)}`,
		mappings: [
			...mappings,
			...letters.flatMap((_, i) =>
				[0, 1].map((end): SpanMapping => [start + 4 * i + end, 0, originalEnd, 0, SpanMapKind.Verbatim, 0])
			),
		],
	};
}

/** The place in `virtualText`, the text that TypeScript has of a Vue file, where it lists the names to import that begin with `letter`. */
export function getImportPlace(virtualText: string, letter: string) {
	const places = placesRE.exec(virtualText);
	const index = places?.[1]!.indexOf(`${letter.toLowerCase()}:`) ?? -1;
	return index < 0 ? undefined : places!.index + ' ;({'.length + index + 1;
}
