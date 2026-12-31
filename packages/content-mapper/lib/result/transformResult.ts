import type { ServiceScript } from '../codegen/index.js';
import { names } from '../codegen/names.js';
import { PlacedCode, type TsPiece } from '../codegen/tsCode.js';
import { addImportPlaces } from '../importPlaces.js';
import { resolveCodeOffsets } from '../mappings/resolveCodeOffsets.js';
import type { SpanMapping, TransformResult } from '../protocol.js';
import type { IR } from '../types.js';
import { placeCode, renderCode } from './renderedCode.js';
import { addTextEnds } from './spanMappings.js';
import { resolveDiagnosticDirectives } from './tsCodeMappings.js';
import { getUnusedExpectErrorMessage } from './unusedExpectErrorMessages.js';

/** The transform result of a service script generated from `ir`, whose source text is `content`. */
export function toTransformResult(
	script: ServiceScript<TsPiece | PlacedCode>,
	ir: IR,
	content: string,
	languageFeatures: boolean,
): TransformResult {
	const pieces = resolveCodeOffsets(ir, script.codes.map(code => code instanceof PlacedCode ? '' : code));
	const codes = script.codes.map((code, i) =>
		code instanceof PlacedCode ? new PlacedCode(code.source, code.code, code.shift + code.source.offset) : pieces[i]!
	);
	const { directives, ...placed } = placeCode(renderCode(codes, content, languageFeatures));
	const { text, mappings } = languageFeatures
		? addImportPlaces(
			placed.text,
			addTextEnds(placed.mappings, content),
			[names.ctx, names.components, names.intrinsics],
			ir.template?.content,
		)
		: placed;
	return {
		text,
		extension: `.${script.lang}`,
		diagnosticDirectives: {
			unusedExpectDirectiveDiagnostics: [{
				code: 2578,
				messageText: getUnusedExpectErrorMessage(),
			}],
			directives: resolveDiagnosticDirectives(directives, getUnmappedRanges(text.length, mappings)),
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
