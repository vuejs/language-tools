import * as path from 'node:path';
import { test } from 'node:test';
import { normalizeCompilerOutput, repositoryRoot, runTsc } from './utils.ts';

const configFileNames = [
	'test-workspace/content-mapper/tsconfig.json',
	'test-workspace/content-mapper-options/tsconfig.json',
	'test-workspace/content-mapper-pug/tsconfig.json',
	'test-workspace/content-mapper-directives/tsconfig.json',
	'test-workspace/content-mapper-vitepress/tsconfig.json',
	'test-workspace/content-mapper-codegen/tsconfig.json',
];

test('content mapper fixtures', t => {
	for (const configFileName of configFileNames) {
		const result = runTsc([
			'-p',
			path.join(repositoryRoot, configFileName),
			'--runExternalCode',
			'--pretty',
			'false',
		]);
		// recorded in fixtures.spec.ts.snapshot (`--test-update-snapshots` rewrites it), in the order of `configFileNames`
		t.assert.snapshot(normalizeCompilerOutput(result));
	}
});
