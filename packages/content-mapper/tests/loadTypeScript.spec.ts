import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { loadTypeScript, resolveTypeScriptModule, resolveTypeScriptPackageJson } from '../typescript.js';

const require = createRequire(import.meta.url);

const packageJsonPath = require.resolve('typescript/package.json');

test('resolves the modules of the TS 7.1 installation that a package.json names', () => {
	const packageDir = path.dirname(fs.realpathSync(packageJsonPath));
	for (const subpath of ['ast', 'sync', 'async'] as const) {
		assert.strictEqual(resolveTypeScriptModule(packageJsonPath, subpath).startsWith(packageDir + path.sep), true);
	}
});

test('finds TS 7.1 installed as `@typescript/native` beside a `typescript` 6, and resolves its modules there', () => {
	const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vue-typescript-native-')));
	try {
		// TypeScript 6 has no `exports`, so no `typescript/ast`
		fs.mkdirSync(path.join(project, 'node_modules/typescript'), { recursive: true });
		fs.writeFileSync(
			path.join(project, 'node_modules/typescript/package.json'),
			JSON.stringify({ name: 'typescript', version: '6.0.3' }),
		);
		// npm installs the alias as a folder of that name, whose manifest keeps the name `typescript`
		const native = path.join(project, 'node_modules/@typescript/native');
		fs.mkdirSync(native, { recursive: true });
		const subpaths = ['ast', 'sync', 'async'] as const;
		fs.writeFileSync(
			path.join(native, 'package.json'),
			JSON.stringify({
				name: 'typescript',
				version: '7.1.2',
				exports: Object.fromEntries(subpaths.map(subpath => [`./${subpath}`, `./${subpath}.js`])),
			}),
		);
		for (const subpath of subpaths) {
			fs.writeFileSync(path.join(native, `${subpath}.js`), '');
		}

		const found = resolveTypeScriptPackageJson(project);
		assert.deepStrictEqual(
			[found, ...subpaths.map(subpath => resolveTypeScriptModule(found, subpath))],
			[path.join(native, 'package.json'), ...subpaths.map(subpath => path.join(native, `${subpath}.js`))],
		);
	}
	finally {
		fs.rmSync(project, { recursive: true, force: true });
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
