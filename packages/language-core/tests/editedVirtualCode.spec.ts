import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import { createVueLanguagePlugin, getDefaultCompilerOptions, type VueLanguagePlugin } from '../index.js';

// A stand-in for the pug plugin, which gives another AST for the same text.
const upperCasePlugin: VueLanguagePlugin = ({ modules: { '@vue/compiler-dom': CompilerDOM } }) => ({
	version: 2.2,
	compileSFCTemplate(lang, template, options) {
		if (lang === 'upper') {
			return CompilerDOM.compile(template.replace('{{ a }}', '{{ A }}'), options);
		}
	},
});

const plugin = createVueLanguagePlugin<string>(
	ts,
	{},
	{ ...getDefaultCompilerOptions(), plugins: [upperCasePlugin] },
	id => id,
);
let files = 0;

function open(text: string) {
	return plugin.createVirtualCode!(`/${files++}.vue`, 'vue', ts.ScriptSnapshot.fromString(text), {} as never)!;
}

function read(code: ReturnType<typeof open>) {
	const { snapshot } = plugin.typescript!.getServiceScript(code)!.code;
	const { template, script, scriptSetup, styles } = code.ir;
	return {
		script: snapshot.getText(0, snapshot.getLength()),
		blocks: [template, script, scriptSetup, ...styles].map(block => block && [block.name, block.start, block.end]),
	};
}

for (
	const [name, before, after] of [
		['the tag of a block', '<style>\n.a {}\n</style>\n', '<style>\n.a {}\n</style >\n'],
		['the language of the template', '<template>{{ a }}</template>\n', '<template lang="upper">{{ a }}</template>\n'],
		[
			'the order in which the template reads the refs',
			'<script setup>\nconst a = ref(), b = ref();\n</script>\n<template>{{ a }}{{ b }}</template>\n',
			'<script setup>\nconst a = ref(), b = ref();\n</script>\n<template>{{ b }}{{ a }}</template>\n',
		],
		[
			'a ref that the template narrows now',
			'<script setup>\nconst a = ref(), b = ref();\n</script>\n<template>{{ a.x }}{{ b }}</template>\n',
			'<script setup>\nconst a = ref(), b = ref();\n</script>\n<template>{{ a.x }}{{ b.x }}</template>\n',
		],
		[
			'a ref that the template does not narrow any more',
			'<script setup>\nconst a = ref(), b = ref();\n</script>\n<template>{{ a.x }}{{ b.x }}</template>\n',
			'<script setup>\nconst a = ref(), b = ref();\n</script>\n<template>{{ a }}{{ b.x }}</template>\n',
		],
	] as const
) {
	test(`gives the same after an edit of only ${name} as for a file opened with that text`, () => {
		const code = open(before);
		assert.notDeepStrictEqual(read(code), read(open(after)));
		plugin.updateVirtualCode!('', code, ts.ScriptSnapshot.fromString(after), {} as never);
		assert.deepStrictEqual(read(code), read(open(after)));
	});
}
