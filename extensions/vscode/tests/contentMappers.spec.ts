import assert from 'node:assert/strict';
import * as path from 'node:path';
import { test } from 'node:test';
import { createInferredContentMapperContributions, inferredContentMappers } from '../src/contentMappers.ts';

const extensionPath = path.resolve('/extension');

test('the bundled Content Mapper runs in the directory of the TypeScript package, which resolves from there', () => {
	const packageJsonPath = path.resolve('/typescript-extension/node_modules/typescript/package.json');
	const contributions = createInferredContentMapperContributions(extensionPath, '4.0.0', packageJsonPath);
	assert.strictEqual(contributions.length, inferredContentMappers.length);
	for (const { inferredProjectContribution: { manifest } } of contributions) {
		assert.strictEqual(manifest.cwd, path.dirname(packageJsonPath));
		assert.strictEqual(manifest.exec[1], path.join(extensionPath, 'dist', 'content-mapper-server.js'));
	}
});
