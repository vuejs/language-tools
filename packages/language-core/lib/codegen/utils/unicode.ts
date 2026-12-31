import type { Code, VueCodeInformation } from '../../types';
import { Boundary } from './boundary';

/** The text of a string literal; `text` is what the source text `code` stands for. */
export function* generateUnicode(
	code: string,
	offset: number,
	features: VueCodeInformation,
	text = code,
): Generator<Code> {
	if (text !== code || needToUnicode(code)) {
		const boundary = yield* Boundary.start('template', offset, offset + code.length, features);
		yield toUnicode(text);
		yield boundary.end();
	}
	else {
		yield [code, 'template', offset, features];
	}
}

function needToUnicode(str: string) {
	return str.includes('\\') || str.includes('\n');
}

function toUnicode(str: string) {
	return str.split('').map(value => {
		const temp = value.charCodeAt(0).toString(16).padStart(4, '0');
		if (temp.length > 2) {
			return '\\u' + temp;
		}
		return value;
	}).join('');
}
