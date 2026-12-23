import * as CompilerDOM from '@vue/compiler-dom';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import {
	createVueLanguagePlugin,
	forEachEmbeddedCode,
	getDefaultCompilerOptions,
	type VueLanguagePlugin,
	type VueLanguagePluginReturn,
	type VueVirtualCode,
} from '../index.js';
import vueTemplateHtml from '../lib/plugins/vue-template-html.js';
import { compileTemplate } from '../lib/template/compile.js';
import { updateTemplate } from '../lib/template/update.js';

const templates = {
	attributes:
		`<div :id="a" :class='{ b: c }' title="d" @click="e = !e" @keyup.enter.stop="f($event)" :[g]="h" :i.prop="j">
	<p v-if="a && b" :key="a">{{ a }} b {{ c.d }}</p>
	<!-- a -->
	<p v-else-if='c' :key="b">{{ a
		+ b }}</p><p v-else>c</p>
	<input v-model.trim="a" :value=b :c><br>
</div>
`,
	components: `<Comp v-for="(a, b) in c" :key="a.id" v-model:f.trim="g" v-h:i.j="k">
	<template v-if="d" #l="{ m }">{{ m }}{{ a }} n &amp; o</template>
	<template v-for="p in d" #[p]><slot name="q" v-bind="r" :s /></template>
</Comp>
<textarea>{{ a }}</textarea><pre v-pre :a="b">{{ a }}</pre>
<component :is="a" v-text="b" /><Comp #default="{ d, e = 1 }">{{ d &lt; b }}{{ e }}</Comp>`,
};

// What ends, opens or decodes something in one of the places of an expression, and what does not.
const fragments =
	'a|b| |\n|\r\n|"|\'|`|}|{|}}|{{|(|)|[|]|,|;|.|=|<|>|/|&|&lt;|&amp|&&| in | of |=> 1|" b="|\' b=\'|<p>|</p>|-->|é|\u00A0|😀'
		.split('|');

function createRandom(seed: number) {
	return (count: number) => {
		seed = (seed * 1103515245 + 12345) & 0x7fffffff;
		return (seed >> 8) % count;
	};
}

let updates = 0;

const countUpdates: VueLanguagePlugin = ctx => {
	const plugin = vueTemplateHtml.default(ctx) as VueLanguagePluginReturn;
	return {
		...plugin,
		name: 'count-updates',
		order: -1,
		updateSFCTemplate(...args) {
			const result = plugin.updateSFCTemplate!(...args);
			updates += result ? 1 : 0;
			return result;
		},
	};
};

const createPlugin = (...plugins: VueLanguagePlugin[]) =>
	createVueLanguagePlugin<string>(ts, {}, { ...getDefaultCompilerOptions(), plugins }, id => id);

const plugin = createPlugin(countUpdates);
let files = 0;

function open(text: string, by = plugin, ext = 'vue') {
	const languageId = ext === 'md' ? 'markdown' : 'vue';
	return by.createVirtualCode!(`/${files++}.${ext}`, languageId, ts.ScriptSnapshot.fromString(text), {} as never)!;
}

function edit(code: VueVirtualCode, text: string, by = plugin) {
	by.updateVirtualCode!('', code, ts.ScriptSnapshot.fromString(text), {} as never);
}

/** All that a consumer can read of the template and of what is generated for it. */
function read(code: VueVirtualCode) {
	const { ast, errors, warnings } = code.ir.template ?? {};
	return {
		ast,
		errors: errors?.map(({ code, loc }) => [code, loc]),
		warnings: warnings?.map(({ code, loc }) => [code, loc]),
		codes: [...forEachEmbeddedCode(code)].map(({ id, snapshot, mappings }) => [
			id,
			// has the path of the file, or of the types from it
			snapshot.getText(0, snapshot.getLength()).replace(/^\/\/\/ <reference .*$/gm, ''),
			JSON.stringify(mappings, (_key, value) => typeof value === 'symbol' ? 'symbol' : value),
		]),
	};
}

const inSfc = (template: string) =>
	`<script setup lang="ts">\nconst a = 1 as any;\n</script>\n\n<template>\n${template}\n</template>\n`;

/** Opens the text without what is between the marks, puts it in, and compares with a file opened with it. */
function assertEdit(marked: string, { by = plugin, ext = 'vue' } = {}) {
	const [before, inserted, after] = marked.split('¦') as [string, string, string];
	const wrap = ext === 'md' ? (text: string) => text : inSfc;
	const code = open(wrap(before + after), by, ext);
	read(code);
	updates = 0;
	edit(code, wrap(before + inserted + after), by);
	const actual = read(code);
	const updated = updates > 0;
	assert.deepStrictEqual(actual, read(open(wrap(before + inserted + after), by, ext)), marked);

	// and back
	edit(code, wrap(before + after), by);
	assert.deepStrictEqual(read(code), read(open(wrap(before + after), by, ext)), `without the insertion: ${marked}`);
	return updated;
}

function compile(template: string) {
	const errors: unknown[] = [];
	let ast: CompilerDOM.RootNode | undefined;
	try {
		ast = compileTemplate(template, { onError: error => errors.push(error), onWarn: error => errors.push(error) });
	}
	catch (error) {
		// Vue's parser throws for some texts, such as `<p v-.a>`
		errors.push(error);
	}
	return { ast: ast!, errors };
}

for (const [name, template] of Object.entries(templates)) {
	test(`changes the tree of a template into the one of the new text, or not at all: ${name}`, () => {
		const random = createRandom(1);
		const { errors } = compile(template);
		assert.deepStrictEqual(errors, []);
		let updates = 0;
		for (let round = 0; round < 150; round++) {
			let text = template;
			let { ast } = compile(text);
			const edits: string[] = [];
			for (let i = 0; i < 10; i++) {
				let start = random(text.length);
				if (random(3)) {
					// in or next to the expression after it
					const match = /="|\{\{ /.exec(text.slice(start));
					start += match ? match.index + match[0].length + random(3) : 0;
				}
				const end = random(3) ? start : Math.min(start + random(6), text.length);
				const newText = fragments[random(2) ? random(2) : random(fragments.length)]!;
				edits.push(JSON.stringify([start, end, newText]));
				const message = `edits ${edits.join(' ')}`;
				const next = text.slice(0, start) + newText + text.slice(end);
				const compiled = compile(next);
				if (updateTemplate(ast, { start, end, newText })) {
					updates++;
					assert.deepStrictEqual({ ast, errors: [] }, compiled, message);
				}
				else {
					assert.deepStrictEqual(ast, compile(text).ast, `the old tree, ${message}`);
					if (compiled.errors.length) {
						break;
					}
					ast = compiled.ast;
				}
				text = next;
			}
		}
		// the comparison says little if nearly every edit compiles the template anew
		assert.ok(updates > 100, `only ${updates} updates`);
	});
}

for (
	const template of [
		'<p :title="a¦x¦"></p><p :b="c" d="e">f {{ g }}</p>',
		`<p :title='a¦ + "b"¦' />`,
		'<p :title="¦a. ¦b">{{ c }}</p>',
		'<p @click="a¦; b¦" />',
		'<p v-if="a¦x¦" /><p v-else-if="b">{{ c }}</p>',
		'<p v-if="a" /><p v-else-if="b¦x¦">{{ c }}</p>',
		'<Comp v-slot="{ a¦, b¦ }">{{ a }}</Comp>',
		'<p v-for="a in b"><i :c="a¦.d¦" />{{ a }}</p>',
		'<p>{{ a¦x¦ }}</p><Comp :b /><Comp v-model.c.d="e" @f.stop="g" />',
		'<p>{{ a¦\n\t+ b¦ }} c {{ d }}</p><p :e="f" /> {{ g }}\n<p :h="i" />',
		'<textarea>{{ a¦x¦ }}</textarea>',
	]
) {
	test(`updates the template for an edit that changes only an expression: ${template}`, () => {
		assert.ok(assertEdit(template));
	});
}

for (
	const template of [
		// ends the value or the interpolation
		'<p :title="a¦"¦.b"></p>',
		'<p :title="a¦" :id="¦.b"></p>',
		`<p v-if='a¦'¦.b'></p>`,
		'<p @click="a¦"¦.b"></p>',
		'<p :title=a¦ ¦b></p>',
		'<p :title=a¦>¦b></p>',
		'<p>{{a¦}¦}}</p>',
		'<p>{{ a¦ }} {{ ¦b }}</p>',
		// is not the text of the node, or is not at the place of the text
		'<p>{{ a¦ ¦ }}</p>',
		'<p>{{ a ¦&¦lt; b }}</p>',
		'<p :title="a &lt¦;¦ b"></p>',
		'<p :title="&quot;a¦b¦&quot;"></p>',
		// gives other aliases
		'<p v-for="a¦ in c¦ in list">{{ a }}</p>',
		'<p v-for="(a¦, b¦) in list">{{ a }}</p>',
		// is an argument
		'<Comp :a¦b¦ />',
		'<Comp :a¦-b¦="c" />',
		'<p :[a¦]¦]="b"></p>',
		'<p @[a¦b¦]="c"></p>',
		'<Comp #[a¦b¦]="c" />',
		// is an error, or is none any more
		'<Comp v-model="a¦ + b¦"></Comp>',
		'<p v-if="a" :key="b"></p><p v-else :key="b¦c¦"></p>',
		'<p v-if="¦a¦"></p>',
		'<p :title="¦a¦"></p>',
	]
) {
	test(`gives the same after an edit of a template as for a file opened with that text: ${template}`, () => {
		assertEdit(template);
	});
}

test('gives the same after an edit in a Markdown page, where code is not a part of the template', () => {
	assertEdit('{{ a¦x¦ }}\n\nsome `code {{ b }}` here\n', { ext: 'md' });
	assertEdit('{{ a¦ + `x¦ }}\n\nsome `code {{ b }}` here `{{ c }}`\n', { ext: 'md' });
});

test('gives the same after an edit of the script and the template at once', () => {
	const before = inSfc('<p>{{ a }}</p>');
	const after = before.replace('const a = 1', 'const a = 1, b = 2').replace('{{ a }}', '{{ a.c }}');
	const code = open(before);
	read(code);
	edit(code, after);
	assert.deepStrictEqual(read(code), read(open(after)));
});

test('gives the same after an edit with a plugin that has its own rules for the text of an expression', () => {
	const upperCase: VueLanguagePlugin = () => ({
		version: 2.2,
		resolveTemplateCompilerOptions: options => ({
			...options,
			nodeTransforms: [node => {
				if (node.type === CompilerDOM.NodeTypes.INTERPOLATION) {
					(node.content as CompilerDOM.SimpleExpressionNode).content = node.content.loc.source.toUpperCase();
				}
			}],
		}),
	});
	const delimiters: VueLanguagePlugin = () => ({
		version: 2.2,
		resolveTemplateCompilerOptions: options => ({ ...options, delimiters: ['{{', '%'] }),
	});
	assertEdit('<p>{{ a¦b¦ }}</p>', { by: createPlugin(upperCase) });
	assertEdit('<p>{{ a¦ % b¦ %</p>', { by: createPlugin(delimiters) });
});
