import type { Mapping } from '@volar/language-core';
import type { Segment } from 'muggle-string';
import type { VueCodeInformation } from '../types';

export function buildMappings<T>(chunks: Segment<T>[]) {
	let length = 0;
	const mappings: Mapping<T>[] = [];
	for (const segment of chunks) {
		if (typeof segment === 'string') {
			length += segment.length;
		}
		else {
			mappings.push({
				sourceOffsets: [segment[2]],
				generatedOffsets: [length],
				lengths: [segment[0].length],
				data: segment[3]!,
			});
			length += segment[0].length;
		}
	}
	return mappings;
}

/** The `mappings` with those of the same `__combineToken` in one. */
export function combineMappings(mappings: Mapping<VueCodeInformation>[]) {
	const result: typeof mappings = [];
	const tokenMappings = new Map<symbol, Mapping<VueCodeInformation>>();

	for (const mapping of mappings) {
		const token = mapping.data.__combineToken;
		if (token !== undefined) {
			const first = tokenMappings.get(token);
			if (first) {
				// `push` would leave spare capacity in these arrays, which are kept as long as the virtual code
				first.sourceOffsets = first.sourceOffsets.concat(mapping.sourceOffsets);
				first.generatedOffsets = first.generatedOffsets.concat(mapping.generatedOffsets);
				first.lengths = first.lengths.concat(mapping.lengths);
				continue;
			}
			tokenMappings.set(token, mapping);
		}
		result.push(mapping);
	}

	return result;
}
