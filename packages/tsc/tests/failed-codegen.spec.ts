import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runTsc } from './utils.ts';

test(`a file whose virtual code failed to generate fails the run`, () => {
	const { output, exitCode } = runTsc('tsc/_failed_#6456');

	assert.notStrictEqual(exitCode, 0);
	assert.strictEqual(
		output.some(line => line.includes(`main.vue(1,1)`) && line.includes(`does not write the tag 'component'`)),
		true,
		output.join('\n'),
	);
});
