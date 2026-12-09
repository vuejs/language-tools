import { SpanMapKind } from '@volar/language-service';
import { type IR, type IRBlock, navigationFeatures } from '@vue/content-mapper';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildMappings } from '../lib/virtualCode/codeMappings.js';

// long enough for the offsets of the pieces below: a mapped piece is a range of its source
const content = ' '.repeat(50);
const file = { content } as IR;

test('maps each piece with a marker by itself', () => {
	assert.deepStrictEqual(
		buildMappings([
			'<template>\n',
			{ source: file, start: 20, end: 23, data: { features: navigationFeatures }, text: 'abc' },
			'\n\n',
			{ source: file, start: 40, end: 40, data: { features: 0 }, text: '' },
			{
				source: { name: 'template', offset: 0, content } as IRBlock,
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
