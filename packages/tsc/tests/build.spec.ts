import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runTsc } from './utils.ts';

test(`vue-tsc --build`, () => {
	assert.doesNotThrow(() => runTsc('tscBuild'));
});
