import assert from 'node:assert/strict';
import * as path from 'node:path';
import { test } from 'node:test';
import { mapped, synthesizedIgnore, type TsPiece } from '../lib/codegen/tsCode.js';
import {
	type DiagnosticDirectiveMapping,
	DiagnosticDirectivePolicy,
	SpanMapKind,
	type SpanMapping,
} from '../lib/protocol.js';
import { getUnmappedRanges } from '../lib/result/transformResult.js';
import { buildDiagnosticDirectives } from '../lib/result/tsCodeMappings.js';
import type { IR } from '../lib/types.js';
import { normalizeCompilerOutput, repositoryRoot, runTsc } from './utils.ts';

// long enough for the offsets of the pieces below: a mapped piece is a range of its source
const file = { content: ' '.repeat(200) } as IR;

test('reports an unused @vue-expect-error by the directive name the user wrote', () => {
	const result = runTsc([
		'-p',
		path.join(repositoryRoot, 'test-workspace/tsc/_failed_vueIgnoreScope/tsconfig.json'),
		'--noEmit',
		'--runExternalCode',
		'--pretty',
		'false',
	]);
	const lines = normalizeCompilerOutput(result).replaceAll('\\', '/').split('\n');
	assert.deepStrictEqual(lines.filter(line => line.includes('2578')), [
		"test-workspace/tsc/_failed_vueIgnoreScope/main.vue(45,2): error vue2578: Unused '@vue-expect-error' directive.",
	]);
});

test('reports the required props that the root of a template misses, and checks the props passed', () => {
	const result = runTsc([
		'-p',
		path.join(repositoryRoot, 'test-workspace/content-mapper-fallthrough/tsconfig.json'),
		'--noEmit',
		'--runExternalCode',
		'--pretty',
		'false',
	]);
	const output = normalizeCompilerOutput(result).replaceAll('\\', '/');
	assert.deepStrictEqual(output.match(/^\S+: error \w+/gm), [
		'test-workspace/content-mapper-fallthrough/MissingProp.vue(6,3): error TS2345',
		'test-workspace/content-mapper-fallthrough/WrongTypeProp.vue(6,10): error TS2322',
	]);
	assert.match(output, /Property 'bar' is missing in type '\{ foo: string; \}'/);
});

test('ignores synthesized virtual regions without overlapping explicit directives', () => {
	const mappings: SpanMapping[] = [
		[2, 2, 0, 2, SpanMapKind.Verbatim, 0],
		[6, 2, 2, 2, SpanMapKind.Verbatim, 0],
	];
	const expectation: DiagnosticDirectiveMapping = [0, 1, 5, 7, DiagnosticDirectivePolicy.Expect];
	const chunks: TsPiece[] = [
		'01234',
		mapped('', file, 0, { start: [0, 1, 0, 0, DiagnosticDirectivePolicy.Expect] }),
		'56',
		mapped('', file, 0, { end: true }),
		'789',
	];

	assert.deepStrictEqual(buildDiagnosticDirectives(chunks, getUnmappedRanges(10, mappings)), [
		[0, 0, 0, 2, DiagnosticDirectivePolicy.Ignore],
		[0, 0, 4, 5, DiagnosticDirectivePolicy.Ignore],
		expectation,
		[0, 0, 8, 10, DiagnosticDirectivePolicy.Ignore],
	]);
});

test('merges synthesized ignores with the ignores of mapped regions', () => {
	const mappings: SpanMapping[] = [
		[0, 2, 0, 2, SpanMapKind.Verbatim, 0],
		[4, 2, 0, 2, SpanMapKind.Verbatim, 0],
	];
	const chunks: TsPiece[] = [
		'0123',
		mapped('', file, 0, { start: synthesizedIgnore }),
		'45',
		mapped('', file, 0, { end: true }),
	];

	assert.deepStrictEqual(buildDiagnosticDirectives(chunks, getUnmappedRanges(6, mappings)), [
		[0, 0, 2, 6, DiagnosticDirectivePolicy.Ignore],
	]);
});
