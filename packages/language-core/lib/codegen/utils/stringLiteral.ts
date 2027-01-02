import { toString } from 'muggle-string';
import type { Code, VueCodeInformation } from '../../types';
import { Boundary } from './boundary';
import { generateEscaped } from './escaped';

/** `text` as a string literal, whatever it holds: the name of an attribute, an event or a slot can have a `'` or a `\`. */
export function toStringLiteral(text: string): string {
	const { quote, escapeRE } = getQuote(text);
	return quote + escape(text, escapeRE) + quote;
}

/** The text of `codes`, each mapped as it is, as a string literal. */
export function* generateStringLiteral(codes: Iterable<Code>): Generator<Code> {
	const parts = [...codes];
	const { quote, escapeRE } = getQuote(toString(parts));
	yield quote;
	for (const code of parts) {
		if (typeof code === 'string') {
			yield escape(code, escapeRE);
		}
		else {
			const [text, source, offset, features] = code;
			yield* generateEscaped(text, source!, offset, features, escapeRE);
		}
	}
	yield quote;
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

/** The quotes for `text`: TypeScript finds the references of a name only where the text has it as it is, without escapes. */
function getQuote(text: string) {
	return text.includes(`'`) && !text.includes(`"`)
		? { quote: `"`, escapeRE: /(\\)/ }
		: { quote: `'`, escapeRE: /(['\\])/ };
}

function escape(text: string, escapeRE: RegExp) {
	return text.split(escapeRE).map((part, i) => i % 2 ? `\\${part}` : part).join('');
}
