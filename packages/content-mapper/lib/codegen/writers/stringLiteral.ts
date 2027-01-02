import type { PieceSource, VueCodeMarker } from '../../types.js';
import { Boundary, mapped, type MappedPiece, type TsCode } from '../tsCode.js';
import { identifierRE } from './index.js';

/** `text` as a string literal, whatever it holds: the name of an attribute, an event or a slot can have a `'` or a `\`. */
export function toStringLiteral(text: string): string {
	const { quote, escapeRE } = getQuote(text);
	return quote + escape(text, escapeRE) + quote;
}

/** `codes` as one string literal. The mapped ones map only as part of the enclosing boundary. */
export function* generateStringLiteral(codes: Iterable<string | MappedPiece<undefined>>): Generator<TsCode> {
	const parts = [...codes];
	const { quote, escapeRE } = getQuote(parts.map(code => typeof code === 'string' ? code : code.text).join(''));
	yield quote;
	for (const code of parts) {
		if (typeof code === 'string') {
			yield escape(code, escapeRE);
			continue;
		}
		let offset = code.start;
		for (const [i, part] of code.text.split(escapeRE).entries()) {
			if (i % 2) {
				yield `\\`;
			}
			yield mapped(part, code.source, offset, undefined);
			offset += part.length;
		}
	}
	yield quote;
}

/** `code` at `offset` of `source` as the key of an object type or literal: as it is if an identifier, else quoted. */
export function* generatePropertyKey(
	code: string,
	source: PieceSource,
	offset: number,
	features: VueCodeMarker,
): Generator<TsCode> {
	if (identifierRE.test(code)) {
		yield mapped(code, source, offset, features);
	}
	else {
		yield* generateStringLiteralKey(code, source, offset, features);
	}
}

export function* generateStringLiteralKey(
	code: string,
	source: PieceSource,
	offset: number,
	features: VueCodeMarker,
): Generator<TsCode> {
	const boundary = yield* Boundary.start(source, offset, offset + code.length, features);
	yield* generateStringLiteral([mapped(code, source, offset, undefined)]);
	yield boundary.end();
}

/** The quotes for `text`: TypeScript finds the references of a name only where the text has it as it is, without escapes. */
function getQuote(text: string) {
	// the `/` of a `*/` too: a literal in a comment, which JSDoc has the types of JavaScript in, would end it
	return text.includes(`'`) && !text.includes(`"`)
		? { quote: `"`, escapeRE: /(\\|(?<=\*)\/)/ }
		: { quote: `'`, escapeRE: /(['\\]|(?<=\*)\/)/ };
}

function escape(text: string, escapeRE: RegExp) {
	return text.split(escapeRE).map((part, i) => i % 2 ? `\\${part}` : part).join('');
}
