import type { SpanMapSegment } from 'typescript/ast' with { 'resolution-mode': 'import' };
import { allFeatures, completionFeatures, navigationFeatures } from '../mappings/features.js';
import { SpanMapFeature, SpanMapKind, type SpanMapping } from '../protocol.js';

interface Candidate {
	generatedStart: number;
	generatedEnd: number;
	originalStart: number;
	originalEnd: number;
	kind: SpanMapKind;
	features: number;
}

interface Interval {
	start: number;
	end: number;
}

export function toSpanMappings(
	segments: readonly SpanMapSegment[],
	generatedText: string,
	originalText: string,
	languageFeatures = true,
): SpanMapping[] {
	return selectMappings(segments, generatedText, originalText, languageFeatures).mappings;
}

/** The mappings of `segments`, and the starts of those that only fill what the others leave of a range. */
export function selectMappings(
	segments: readonly SpanMapSegment[],
	generatedText: string,
	originalText: string,
	languageFeatures: boolean,
): { mappings: SpanMapping[]; fills: ReadonlySet<number> } {
	const candidates: Candidate[] = [];
	const fills: Candidate[] = [];

	for (const segment of segments) {
		const { virtualStart: generatedStart, virtualEnd: generatedEnd, originalStart, originalEnd, kind } = segment;
		const generatedLength = generatedEnd - generatedStart;
		const originalLength = originalEnd - originalStart;
		if (
			generatedStart < 0
			|| originalStart < 0
			|| generatedEnd > generatedText.length
			|| originalEnd > originalText.length
		) {
			continue;
		}
		const verbatim = kind === SpanMapKind.Verbatim
			&& generatedLength === originalLength
			&& generatedText.slice(generatedStart, generatedEnd) === originalText.slice(originalStart, originalEnd);
		const sourceFeatures = (segment.features ?? allFeatures) & allFeatures;
		let features = languageFeatures ? sourceFeatures : 0;
		if (generatedLength === 0) {
			// Zero-length spans only serve as navigation anchors (e.g. the synthetic
			// default export) and completion points (e.g. an empty slot name).
			features &= navigationFeatures | completionFeatures;
			if (!features) {
				continue;
			}
		}
		const candidate: Candidate = {
			generatedStart,
			generatedEnd,
			originalStart,
			originalEnd,
			kind: verbatim ? SpanMapKind.Verbatim : SpanMapKind.Atom,
			features,
		};
		// A feature-less atom (e.g. a boundary around a props object)
		// only carries diagnostics; let the segments inside it win.
		// Decide by the source features so this holds without language features too.
		if (!sourceFeatures && kind !== SpanMapKind.Verbatim) {
			fills.push(candidate);
		}
		else {
			candidates.push(candidate);
		}
	}

	candidates.sort((left, right) =>
		left.kind - right.kind
		|| left.generatedStart - right.generatedStart
		|| (left.generatedEnd - left.generatedStart) - (right.generatedEnd - right.generatedStart)
	);

	const selected: Candidate[] = [];
	const generatedIntervals = new IntervalSet();
	for (const candidate of candidates) {
		if (generatedIntervals.add(candidate.generatedStart, candidate.generatedEnd)) {
			selected.push(candidate);
		}
	}

	const fillStarts = new Set<number>();
	if (fills.length) {
		// Fill the uncovered parts of each feature-less token with pieces of the
		// same original span, innermost first, so diagnostics still map to it.
		// The host orders segments by virtual start alone, so no piece may start where
		// a zero-length segment does.
		const zeroLengthStarts = new Set(
			selected.filter(mapping => mapping.generatedStart === mapping.generatedEnd).map(mapping =>
				mapping.generatedStart
			),
		);
		fills.sort((left, right) =>
			(left.generatedEnd - left.generatedStart) - (right.generatedEnd - right.generatedStart)
		);
		for (const fill of fills) {
			const pieces: Candidate[] = [];
			let start = fill.generatedStart;
			for (
				const mapping of [
					...generatedIntervals.overlapping(fill.generatedStart, fill.generatedEnd),
					{ start: fill.generatedEnd, end: fill.generatedEnd },
				]
			) {
				if (start < mapping.start && !zeroLengthStarts.has(start)) {
					pieces.push({ ...fill, generatedStart: start, generatedEnd: mapping.start });
				}
				start = Math.max(start, mapping.end);
			}
			for (const piece of pieces) {
				generatedIntervals.add(piece.generatedStart, piece.generatedEnd);
				selected.push(piece);
				fillStarts.add(piece.generatedStart);
			}
		}
	}

	selected.sort((left, right) => left.generatedStart - right.generatedStart);
	return {
		mappings: selected.filter((mapping, index) => !isStartOf(mapping, selected[index + 1])).map(mapping => [
			mapping.generatedStart,
			mapping.generatedEnd - mapping.generatedStart,
			mapping.originalStart,
			mapping.originalEnd - mapping.originalStart,
			mapping.kind,
			mapping.features,
		]),
		fills: fillStarts,
	};
}

/**
 * Whether `mapping` is an empty one that only says what the start of the text of `next` says too. The host takes the first
 * mapping that starts at a place for all that starts there, so with the empty one the name at the start of that text has no
 * range in the source: a rename leaves it out.
 */
function isStartOf(mapping: Candidate, next: Candidate | undefined) {
	return mapping.generatedStart === mapping.generatedEnd
		&& next?.kind === SpanMapKind.Verbatim
		&& next.generatedStart === mapping.generatedStart
		&& next.originalStart === mapping.originalStart
		&& !(mapping.features & ~next.features);
}

const lineBreakRE = /[\r\n]/;

/**
 * `mappings` of the file with the text `source`, with an empty one at the end of each text that TypeScript completes in, unless
 * another text begins there. The host takes the end of a text for a place in the file only with a mapping that starts there.
 * Without it, the completion of the word before the cursor has no range, for which an editor takes a word of its own, and nothing
 * that can be imported.
 *
 * TypeScript completes in the first text that has a place of the file, so that the other copies have no such end, but for the start
 * of a line: an import is written there, below the last one.
 */
export function addTextEnds(mappings: readonly SpanMapping[], source: string): SpanMapping[] {
	const result: SpanMapping[] = [];
	const completed = new Uint8Array(source.length + 1);
	let addedEnd = -1;
	mappings.forEach((mapping, i) => {
		const [start, length, originalStart, originalLength, kind, features] = mapping;
		// what only fills the rest of a range begins behind the empty mapping
		if (start !== addedEnd) {
			result.push(mapping);
		}
		else if (length > 1) {
			result.push([start + 1, length - 1, originalStart, originalLength, kind, features]);
		}
		if (!(features & SpanMapFeature.Completion)) {
			return;
		}
		const next = mappings[i + 1];
		const end = start + length;
		const originalEnd = originalStart + originalLength;
		if (
			length && kind === SpanMapKind.Verbatim
			&& (!completed[originalEnd] || lineBreakRE.test(source.charAt(originalEnd - 1)))
			&& (!next || next[0] > end || next[4] !== SpanMapKind.Verbatim && !next[5])
		) {
			result.push([end, 0, originalEnd, 0, SpanMapKind.Verbatim, 0]);
			addedEnd = end;
		}
		completed.fill(1, originalStart, originalEnd + 1);
	});
	return result;
}

/**
 * Intervals in order, none of which overlaps another. One that starts where another ends does not overlap it, and an
 * empty one only those that it is within. Several empty ones at one place are one.
 */
class IntervalSet {
	private intervals: Interval[] = [];

	/** The intervals overlapping `[start, end)`. */
	overlapping(start: number, end: number) {
		const from = this.findAfter(start);
		let to = from;
		while (to < this.intervals.length && this.intervals[to]!.start < end) {
			to++;
		}
		return this.intervals.slice(from, to);
	}

	/** Adds an interval, unless it overlaps one: whether it does not. */
	add(start: number, end: number) {
		const index = this.findAfter(start);
		const next = this.intervals[index];
		if (next && next.start < end) {
			return false;
		}
		const last = this.intervals[index - 1];
		if (start !== end || last?.start !== start) {
			this.intervals.splice(index, 0, { start, end });
		}
		return true;
	}

	/** The index of the first interval that ends after `offset`. */
	private findAfter(offset: number) {
		let low = 0;
		let high = this.intervals.length;
		while (low < high) {
			const middle = (low + high) >> 1;
			if (this.intervals[middle]!.end > offset) {
				high = middle;
			}
			else {
				low = middle + 1;
			}
		}
		return low;
	}
}
