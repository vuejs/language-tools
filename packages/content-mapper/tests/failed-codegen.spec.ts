import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeCompilerOutput, runTsc } from './utils.ts';

function check(project: string) {
	const result = runTsc(['-p', `test-workspace/${project}/tsconfig.json`, '--runExternalCode', '--pretty', 'false']);
	return { output: normalizeCompilerOutput(result).split('\n'), exitCode: result.status };
}

// The content mapper throws to TypeScript for a file whose code it fails to generate; TypeScript reports only that the
// transform failed, without the reason, and stops using the mapper after five such files (#6456).
const throwsToTypeScript = 'the content mapper throws to TypeScript for a failed code generation (#6456)';

test(`a file whose virtual code failed to generate fails the run`, { expectFailure: throwsToTypeScript }, () => {
	const { output, exitCode } = check('tsc/_failed_#6456');

	assert.notStrictEqual(exitCode, 0);
	assert.strictEqual(
		output.some(line => line.includes(`main.vue(1,1)`) && line.includes(`does not write the tag 'component'`)),
		true,
		output.join('\n'),
	);
});

test(`a plugin that throws after writing part of its code leaves none of it`, {
	expectFailure: throwsToTypeScript,
}, () => {
	// the plugin writes `// @ts-nocheck` and throws: left in place, that would hide the failure and the file's errors
	const { output, exitCode } = check('tscCodegenError');

	assert.deepStrictEqual(
		{ output: output.filter(line => line.includes('error TS')), exitCode },
		{
			output: [
				`test-workspace/tscCodegenError/failing.vue(1,1): error TS1360: Type '"[Vue] Failed to generate the virtual code: plugin failed for this file"' does not satisfy the expected type 'never'.`,
				`test-workspace/tscCodegenError/failing.vue(2,7): error TS2322: Type 'string' is not assignable to type 'number'.`,
			],
			// TypeScript 7 exits with 2 for errors in a project without emit
			exitCode: 2,
		},
	);
});
