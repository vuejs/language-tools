import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import {
	createSourceScript,
	createVueLanguagePlugin,
	type DefineOptions,
	forEachEmbeddedCode,
	getDefaultCompilerOptions,
	parseScriptSetupRanges,
} from '../index.js';

function generate(setup: string, options = getDefaultCompilerOptions(), script = '') {
	const source = (script ? `<script lang="ts">${script}</script>` : '')
		+ `<script setup lang="ts">${setup}</script>`;
	const root = createSourceScript([createVueLanguagePlugin(ts, {}, options)], {
		id: '/Comp.vue',
		fileName: '/Comp.vue',
		snapshot: ts.ScriptSnapshot.fromString(source),
	})!.generated!.root;
	return [...forEachEmbeddedCode(root)].find(code => code.id === 'script_ts')!.text;
}

test('defineOptions unwraps the options and their values', () => {
	const source = `setOptions(({
		name: ('Self' as const),
		inheritAttrs: (false satisfies boolean),
	} as const) satisfies ComponentOptions)`;
	const options = getDefaultCompilerOptions();
	options.macros.defineOptions = ['setOptions'];
	const file = ts.createSourceFile('/a.ts', source, ts.ScriptTarget.Latest);
	const { defineOptions } = parseScriptSetupRanges(ts, file, options);
	assert.ok(defineOptions?.exp);
	assert.strictEqual(source.slice(defineOptions.exp.start, defineOptions.exp.end), 'setOptions');
	assert.strictEqual(defineOptions.name, 'Self');
	assert.strictEqual(defineOptions.inheritAttrs, 'false');
});

test('defineOptions respects the order of properties that can override an option', () => {
	function parse(properties: string): DefineOptions {
		const source = `defineOptions(({ ${properties} } as const))`;
		const file = ts.createSourceFile('/a.ts', source, ts.ScriptTarget.Latest);
		const { defineOptions } = parseScriptSetupRanges(ts, file, getDefaultCompilerOptions());
		assert.ok(defineOptions?.exp);
		const { name, inheritAttrs } = defineOptions;
		return { name, inheritAttrs };
	}

	const values = `name: 'Self', inheritAttrs: false`;
	const unknown = { name: undefined, inheritAttrs: undefined };
	assert.deepStrictEqual(parse(`${values}, ...base`), unknown);
	assert.deepStrictEqual(parse(`${values}, [key]: 'Other'`), unknown);
	assert.deepStrictEqual(parse(`name: 'Self', name`), unknown);
	assert.deepStrictEqual(parse(`${values}, name: other`), { name: undefined, inheritAttrs: 'false' });
	assert.deepStrictEqual(parse(`${values}, inheritAttrs`), { name: 'Self', inheritAttrs: undefined });
	assert.deepStrictEqual(parse(`...base, ${values}`), { name: 'Self', inheritAttrs: 'false' });
});

test('a defineOptions alias is bound to the Vue macro', () => {
	const options = getDefaultCompilerOptions();
	options.macros.defineOptions = ['setOptions'];
	assert.match(generate('setOptions(sharedOptions)', options), /defineOptions: setOptions/);
});

const binding = /const \{ defineOptions\b/;

test('defineOptions reuses value bindings from <script>', () => {
	const options = getDefaultCompilerOptions();
	options.macros.defineOptions.push('setOptions');
	assert.doesNotMatch(generate('defineOptions()', options, `import { defineOptions } from 'vue';`), binding);
	assert.doesNotMatch(generate('defineOptions()', options, 'const defineOptions = () => {};'), binding);
	assert.doesNotMatch(generate('setOptions()', options, `import { defineOptions as setOptions } from 'vue';`), binding);
	assert.match(generate('defineOptions()', options, `import type { defineOptions } from 'vue';`), binding);
});

test('defineOptions is only added for an unbound top-level call since Vue 3.3', () => {
	assert.match(generate('defineOptions(sharedOptions)'), binding);
	assert.match(generate(String.raw`defineOpt\u{69}ons()`), binding);
	assert.doesNotMatch(generate('const defineOptions = () => {}; defineOptions()'), binding);
	assert.doesNotMatch(generate(`import { defineOptions } from 'vue'; defineOptions()`), binding);
	assert.doesNotMatch(generate('function f() { defineOptions() }'), binding);
	assert.doesNotMatch(generate('defineOptions()', getDefaultCompilerOptions(3.2)), binding);
});
