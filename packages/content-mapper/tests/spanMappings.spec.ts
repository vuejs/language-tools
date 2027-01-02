import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import type { SpanMapSegment } from 'typescript/ast' with { 'resolution-mode': 'import' };
import { allFeatures, completionFeatures, navigationFeatures, semanticFeatures } from '../lib/mappings/features.js';
import { SpanMapFeature, SpanMapKind, type SpanMapping } from '../lib/protocol.js';
import { addTextEnds, toSpanMappings } from '../lib/result/spanMappings.js';

const require = createRequire(import.meta.url);

const Verbatim = SpanMapKind.Verbatim;
const Atom = SpanMapKind.Atom;
const outsideProtocol = 1 << 21;

/** A segment as the tuple of the protocol, so that the expectations read the same. */
function seg(
	virtualStart: number,
	virtualLength: number,
	originalStart: number,
	originalLength: number,
	kind: SpanMapKind,
	features: number,
): SpanMapSegment {
	return {
		virtualStart,
		virtualEnd: virtualStart + virtualLength,
		originalStart,
		originalEnd: originalStart + originalLength,
		kind,
		features,
	};
}

test('passes language feature bits through and strips the bits outside the protocol', () => {
	const mappings: SpanMapSegment[] = [
		seg(0, 1, 0, 1, Verbatim, 0),
		seg(1, 2, 1, 2, Verbatim, allFeatures | outsideProtocol),
	];

	assert.deepStrictEqual(toSpanMappings(mappings, 'abc', 'abc'), [
		[0, 1, 0, 1, SpanMapKind.Verbatim, 0],
		[1, 2, 1, 2, SpanMapKind.Verbatim, allFeatures],
	]);
});

test('feature bits match the host protocol (spanmap.go)', () => {
	assert.strictEqual(SpanMapFeature.Hover, 1 << 0);
	assert.strictEqual(SpanMapFeature.SignatureHelp, 1 << 1);
	assert.strictEqual(SpanMapFeature.Completion, 1 << 2);
	assert.strictEqual(SpanMapFeature.Definition, 1 << 3);
	assert.strictEqual(SpanMapFeature.TypeDefinition, 1 << 4);
	assert.strictEqual(SpanMapFeature.Implementation, 1 << 5);
	assert.strictEqual(SpanMapFeature.References, 1 << 6);
	assert.strictEqual(SpanMapFeature.DocumentHighlights, 1 << 7);
	assert.strictEqual(SpanMapFeature.Rename, 1 << 8);
	assert.strictEqual(SpanMapFeature.CallHierarchy, 1 << 9);
	assert.strictEqual(SpanMapFeature.CodeActions, 1 << 10);
	assert.strictEqual(SpanMapFeature.Formatting, 1 << 11);
	assert.strictEqual(SpanMapFeature.InlayHints, 1 << 12);
	assert.strictEqual(SpanMapFeature.SemanticTokens, 1 << 13);
	assert.strictEqual(SpanMapFeature.FoldingRanges, 1 << 14);
	assert.strictEqual(SpanMapFeature.SelectionRanges, 1 << 15);
	assert.strictEqual(SpanMapFeature.LinkedEditing, 1 << 16);
	assert.strictEqual(SpanMapFeature.AutoInsert, 1 << 17);
	assert.strictEqual(SpanMapFeature.DocumentSymbols, 1 << 18);
	assert.strictEqual(SpanMapFeature.CodeLens, 1 << 19);
	assert.strictEqual(allFeatures, (SpanMapFeature.CodeLens << 1) - 1);
});

test('the span map enums are those of the installed TS 7.1', () => {
	// The mapper declares the enums itself, because it must load without `typescript`; TS 7.1 owns their values.
	const ast: Record<string, unknown> = require('typescript/ast');
	assert.deepStrictEqual(SpanMapFeature, ast.SpanMapFeature);
	assert.deepStrictEqual(SpanMapKind, ast.SpanMapKind);
});

test('can disable language feature mapping without losing diagnostic spans', () => {
	assert.deepStrictEqual(toSpanMappings([seg(0, 3, 0, 3, Verbatim, navigationFeatures)], 'abc', 'abc', false), [[
		0,
		3,
		0,
		3,
		SpanMapKind.Verbatim,
		0,
	]]);
});

test('maps verbatim mappings whose texts differ as atoms', () => {
	assert.deepStrictEqual(toSpanMappings([seg(0, 5, 0, 5, Verbatim, navigationFeatures)], 'Click', 'click'), [[
		0,
		5,
		0,
		5,
		SpanMapKind.Atom,
		navigationFeatures,
	]]);
});

test('removes overlaps in the generated text and keeps overlaps in the original', () => {
	assert.deepStrictEqual(
		toSpanMappings(
			[
				seg(0, 2, 0, 2, Verbatim, 0),
				seg(2, 2, 0, 2, Verbatim, 0),
				seg(4, 2, 1, 2, Verbatim, 0),
				seg(1, 2, 4, 2, Verbatim, 0),
			],
			'abcdefgh',
			'abefghij',
		),
		[
			[0, 2, 0, 2, SpanMapKind.Verbatim, 0],
			[2, 2, 0, 2, SpanMapKind.Atom, 0],
			[4, 2, 1, 2, SpanMapKind.Atom, 0],
		],
	);
});

test('keeps zero-length navigation anchors and drops other zero-length markers', () => {
	assert.deepStrictEqual(
		toSpanMappings(
			[
				seg(0, 3, 0, 3, Verbatim, semanticFeatures),
				seg(3, 0, 0, 0, Verbatim, navigationFeatures | semanticFeatures),
				seg(3, 0, 1, 0, Verbatim, 0),
				seg(3, 0, 2, 0, Verbatim, outsideProtocol),
			],
			'abc',
			'abc',
		),
		[
			[0, 3, 0, 3, SpanMapKind.Verbatim, semanticFeatures],
			[3, 0, 0, 0, SpanMapKind.Verbatim, navigationFeatures],
		],
	);
});

test('keeps zero-length completion points', () => {
	assert.deepStrictEqual(toSpanMappings([seg(2, 0, 1, 0, Verbatim, completionFeatures)], 'abc', 'abc'), [[
		2,
		0,
		1,
		0,
		SpanMapKind.Verbatim,
		completionFeatures,
	]]);
});

test('lets segments inside a feature-less atom win and fills around them', () => {
	// generated: {a: b}   (atom 0..6 mapped to `C`, `b` at 4..5)
	// original:  C b
	assert.deepStrictEqual(
		toSpanMappings(
			[
				seg(0, 6, 0, 1, Atom, 0),
				seg(4, 1, 2, 1, Verbatim, navigationFeatures),
			],
			'{a: b}',
			'C b',
		),
		[
			[0, 4, 0, 1, SpanMapKind.Atom, 0],
			[4, 1, 2, 1, SpanMapKind.Verbatim, navigationFeatures],
			[5, 1, 0, 1, SpanMapKind.Atom, 0],
		],
	);
});

test('fills around segments inside an atom without language features', () => {
	assert.deepStrictEqual(
		toSpanMappings(
			[
				seg(0, 6, 0, 1, Atom, 0),
				seg(4, 1, 2, 1, Verbatim, navigationFeatures),
			],
			'{a: b}',
			'C b',
			false,
		),
		[
			[0, 4, 0, 1, SpanMapKind.Atom, 0],
			[4, 1, 2, 1, SpanMapKind.Verbatim, 0],
			[5, 1, 0, 1, SpanMapKind.Atom, 0],
		],
	);
});

test('keeps atoms with equal texts as atoms', () => {
	// generated: {a: a}   original: {a}
	assert.deepStrictEqual(
		toSpanMappings(
			[
				seg(1, 1, 1, 1, Atom, navigationFeatures),
				seg(4, 1, 1, 1, Atom, navigationFeatures),
			],
			'{a: a}',
			'{a}',
		),
		[
			[1, 1, 1, 1, SpanMapKind.Atom, navigationFeatures],
			[4, 1, 1, 1, SpanMapKind.Atom, navigationFeatures],
		],
	);
});

test('keeps a verbatim section whole around a copy of its content', () => {
	// generated: f(x); x   (`x` copied from the section at 2..3 to 6..7)
	// original:  f(x);
	assert.deepStrictEqual(
		toSpanMappings(
			[
				seg(0, 5, 0, 5, Verbatim, navigationFeatures),
				seg(6, 1, 2, 1, Verbatim, navigationFeatures | completionFeatures),
			],
			'f(x); x',
			'f(x);',
		),
		[
			[0, 5, 0, 5, SpanMapKind.Verbatim, navigationFeatures],
			[6, 1, 2, 1, SpanMapKind.Verbatim, navigationFeatures | completionFeatures],
		],
	);
});

test('ends each text that is completed with an empty mapping that serves no feature', () => {
	const { Completion, Hover } = SpanMapFeature;
	const all = Completion | Hover;
	const places: Record<string, [SpanMapping[], SpanMapping[]]> = {
		'before generated code': [
			[[0, 3, 0, 3, Verbatim, all], [5, 1, 3, 1, Verbatim, all]],
			[[0, 3, 0, 3, Verbatim, all], [3, 0, 3, 0, Verbatim, 0], [5, 1, 3, 1, Verbatim, all], [6, 0, 4, 0, Verbatim, 0]],
		],
		'not where another text begins': [
			[[0, 3, 0, 3, Verbatim, all], [3, 1, 5, 1, Verbatim, Hover]],
			[[0, 3, 0, 3, Verbatim, all], [3, 1, 5, 1, Verbatim, Hover]],
		],
		'not where it is no completion': [
			[[0, 3, 0, 3, Verbatim, Hover], [5, 1, 3, 1, Atom, all]],
			[[0, 3, 0, 3, Verbatim, Hover], [5, 1, 3, 1, Atom, all]],
		],
		'before what fills the range': [
			[[0, 3, 0, 3, Verbatim, all], [3, 4, 0, 6, Atom, 0]],
			[[0, 3, 0, 3, Verbatim, all], [3, 0, 3, 0, Verbatim, 0], [4, 3, 0, 6, Atom, 0]],
		],
		'in place of what fills one char': [
			[[0, 3, 0, 3, Verbatim, all], [3, 1, 0, 6, Atom, 0]],
			[[0, 3, 0, 3, Verbatim, all], [3, 0, 3, 0, Verbatim, 0]],
		],
		'in the first copy, which TypeScript completes in': [
			[[0, 3, 0, 3, Verbatim, all], [5, 3, 0, 3, Verbatim, all], [9, 1, 2, 1, Verbatim, all]],
			[
				[0, 3, 0, 3, Verbatim, all],
				[3, 0, 3, 0, Verbatim, 0],
				[5, 3, 0, 3, Verbatim, all],
				[9, 1, 2, 1, Verbatim, all],
			],
		],
		'in each copy at the start of a line, where an import is written': [
			[[0, 6, 0, 6, Verbatim, all], [8, 5, 0, 5, Verbatim, all], [14, 1, 5, 1, Verbatim, all]],
			[
				[0, 6, 0, 6, Verbatim, all],
				[6, 0, 6, 0, Verbatim, 0],
				[8, 5, 0, 5, Verbatim, all],
				[13, 0, 5, 0, Verbatim, 0],
				[14, 1, 5, 1, Verbatim, all],
			],
		],
	};
	for (const [name, [mappings, expected]] of Object.entries(places)) {
		assert.deepStrictEqual(addTextEnds(mappings, 'abcd\nf'), expected, name);
	}
});
