import type { Mapping } from '@volar/source-map';
import type { Segment } from 'muggle-string';

/** The data of a segment copied from the pug code: it spans `sourceLength` there, or the length of its text. */
export interface PugSegmentData {
	sourceLength?: number;
}

export function buildMappings(chunks: Segment<any>[]) {
	let length = 0;
	const mappings: Mapping<undefined>[] = [];
	for (const segment of chunks) {
		if (typeof segment === 'string') {
			length += segment.length;
		}
		else {
			mappings.push({
				sourceOffsets: [segment[2]],
				generatedOffsets: [length],
				lengths: [(segment[3] as PugSegmentData | undefined)?.sourceLength ?? segment[0].length],
				generatedLengths: [segment[0].length],
				data: undefined,
			});
			length += segment[0].length;
		}
	}
	return mappings;
}
