import type { Code, VueCodeInformation } from '../../types';
import { Boundary } from './boundary';
import { generateEscaped } from './escaped';

const escapeRE = /(['\\])/;

/** `text` as a string literal, whatever it holds: the name of an attribute, an event or a slot can have a `'` or a `\`. */
export function toStringLiteral(text: string): string {
	return `'${escape(text)}'`;
}

/** The text of `codes`, each mapped as it is, as a string literal. */
export function* generateStringLiteral(codes: Iterable<Code>): Generator<Code> {
	yield `'`;
	for (const code of codes) {
		if (typeof code === 'string') {
			yield escape(code);
		}
		else {
			const [text, source, offset, features] = code;
			yield* generateEscaped(text, source!, offset, features, escapeRE);
		}
	}
	yield `'`;
}

export function* generateStringLiteralKey(
	code: string,
	offset: number,
	features: VueCodeInformation,
): Generator<Code> {
	const boundary = yield* Boundary.start('template', offset, offset + code.length, features);
	yield* generateStringLiteral([[code, 'template', offset, boundary.features]]);
	yield boundary.end();
}

function escape(text: string) {
	return text.split(escapeRE).map((part, i) => i % 2 ? `\\${part}` : part).join('');
}
