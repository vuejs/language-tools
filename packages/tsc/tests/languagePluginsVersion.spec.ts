import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as ts from 'typescript';
import { expect, test } from 'vitest';
import { getLanguagePluginsVersion } from '..';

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

	expect(version.startsWith(require('../package.json').version + ':')).toBe(true);
	expect(getVersion('moved', options)).toBe(version);
	expect(getVersion('option-changed', { ...options, checkUnknownComponents: true })).not.toBe(version);
	expect(getVersion('plugin-removed', { ...options, plugins: [] })).not.toBe(version);

	fs.rmSync(root, { recursive: true, force: true });
});
