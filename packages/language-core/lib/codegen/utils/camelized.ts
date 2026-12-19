import { capitalize } from '@vue/shared';
import type { Code, VueCodeInformation } from '../../types';

/**
 * The parts of `code` that its camelized form is made of, each at its offset in `code`: a part after a `-` is
 * capitalized, and an empty part (`--`, a trailing `-`) is dropped.
 */
function camelizedParts(code: string) {
	const parts: { text: string; offset: number }[] = [];
	let offset = 0;
	for (const [i, part] of code.split('-').entries()) {
		if (part !== '') {
			parts.push({ text: i === 0 ? part : capitalize(part), offset });
		}
		offset += part.length + 1;
	}
	return parts;
}

/** `code` as `generateCamelized` writes it, for a reader of the source that names what the generated code names. */
export function camelizeCode(code: string) {
	return camelizedParts(code).map(part => part.text).join('');
}

export function* generateCamelized(
	code: string,
	source: string,
	offset: number,
	features: VueCodeInformation,
): Generator<Code> {
	if (!features.__combineToken) {
		features = { ...features, __combineToken: Symbol() };
	}
	for (const part of camelizedParts(code)) {
		yield [part.text, source, offset + part.offset, features];
	}
}
