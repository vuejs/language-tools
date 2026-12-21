import { SpanMapFeature, SpanMapKind } from '@volar/language-service';
import { allFeatures, type IR, type IRBlock, navigationFeatures } from '@vue/content-mapper';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildMappings } from '../lib/virtualCode/codeMappings.js';

// long enough for the offsets of the pieces below: a mapped piece is a range of its source
const content = 'abc'.padStart(23).padEnd(50);
const template = { name: 'template', offset: 0, content } as IRBlock;
const file = { content, template, styles: [], customBlocks: [], droppedScripts: [] } as unknown as IR;

test('maps each piece with a marker by itself', () => {
	assert.deepStrictEqual(
		buildMappings(file, [
			'<template>\n',
			{ source: file, start: 20, end: 23, data: { features: navigationFeatures }, text: 'abc' },
			'\n\n',
			{ source: file, start: 40, end: 40, data: { features: 0 }, text: '' },
			{
				source: template,
				start: 5,
				end: 7,
				data: { features: 0, kind: SpanMapKind.Atom },
				text: 'de',
			},
		]),
		[
			{
				virtualStart: 11,
				virtualEnd: 14,
				originalStart: 20,
				originalEnd: 23,
				kind: SpanMapKind.Verbatim,
				features: navigationFeatures,
			},
			{ virtualStart: 16, virtualEnd: 16, originalStart: 40, originalEnd: 40, kind: SpanMapKind.Verbatim, features: 0 },
			{ virtualStart: 16, virtualEnd: 18, originalStart: 5, originalEnd: 7, kind: SpanMapKind.Atom, features: 0 },
		],
	);
});

test('maps the parts of a block that the format blanked by none but its selections', () => {
	const page: IRBlock = {
		name: 'template',
		lang: 'html',
		offset: 10,
		content: 'a   b  c',
		blanks: [{ start: 1, end: 4 }, { start: 5, end: 6 }],
		element: undefined,
	};
	const ir = {
		content: '0123456789a...b..c',
		template: page,
		styles: [],
		customBlocks: [],
		droppedScripts: [],
	} as unknown as IR;
	const map = (start: number, end: number) =>
		buildMappings(ir, ['(', { source: page, start, end, data: { features: allFeatures } }, ')'])
			.map(({ virtualStart, virtualEnd, originalStart, originalEnd, kind, features }) => {
				assert.deepStrictEqual([virtualStart + 9 + start, virtualEnd + 9 + start], [originalStart, originalEnd]);
				assert.ok(features === allFeatures || features === SpanMapFeature.SelectionRanges);
				return [originalStart, originalEnd, kind === SpanMapKind.Verbatim, features === allFeatures];
			});

	assert.deepStrictEqual(map(0, 8), [
		[10, 11, true, true],
		[11, 14, false, false],
		[14, 15, true, true],
		[15, 16, false, false],
		[16, 18, true, true],
	]);
	// a piece that starts and ends in blanks
	assert.deepStrictEqual(map(2, 6), [[12, 14, false, false], [14, 15, true, true], [15, 16, false, false]]);
	// one without any
	assert.deepStrictEqual(map(6, 8), [[16, 18, true, true]]);
});
