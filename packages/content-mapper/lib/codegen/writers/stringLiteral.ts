import type { PieceSource, VueCodeMarker } from '../../types.js';
import { Boundary, mapped, type MappedPiece, type TsCode } from '../tsCode.js';
import { identifierRE } from './index.js';

// the `/` of a `*/` too: a literal in a comment, which JSDoc has the types of JavaScript in, would end it
const escapeRE = /(['\\]|(?<=\*)\/)/;

/** `text` as a string literal, whatever it holds: the name of an attribute, an event or a slot can have a `'` or a `\`. */
export function toStringLiteral(text: string): string {
	return `'${escape(text)}'`;
}

/** `codes` as one string literal. The mapped ones map only as part of the enclosing boundary. */
export function* generateStringLiteral(codes: Iterable<string | MappedPiece<undefined>>): Generator<TsCode> {
	yield `'`;
	for (const code of codes) {
		if (typeof code === 'string') {
			yield escape(code);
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
	yield `'`;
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

function escape(text: string) {
	return text.split(escapeRE).map((part, i) => i % 2 ? `\\${part}` : part).join('');
}
