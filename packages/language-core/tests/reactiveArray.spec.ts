import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reactiveArray } from '../lib/utils/signals.js';

// `ir.styles` and `ir.customBlocks` are read as arrays by language plugins, also by their keys
test('a reactive array is read as an array by its keys', () => {
	const array = reactiveArray(() => [1, 2], item => () => item() * 10);

	assert.deepStrictEqual(Object.keys(array), ['0', '1']);
	assert.deepStrictEqual(Object.assign({}, array), { 0: 10, 1: 20 });
	assert.strictEqual(JSON.stringify(array), '[10,20]');
	assert.ok(Array.isArray(array));
});
