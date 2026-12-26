import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reactiveArray } from '../lib/ir/signals.js';

// `ir.styles`, `ir.customBlocks` and `ir.droppedScripts` are read as arrays by codegen plugins, also by their keys
test('a reactive array is read as an array by its keys', () => {
	const array = reactiveArray(() => [1, 2], item => () => item() * 10);

	assert.deepStrictEqual(Object.keys(array), ['0', '1']);
	assert.deepStrictEqual(Object.assign({}, array), { 0: 10, 1: 20 });
	assert.strictEqual(JSON.stringify(array), '[10,20]');
	assert.ok(Array.isArray(array));
});
