import { DecodingMode, EntityDecoder, htmlDecodeTree } from 'entities/decode';
import type { Piece } from 'muggle-string';
import { SpanMapKind } from '../protocol.js';
import type { IRBlock, VueCodeMarker } from '../types.js';

export { decodeHTMLAttribute } from 'entities/decode';

/** The block that an expression is read from. */
type ExpressionBlock = Pick<IRBlock, 'content' | 'html'>;

/** A part of the code of an expression, and the range of the block that it is read from. */
interface CodeRun {
	start: number;
	end: number;
	sourceStart: number;
	sourceEnd: number;
	/** Whether the code is the text of the range, char by char; else it stands for the range as a whole. */
	verbatim: boolean;
}

/**
 * The offsets of the code of an expression at `start` of `block`. The code is the text that the template compiler reads
 * there: that of the block, or of the HTML that a template language converts it to, with its character references
 * decoded.
 */
export class DecodedOffsets {
	/** All of the code, in its order. */
	private readonly runs: readonly CodeRun[];

	constructor(block: ExpressionBlock, readonly start: number, code: string) {
		this.runs = readRuns(block, start, code);
	}

	/** The offset in the block of `offset` of the code; an offset inside a run that is not verbatim is its start. */
	toSource(offset: number) {
		const run = this.findRun('start', offset);
		if (offset >= run.end) {
			// the end of the code, or past it
			return run.sourceEnd + offset - run.end;
		}
		return run.verbatim ? run.sourceStart + offset - run.start : run.sourceStart;
	}

	/** The offset in the code of `offset` of the block; an offset inside a run that is not verbatim is its start. */
	toCode(offset: number) {
		const run = this.findRun('sourceStart', offset);
		if (offset >= run.sourceEnd) {
			return run.end;
		}
		return run.verbatim ? run.start + offset - run.sourceStart : run.start;
	}

	/** Whether the same code is read at `other`, `shift` chars from here. */
	isSameAt(other: DecodedOffsets, shift: number) {
		return this.start + shift === other.start
			&& this.runs.length === other.runs.length
			&& this.runs.every((run, i) => {
				const { start, end, sourceStart, sourceEnd, verbatim } = other.runs[i]!;
				return run.start === start
					&& run.end === end
					&& run.sourceStart + shift === sourceStart
					&& run.sourceEnd + shift === sourceEnd
					&& run.verbatim === verbatim;
			});
	}

	/** The runs of the code from `from` to `end`; a run that is not verbatim keeps its whole range of the block. */
	slice(from: number, end: number) {
		const runs: CodeRun[] = [];
		for (const run of this.runs) {
			const start = Math.max(run.start, from);
			const runEnd = Math.min(run.end, end);
			if (start < runEnd) {
				runs.push({
					start,
					end: runEnd,
					sourceStart: run.verbatim ? run.sourceStart + start - run.start : run.sourceStart,
					sourceEnd: run.verbatim ? run.sourceStart + runEnd - run.start : run.sourceEnd,
					verbatim: run.verbatim,
				});
			}
		}
		return runs;
	}

	/** The last run that starts at or before `offset`, or the first one. */
	private findRun(key: 'start' | 'sourceStart', offset: number) {
		let i = this.runs.length - 1;
		while (i > 0 && this.runs[i]![key] > offset) {
			i--;
		}
		return this.runs[i]!;
	}
}

/**
 * The code from `from` to `end` of the `code` of an expression, mapped by `data`: the text of the block maps char by
 * char, what the compiler reads in place of a range of it, like a decoded reference, to that range as a whole.
 */
export function mapDecoded(
	offsets: DecodedOffsets,
	code: string,
	source: IRBlock,
	from: number,
	end: number,
	data: VueCodeMarker,
) {
	return offsets.slice(from, end).map(({ start, end, sourceStart, sourceEnd, verbatim }) => ({
		source,
		start: sourceStart,
		end: sourceEnd,
		data: verbatim ? data : { ...data, kind: SpanMapKind.Atom },
		text: code.slice(start, end),
	}));
}

/**
 * The whole `code` at `start` of `source`, mapped by `data` as `mapDecoded` does. An empty one maps to its place, where
 * its first character is typed.
 */
export function mapDecodedText(code: string, source: IRBlock, start: number, data: VueCodeMarker) {
	if (!code) {
		return [{ source, start, end: start, data, text: code }];
	}
	return mapDecoded(new DecodedOffsets(source, start, code), code, source, 0, code.length, data);
}

function readRuns(block: ExpressionBlock, start: number, code: string): CodeRun[] {
	const { content, html = [{ start: 0, end: content.length }] } = block;
	if (content.startsWith(code, start)) {
		return [{ start: 0, end: code.length, sourceStart: start, sourceEnd: start + code.length, verbatim: true }];
	}
	// the blanks around an interpolation are those of the block (see `parseInterpolationNode`), of which the HTML can
	// have less, as it has no indentation of the lines of a pug text
	let blanks = 0;
	while (isWhitespace(code[blanks]) && code[blanks] === content[start + blanks]) {
		blanks++;
	}
	const htmlStart = start + blanks;
	for (let i = 0; i < html.length; i++) {
		const piece = html[i]!;
		if (typeof piece !== 'string' && piece.start <= htmlStart && htmlStart < piece.end) {
			// of the pieces of one range, like that of a pug mixin that is called twice, any that reads as the code
			const runs = readPieces(content, html, i, start, blanks, code);
			if (runs) {
				return runs;
			}
		}
	}
	throw new Error(`The compiler reads no ${JSON.stringify(code)} at ${start} of the template.`);
}

/**
 * The runs of the `code` at `start`, whose first `blanks` chars are those of the block and whose others are read from
 * the pieces from `index` on; `undefined` if these read as other code.
 */
function readPieces(
	content: string,
	html: readonly Piece[],
	index: number,
	start: number,
	blanks: number,
	code: string,
): CodeRun[] | undefined {
	const runs: CodeRun[] = [];
	const trimmedEnd = code.trimEnd().length;
	let offset = 0;
	let sourceOffset = start;
	addRun(blanks, start, start + blanks, true);

	for (let i = index; offset < code.length; i++) {
		// the blanks after an interpolation are those of the block too
		const rest = code.length - offset;
		if (offset >= trimmedEnd && content.startsWith(code.slice(offset), sourceOffset)) {
			addRun(rest, sourceOffset, sourceOffset + rest, true);
			break;
		}
		const piece = html[i];
		if (piece === undefined) {
			return;
		}
		if (typeof piece !== 'string' && piece.text === undefined) {
			let position = i === index ? sourceOffset : piece.start;
			while (position < piece.end && offset < code.length) {
				const read = readChar(content, position, code, offset);
				if (!read) {
					return;
				}
				addRun(read.length, position, position + read.sourceLength, read.verbatim);
				position += read.sourceLength;
			}
			continue;
		}
		const text = typeof piece === 'string' ? piece : piece.text!;
		let position = 0;
		let length = 0;
		while (position < text.length && offset + length < code.length) {
			const read = readChar(text, position, code, offset + length);
			if (!read) {
				return;
			}
			position += read.sourceLength;
			length += read.length;
		}
		if (typeof piece === 'string') {
			addRun(length, sourceOffset, sourceOffset, false);
		}
		else {
			addRun(length, piece.start, piece.end, false);
		}
	}
	return runs;

	function addRun(length: number, sourceStart: number, sourceEnd: number, verbatim: boolean) {
		if (!length) {
			return;
		}
		const last = runs.at(-1);
		if (verbatim && last?.verbatim && last.sourceEnd === sourceStart) {
			last.end += length;
			last.sourceEnd = sourceEnd;
		}
		else {
			runs.push({ start: offset, end: offset + length, sourceStart, sourceEnd, verbatim });
		}
		offset += length;
		sourceOffset = sourceEnd;
	}
}

/** The char, or the character reference, at `position` of `text`, if it reads as the code at `offset`. */
function readChar(text: string, position: number, code: string, offset: number) {
	const reference = text[position] === '&' ? decodeCharacterReference(text, position, code, offset) : undefined;
	if (reference) {
		return { length: reference.decoded.length, sourceLength: reference.length, verbatim: false };
	}
	if (text[position] === code[offset]) {
		return { length: 1, sourceLength: 1, verbatim: true };
	}
}

function isWhitespace(char: string | undefined) {
	return char?.trim() === '';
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
