import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from '../lib/utils/parseSfc.js';

// @vue/compiler-dom throws on some directive names (`v-.a`) instead of reporting an error
test('a parser exception is a parse error of the file', () => {
	const result = parse(`<script setup lang="ts">\nconst a = 1;\n</script>\n<template><div v-.a="a" /></template>\n`);
	assert.ok(result.errors.length);
});
