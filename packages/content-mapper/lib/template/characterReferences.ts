import { DecodingMode, EntityDecoder, htmlDecodeTree } from 'entities/decode';
import type { IRBlock } from '../types.js';

export { decodeHTMLAttribute } from 'entities/decode';

/**
 * A character reference of the source, like `&gt;`, that the code of an expression has decoded: the template compiler
 * decodes them in attribute values and interpolations.
 */
export interface CharacterReference {
	/** The range of the decoded text in the code. */
	start: number;
	end: number;
	/** The length of the reference in the source. */
	sourceLength: number;
}

/**
 * The offsets of the code of an expression at `start` of `source`, which is the source text with its character
 * references decoded.
 */
export class DecodedOffsets {
	readonly references: readonly CharacterReference[];

	constructor(source: string, readonly start: number, code: string) {
		this.references = findCharacterReferences(source, start, code);
	}

	/** The offset in the source of `offset` of the code; an offset inside a decoded reference is its start. */
	toSource(offset: number) {
		let delta = 0;
		for (const reference of this.references) {
			if (reference.start >= offset) {
				break;
			}
			if (reference.end > offset) {
				return this.start + reference.start + delta;
			}
			delta += reference.sourceLength - (reference.end - reference.start);
		}
		return this.start + offset + delta;
	}

	/** The offset in the code of `offset` of the source; an offset inside a reference is its start. */
	toCode(offset: number) {
		let delta = 0;
		for (const reference of this.references) {
			const sourceStart = this.start + reference.start + delta;
			if (sourceStart >= offset) {
				break;
			}
			if (sourceStart + reference.sourceLength > offset) {
				return reference.start;
			}
			delta += reference.sourceLength - (reference.end - reference.start);
		}
		return offset - this.start - delta;
	}
}

/**
 * The code from `from` to `end` of the decoded `code` of an expression, mapped by `data`: the text between the
 * character references maps char by char, each decoded reference to the reference as a whole.
 */
export function mapDecoded<Data>(
	offsets: DecodedOffsets,
	code: string,
	source: IRBlock,
	from: number,
	end: number,
	data: Data,
) {
	const pieces: { source: IRBlock; start: number; end: number; data: Data; text: string }[] = [];
	for (const reference of offsets.references) {
		if (reference.end <= from) {
			continue;
		}
		if (reference.start >= end) {
			break;
		}
		if (from < reference.start) {
			addText(from, reference.start);
		}
		const sourceStart = offsets.toSource(reference.start);
		pieces.push({
			source,
			start: sourceStart,
			end: sourceStart + reference.sourceLength,
			data,
			text: code.slice(Math.max(from, reference.start), Math.min(end, reference.end)),
		});
		from = Math.min(end, reference.end);
	}
	if (from < end) {
		addText(from, end);
	}
	return pieces;

	function addText(from: number, end: number) {
		const start = offsets.toSource(from);
		pieces.push({ source, start, end: start + end - from, data, text: code.slice(from, end) });
	}
}

/**
 * The whole decoded `code` at `start` of `source`, mapped by `data` as `mapDecoded` does. An empty one maps to its
 * place, where its first character is typed.
 */
export function mapDecodedText<Data>(code: string, source: IRBlock, start: number, data: Data) {
	if (!code) {
		return [{ source, start, end: start, data, text: code }];
	}
	return mapDecoded(new DecodedOffsets(source.content, start, code), code, source, 0, code.length, data);
}

function findCharacterReferences(source: string, start: number, code: string): CharacterReference[] {
	if (source.startsWith(code, start)) {
		return [];
	}
	const references: CharacterReference[] = [];
	let sourceOffset = start;
	let offset = 0;
	while (offset < code.length && sourceOffset < source.length) {
		const reference = source[sourceOffset] === '&'
			? decodeCharacterReference(source, sourceOffset, code, offset)
			: undefined;
		if (reference) {
			references.push({ start: offset, end: offset + reference.decoded.length, sourceLength: reference.length });
			offset += reference.decoded.length;
			sourceOffset += reference.length;
		}
		else {
			offset++;
			sourceOffset++;
		}
	}
	return references;
}

/**
 * The character reference at `sourceOffset` if `code` has it decoded at `offset`. An attribute value keeps a
 * reference without `;` that a letter, a digit or `=` follows, which an interpolation decodes.
 */
function decodeCharacterReference(source: string, sourceOffset: number, code: string, offset: number) {
	for (const mode of [DecodingMode.Attribute, DecodingMode.Legacy]) {
		let decoded = '';
		const decoder = new EntityDecoder(htmlDecodeTree, codePoint => decoded += String.fromCodePoint(codePoint));
		decoder.startEntity(mode);
		let length = decoder.write(source, sourceOffset + 1);
		if (length < 0) {
			length = decoder.end();
		}
		if (length <= 0 || !code.startsWith(decoded, offset)) {
			continue;
		}
		// decoded only in an interpolation: an attribute value that has it as it is written keeps it
		if (mode === DecodingMode.Legacy && code.startsWith(source.slice(sourceOffset, sourceOffset + length), offset)) {
			return;
		}
		return { decoded, length };
	}
}
