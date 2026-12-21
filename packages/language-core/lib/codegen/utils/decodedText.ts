import { DecodingMode, EntityDecoder, htmlDecodeTree } from 'entities/decode';
import type { Code, IRBlock, VueCodeInformation } from '../../types';

/**
 * The text `code` that the template compiler reads at `start` of `block`, with the character references of the
 * source decoded. A decoded character maps to no source, the text around it to its own place, so that nothing
 * is reported in, or written to, the middle of a reference.
 */
export function useDecodedText(block: Pick<IRBlock, 'name' | 'content'>, code: string, start: number) {
	const references = findCharacterReferences(block.content, start, code);
	const toSource = (offset: number) => start + toSourceOffset(references, offset);

	return {
		toSource,
		generateText,
		/** The whole text; an empty one still maps to its place, where the first character is typed. */
		*generateWholeText(features: VueCodeInformation): Generator<Code> {
			if (code) {
				yield* generateText(0, code.length, features);
			}
			else {
				yield ['', block.name, start, features];
			}
		},
	};

	function* generateText(from: number, end: number, features: VueCodeInformation): Generator<Code> {
		for (const reference of references) {
			if (reference.end <= from) {
				continue;
			}
			if (reference.start >= end) {
				break;
			}
			if (from < reference.start) {
				yield [code.slice(from, reference.start), block.name, toSource(from), features];
			}
			yield code.slice(Math.max(from, reference.start), Math.min(end, reference.end));
			from = reference.end;
		}
		if (from < end) {
			yield [code.slice(from, end), block.name, toSource(from), features];
		}
	}
}

interface CharacterReference {
	/** range of the decoded text in the code */
	start: number;
	end: number;
	/** length of the reference in the source */
	sourceLength: number;
}

/**
 * The character references of `source` from `start` that `code` has decoded. The template compiler decodes
 * them in attribute values and interpolations, so the code of an expression differs from its source text there.
 */
export function findCharacterReferences(source: string, start: number, code: string): CharacterReference[] {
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
			references.push({
				start: offset,
				end: offset + reference.decoded.length,
				sourceLength: reference.length,
			});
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
 * reference without `;` that is followed by a letter, a digit or `=`; an interpolation decodes it.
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
		// decoded only by an interpolation; a text that is the same in both is the kept reference
		if (mode === DecodingMode.Legacy && code.startsWith(source.slice(sourceOffset, sourceOffset + length), offset)) {
			return;
		}
		return { decoded, length };
	}
}

export function toSourceOffset(references: CharacterReference[], offset: number) {
	let sourceOffset = offset;
	for (const reference of references) {
		if (reference.start >= offset) {
			break;
		}
		if (reference.end > offset) {
			// inside a reference that decodes to more than one character
			return sourceOffset - (offset - reference.start);
		}
		sourceOffset += reference.sourceLength - (reference.end - reference.start);
	}
	return sourceOffset;
}
