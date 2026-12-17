import type { ServiceScript } from '../codegen/index.js';
import { resolveCodeOffsets } from '../mappings/resolveCodeOffsets.js';
import type { SpanMapping, TransformResult } from '../protocol.js';
import { codeToString, type IR } from '../types.js';
import { toSpanMappings } from './spanMappings.js';
import { buildDiagnosticDirectives, buildMappings } from './tsCodeMappings.js';
import { getUnusedExpectErrorMessage } from './unusedExpectErrorMessages.js';

/** The transform result of a service script generated from `ir`, whose source text is `content`. */
export function toTransformResult(
	script: ServiceScript,
	ir: IR,
	content: string,
	languageFeatures: boolean,
): TransformResult {
	const codes = resolveCodeOffsets(ir, script.codes);
	const text = codeToString(codes);
	const mappings = toSpanMappings(buildMappings(codes), text, content, languageFeatures);
	return {
		text,
		extension: `.${script.lang}`,
		diagnosticDirectives: {
			unusedExpectDirectiveDiagnostics: [{
				code: 2578,
				messageText: getUnusedExpectErrorMessage(),
			}],
			directives: buildDiagnosticDirectives(codes, getUnmappedRanges(text.length, mappings)),
		},
		mappings,
	};
}

/** The ranges of the virtual text that no mapping covers, whose diagnostics are not the user's. */
export function getUnmappedRanges(virtualLength: number, mappings: readonly SpanMapping[]) {
	const unmapped: [start: number, end: number][] = [];
	let virtualStart = 0;
	for (const [start, length] of mappings) {
		if (length) {
			if (virtualStart < start) {
				unmapped.push([virtualStart, start]);
			}
			virtualStart = start + length;
		}
	}
	if (virtualStart < virtualLength) {
		unmapped.push([virtualStart, virtualLength]);
	}
	return unmapped;
}
