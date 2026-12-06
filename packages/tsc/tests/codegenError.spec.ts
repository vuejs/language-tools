import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runTsc } from './utils.ts';

// #6456: a file whose code generation throws must fail the run with an error on that file,
// and keep the code the other plugins generated for it, without the failing plugin's partial output
test(`vue-tsc reports a code generation failure as an error on the file`, () => {
	const { output, exitCode } = runTsc('tscCodegenError');
	assert.deepStrictEqual(
		{ output: output.filter(line => line.includes('error TS')), exitCode },
		{
			output: [
				`test-workspace/tscCodegenError/failing.vue(1,1): error TS1360: Type '"[Vue] Failed to generate code in plugin ./plugin.cjs: plugin failed for this file"' does not satisfy the expected type 'never'.`,
				`test-workspace/tscCodegenError/failing.vue(2,7): error TS2322: Type 'string' is not assignable to type 'number'.`,
			],
			exitCode: 1,
		},
	);
});
