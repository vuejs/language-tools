import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import * as ts from 'typescript';
import { getLanguagePluginsVersion } from '../index.js';

const require = createRequire(import.meta.url);
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vue-tsc-version-'));

function getVersion(dir: string, vueCompilerOptions: object) {
	const projectDir = path.join(root, dir, 'project');
	fs.mkdirSync(projectDir, { recursive: true });
	fs.writeFileSync(path.join(projectDir, 'plugin.js'), 'module.exports = () => ({ version: 2.2 });');
	const configFilePath = path.join(projectDir, 'tsconfig.json').replace(/\\/g, '/');
	fs.writeFileSync(configFilePath, JSON.stringify({ vueCompilerOptions }));
	return getLanguagePluginsVersion(ts, { configFilePath });
}

test('build info version follows vue-tsc and vueCompilerOptions, not the project location', () => {
	const options = { typesRoot: './types', plugins: ['./plugin.js'] };
	const version = getVersion('a', options);

	assert.strictEqual(version.startsWith(require('../package.json').version + ':'), true);
	assert.strictEqual(getVersion('moved', options), version);
	assert.notStrictEqual(getVersion('option-changed', { ...options, checkUnknownComponents: true }), version);
	assert.notStrictEqual(getVersion('plugin-removed', { ...options, plugins: [] }), version);

	fs.rmSync(root, { recursive: true, force: true });
});
