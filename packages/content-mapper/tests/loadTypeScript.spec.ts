import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { loadTypeScript, resolveTypeScriptModule } from '../typescript.js';

const require = createRequire(import.meta.url);

const packageJsonPath = require.resolve('typescript/package.json');

test('resolves the modules of the TS 7.1 installation that a package.json names', () => {
	const packageDir = path.dirname(fs.realpathSync(packageJsonPath));
	for (const subpath of ['ast', 'sync', 'async'] as const) {
		assert.strictEqual(resolveTypeScriptModule(packageJsonPath, subpath).startsWith(packageDir + path.sep), true);
	}
});

test('parses with the TS 7.1 installation that a package.json names', () => {
	const ts = loadTypeScript(packageJsonPath);
	assert.strictEqual(loadTypeScript(packageJsonPath), ts);
	const sourceFile = ts.createSourceFile('/a.ts', 'const a = 1;', ts.ScriptTarget.Latest);
	assert.deepStrictEqual(sourceFile.statements.map(statement => ts.isVariableStatement(statement)), [true]);
});

test('releases the syntax trees of the last request once no other follows', async () => {
	setFlagsFromString('--expose-gc');
	const gc: () => void = runInNewContext('gc');
	const ts = loadTypeScript(packageJsonPath);
	const file = new WeakRef(ts.createSourceFile('/b.ts', 'const b = 1;', ts.ScriptTarget.Latest));
	await setTimeout(1500);
	gc();
	// not compared as a value: the message of the failure would print the whole tree
	assert.ok(!file.deref());
});
