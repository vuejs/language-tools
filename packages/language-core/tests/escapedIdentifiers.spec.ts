import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import {
	createSourceScript,
	createVueLanguagePlugin,
	forEachEmbeddedCode,
	getDefaultCompilerOptions,
	parseScriptSetupRanges,
} from '../index.js';

// `co\u{6c}or` and `color` are the same name in JavaScript, so a file has the same code with either, but for the spelling.

function generate(source: string) {
	const root = createSourceScript(
		[createVueLanguagePlugin(ts, {}, getDefaultCompilerOptions())],
		{ id: '/Comp.vue', fileName: '/Comp.vue', snapshot: ts.ScriptSnapshot.fromString(source) },
	)!.generated!.root;
	return [...forEachEmbeddedCode(root)].find(code => code.id === 'script_ts')!;
}

function decode(code: string) {
	return code.replace(/\\u\{(\w+)\}/g, (_, digits) => String.fromCodePoint(parseInt(digits, 16)));
}

const setup = (script: string, template: string) =>
	`<script setup lang="ts">\n${script}\n</script>\n\n<template>\n${template}\n</template>\n`;

const cases: Record<string, string> = {
	'a variable': setup(
		String.raw`const co\u{6c}or = ref(''); let s\u{69}ze = 1; const { \u{61}, ...\u{62} } = use();`,
		`{{ color }} {{ size }} {{ a }} {{ b }}`,
	),
	'a function, a class and an enum': setup(
		String.raw`function p\u{61}int() {} class T\u{61}g {} enum K\u{69}nd { A }`,
		`{{ paint() }} {{ new Tag() }} {{ Kind.A }}`,
	),
	'an import': setup(
		String.raw`import t\u{69}nt, { a as sh\u{61}de } from './a'; import * as p\u{61}lette from './b';`,
		`{{ tint }} {{ shade }} {{ palette.a }}`,
	),
	'an imported component': setup(
		String.raw`import Ch\u{69}ld from './Child.vue'; import { d\u{65}fault as Other } from './Other.vue';`
			+ String.raw` import Third from './Third.v\u{75}e';`,
		`<Child /><Other /><Third />`,
	),
	'the macros': setup(
		String.raw`const pr\u{6f}ps = withDef\u{61}ults(definePr\u{6f}ps<{ a?: string }>(), { a: '' });
const em\u{69}t = defineEm\u{69}ts<{ a: [] }>();
const sl\u{6f}ts = defineSl\u{6f}ts<{ a(): any }>();
defineExp\u{6f}se({ a: 1 });
defineOpt\u{69}ons({ inher\u{69}tAttrs: false, n\u{61}me: 'Foo' });`,
		`{{ props.a }} <a @click="emit('a')" /> {{ slots.a }}`,
	),
	'the options of a model': setup(
		String.raw`const m\u{6f}del = defineM\u{6f}del({ t\u{79}pe: Number, requ\u{69}red: true });
defineModel('b', { def\u{61}ult: 1 }); defineModel('c', { type: Number, g\u{65}t: v => v });`,
		`{{ model }}`,
	),
	'the composables': setup(
		String.raw`const \u{61}ttrs = useAttr\u{73}(); useSl\u{6f}ts(); useCssM\u{6f}dule();
const f\u{69}eld = useTemplateR\u{65}f('field');`,
		`<input ref="field" :value="field"> {{ attrs }}`,
	),
	'a destructured prop': setup(
		String
			.raw`const { c\u{6f}lor, size: s\u{69}ze, ...r\u{65}st } = defineProps<{ color: string; size: string; a: string }>();`,
		`{{ color }} {{ size }} {{ rest.a }}`,
	),
	'the options of a component': String.raw`<script lang="ts">
export default { n\u{61}me: 'F\u{6f}o', inher\u{69}tAttrs: false, d\u{69}rectives: { f\u{6f}cus: {} }, comp\u{6f}nents: {} };
</script>

<template><input v-focus><Foo /></template>
`,
	'a reference in the template': setup(
		`const color = ref(''); const paint = () => {}; class Tag {} let props: any; const field = useTemplateRef('field');`,
		String
			.raw`{{ co\u{6c}or }} {{ { c\u{6f}lor } }} {{ p\u{61}int() }} {{ new T\u{61}g() }} {{ {} as typeof c\u{6f}lor }}
<a v-if="c\u{6f}lor" @click="c\u{6f}lor = pr\u{6f}ps; ({ c\u{6f}lor } = props)" /> {{ f\u{69}eld }} {{ $sl\u{6f}ts }} {{ \u{4d}ath.max() }} {{ m\u{69}ssing }}`,
	),
	'a variable of the template': setup(
		`const color = ref(''); const tags = [''];`,
		String.raw`<a v-for="c\u{6f}lor in tags">{{ color }}</a> <a v-for="color in tags">{{ c\u{6f}lor }}</a>
<Child v-slot="{ c\u{6f}lor }">{{ color }}</Child> <Child v-slot="{ color }">{{ c\u{6f}lor }}</Child>
<a v-if="color"><b v-for="c\u{6f}lor in tags" @click="() => color" /></a>`,
	),
	'a variable of an expression': setup(
		`const color = ref(''); const tags = [''];`,
		String.raw`{{ tags.map(c\u{6f}lor => color) }} {{ tags.map(function c\u{6f}lor() { return color }) }}
<a @click="() => { f(); function f() { return color } const c\u{6f}lor = 1; }" />
<a @click="() => { color(); function c\u{6f}lor() {} }" /> <a @click="() => { class c\u{6f}lor {} new color(); }" />
<a @click="() => { enum c\u{6f}lor {} color; }" /> {{ class c\u{6f}lor { a = color } }}
<a @click="() => { for (const c\u{6f}lor of tags) color; }" /> <a @click="() => { for (let c\u{6f}lor = 1;;) color; }" />`,
	),
};

for (const [title, source] of Object.entries(cases)) {
	test(`${title} that is written with escapes has the same code`, () => {
		assert.notStrictEqual(decode(source), source);
		assert.strictEqual(decode(generate(source).text), generate(decode(source)).text);
	});
}

test('a name with escapes is mapped as it is written', () => {
	const name = String.raw`co\u{6c}or`;
	const source = setup(`const color = ref('');`, `{{ ${name} }} {{ { ${name} } }} {{ ${name}.length }}`);
	const { text, mappings } = generate(source);
	for (const { index } of source.matchAll(/co\\u\{6c\}or/g)) {
		const targets = mappings!.flatMap(({ sourceOffsets, generatedOffsets, lengths, data }) =>
			sourceOffsets.flatMap((offset, i) =>
				offset === index && data.navigation ? [[generatedOffsets[i]!, lengths[i]!]] : []
			)
		);
		assert.ok(targets.length);
		for (const [offset, length] of targets) {
			assert.strictEqual(text.substr(offset!, length!), name);
		}
	}
});

test('the ranges of script setup have the names without escapes', () => {
	const { bindings, defineProps, useTemplateRef, defineModel, defineOptions } = parseScriptSetupRanges(
		ts,
		ts.createSourceFile(
			'/a.ts',
			String.raw`const { c\u006flor, ...r\u0065st } = definePr\u006fps<{ color: string }>();
const f\u0069eld = useTemplateRef('field');
defineModel({ requ\u0069red: true });
defineOptions({ inherit\u0041ttrs: false });`,
			ts.ScriptTarget.Latest,
		),
		getDefaultCompilerOptions(),
	);
	assert.deepStrictEqual([...bindings.keys()], ['color', 'rest', 'field']);
	assert.deepStrictEqual([...defineProps!.destructured!.keys()], ['color']);
	assert.strictEqual(defineProps!.destructuredRest, 'rest');
	assert.strictEqual(useTemplateRef[0]!.name, 'field');
	assert.strictEqual(defineModel[0]!.required, true);
	assert.strictEqual(defineOptions!.inheritAttrs, 'false');
});
