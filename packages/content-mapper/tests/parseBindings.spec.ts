import assert from 'node:assert/strict';
import { it } from 'node:test';
import { getDefaultCompilerOptions } from '../lib/options/compilerOptions.js';
import type { BindingFlag } from '../lib/script/scriptBindings.js';
import { parseScriptRanges } from '../lib/script/scriptRanges.js';
import { parseScriptSetupRanges } from '../lib/script/scriptSetupRanges.js';
import { ts } from './typescript.ts';

it('binds imports the same way whatever they are imported from', () => {
	const sourceFile = ts.createSourceFile(
		'App.vue.ts',
		`import Foo from './Foo.vue';\nimport Doc from './Doc.vue.md';\nimport { default as Page } from './Page.html';`,
		ts.ScriptTarget.Latest,
	);
	for (
		const { bindings } of [
			parseScriptRanges(ts, sourceFile, getDefaultCompilerOptions()),
			parseScriptSetupRanges(ts, sourceFile, getDefaultCompilerOptions()),
		]
	) {
		assert.deepStrictEqual(Object.fromEntries(bindings), {
			Foo: (1 satisfies BindingFlag.Variable) | (4 satisfies BindingFlag.Import),
			Doc: (1 satisfies BindingFlag.Variable) | (4 satisfies BindingFlag.Import),
			Page: (1 satisfies BindingFlag.Variable) | (4 satisfies BindingFlag.Import),
		});
	}
});
