import type { PieceSource, VueCodeMarker } from '../../types.js';
import { Boundary, mapped, type TsCode } from '../tsCode.js';

/** The text of a string literal; `text` is what the source text `code` stands for. */
export function* generateUnicode(
	code: string,
	source: PieceSource,
	offset: number,
	features: VueCodeMarker,
	text = code,
): Generator<TsCode> {
	if (text !== code || needToUnicode(code)) {
		const boundary = yield* Boundary.start(source, offset, offset + code.length, features);
		yield toUnicode(text);
		yield boundary.end();
	}
	else {
		yield mapped(code, source, offset, features);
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
