import type { CodeSource } from '../../types';
import { mapped, type TsCode } from '../tsCode';

/** The parts map only as part of the enclosing boundary. */
export function* generateEscaped(
	text: string,
	source: CodeSource,
	offset: number,
	escapeTarget: RegExp,
): Generator<TsCode> {
	const parts = text.split(escapeTarget);
	let isEscapeTarget = false;

	for (let i = 0; i < parts.length; i++) {
		const part = parts[i]!;
		if (isEscapeTarget) {
			yield `\\`;
		}
		yield mapped(part, source, offset, undefined);
		offset += part.length;
		isEscapeTarget = !isEscapeTarget;
	}
}
