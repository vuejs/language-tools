import assert from 'node:assert/strict';
import { it } from 'node:test';
import { getDefaultCompilerOptions } from '../lib/options/compilerOptions.js';
import type { BindingFlag } from '../lib/script/scriptBindings.js';
import { parseScriptRanges } from '../lib/script/scriptRanges.js';
import { parseScriptSetupRanges } from '../lib/script/scriptSetupRanges.js';
import { ts } from './typescript.ts';

it('recognizes escaped macro names, result bindings and option keys', () => {
	const sourceFile = ts.createSourceFile(
		'App.vue.ts',
		String.raw`
const pr\u006fps = withDef\u0061ults(definePr\u006fps<{ x?: string }>(), { x: '' });
const el\u0065m = useTemplateRef('field');
const model = defineModel({ requ\u0069red: true, t\u0079pe: String });
defineOptions({ inherit\u0041ttrs: false });
`,
		ts.ScriptTarget.Latest,
	);
	const setup = parseScriptSetupRanges(ts, sourceFile, getDefaultCompilerOptions());
	assert.equal(setup.defineProps?.name, 'props');
	assert.equal(setup.useTemplateRef[0]?.name, 'elem');
	assert.equal(setup.defineModel[0]?.required, true);
	assert.ok(setup.defineModel[0]?.runtimeType);
	assert.equal(setup.defineOptions?.inheritAttrs, 'false');
});

it('leaves out an option of `defineModel` with a syntax error', () => {
	const sourceFile = ts.createSourceFile(
		'App.vue.ts',
		`defineModel({ type: String as , default: , required: true });`,
		ts.ScriptTarget.Latest,
	);
	const [model] = parseScriptSetupRanges(ts, sourceFile, getDefaultCompilerOptions()).defineModel;
	assert.equal(model?.runtimeType, undefined);
	assert.equal(model?.defaultValue, undefined);
	assert.equal(model?.required, true);
});

it('collects the local names of destructured props with escapes', () => {
	const sourceFile = ts.createSourceFile(
		'App.vue.ts',
		String.raw`const { c\u006flor, ...r\u0065st } = defineProps(['color', 'size']);`,
		ts.ScriptTarget.Latest,
	);
	const { defineProps } = parseScriptSetupRanges(ts, sourceFile, getDefaultCompilerOptions());
	assert.ok(defineProps?.destructured?.has('color'));
	assert.equal(defineProps?.destructuredRest, 'rest');
});

it('recognizes escaped composables and component options in a normal script', () => {
	const sourceFile = ts.createSourceFile(
		'App.vue.ts',
		String.raw`export default { inherit\u0041ttrs: false, setup() { return useSl\u006fts() } };`,
		ts.ScriptTarget.Latest,
	);
	const script = parseScriptRanges(ts, sourceFile, getDefaultCompilerOptions());
	assert.equal(script.exportDefault?.options?.inheritAttrs, 'false');
	assert.equal(script.usesSlots, true);
});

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
