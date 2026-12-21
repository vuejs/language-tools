import { SpanMapFeature, SpanMapKind, type SpanMapSegment } from '@volar/language-service';
import { type IR, type IRBlock, resolveCodeOffsets } from '@vue/content-mapper';
import { rewritePieceText } from 'muggle-string';
import type { Code } from './embeddedDocument.js';

/** One span map segment per piece with a marker, and per blanked part of it, from its text to its range of the file. */
export function buildMappings(ir: IR, chunks: Code[]): SpanMapSegment[] {
	const mappings: SpanMapSegment[] = [];
	let generatedStart = 0;
	for (const piece of resolveCodeOffsets(ir, chunks.flatMap(splitAtBlanks))) {
		const { length } = rewritePieceText(piece);
		if (typeof piece !== 'string') {
			const { start, end, data } = piece;
			mappings.push({
				virtualStart: generatedStart,
				virtualEnd: generatedStart + length,
				originalStart: start,
				originalEnd: end,
				kind: data.kind ?? (length === end - start ? SpanMapKind.Verbatim : SpanMapKind.Atom),
				features: data.features,
			});
		}
		generatedStart += length;
	}
	return mappings;
}

/**
 * The parts of a piece that are the text of the file, and those that the format blanked. No feature reads the file at a
 * blank, but a selection grows from there to what is around it.
 */
function splitAtBlanks(piece: Code): Code | Code[] {
	if (typeof piece === 'string' || piece.data.kind !== undefined) {
		return piece;
	}
	const { source, start, end, data } = piece;
	const blanks = (source as IRBlock).blanks?.filter(blank => blank.start < end && start < blank.end);
	const text = rewritePieceText(piece);
	if (!blanks?.length || text.length !== end - start) {
		return piece;
	}
	const parts: Code[] = [];
	const add = (partStart: number, partEnd: number, partData: typeof data) => {
		if (partStart < partEnd) {
			const partText = text.slice(partStart - start, partEnd - start);
			parts.push({ source, start: partStart, end: partEnd, data: partData, text: partText });
		}
	};
	const blankData = { kind: SpanMapKind.Atom, features: data.features & SpanMapFeature.SelectionRanges };
	let offset = start;
	for (const blank of blanks) {
		const blankStart = Math.max(blank.start, start);
		add(offset, blankStart, data);
		offset = Math.min(blank.end, end);
		add(blankStart, offset, blankData);
	}
	add(offset, end, data);
	return parts;
}
