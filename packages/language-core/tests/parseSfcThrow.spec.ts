import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from '../lib/utils/parseSfc.js';

// @vue/compiler-dom throws on some directive names (`v-.a`) instead of reporting an error. The element is at the root:
// a throw inside `<template>` leaves the module's parser inside a `<pre>` for every later parse of the process.
test('a parser exception is a parse error of the file', () => {
	const result = parse(`<script setup lang="ts">\nconst a = 1;\n</script>\n<div v-.a="a" />\n`);
	assert.ok(result.errors.length);
});
