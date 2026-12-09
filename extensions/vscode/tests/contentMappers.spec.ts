import assert from 'node:assert/strict';
import * as path from 'node:path';
import { test } from 'node:test';
import { createInferredContentMapperContributions, inferredContentMappers } from '../src/contentMappers.ts';

const extensionPath = path.resolve('/extension');

test('the bundled Content Mapper runs in the first workspace folder, which TS 7.1 resolves from', () => {
	const folders = [path.resolve('/workspace/a'), path.resolve('/workspace/b')];
	const contributions = createInferredContentMapperContributions(extensionPath, '4.0.0', folders);
	assert.strictEqual(contributions.length, inferredContentMappers.length);
	for (const { inferredProjectContribution: { manifest } } of contributions) {
		assert.strictEqual(manifest.cwd, folders[0]);
		assert.strictEqual(manifest.exec[1], path.join(extensionPath, 'dist', 'content-mapper-server.js'));
	}
});

test('no Content Mapper is contributed for inferred projects without a workspace folder', () => {
	assert.deepStrictEqual(createInferredContentMapperContributions(extensionPath, '4.0.0', []), []);
});
