import type { VirtualCode } from '@volar/language-service';
import { getDefaultCompilerOptions, type VueCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { createVueLanguagePlugin, type VueVirtualCode } from '../index.js';

const createPlugin = (format: VueCompilerOptions['format']) =>
	createVueLanguagePlugin(loadTypeScript(), { ...getDefaultCompilerOptions(), format });
const plugins = { sfc: createPlugin('sfc'), vitepress: createPlugin('vitepress') };

const sources = {
	setup: `<script setup lang="ts" generic="T extends string">
import Comp from './Comp.vue';
defineProps<{ a: T }>();
const color = 'red';
</script>

<template>
	<Comp v-if="color" :title="a" class="foo bar" style="color: red" @click="color = a">{{ a.length }}</Comp>
	<slot name="x" :a="color" />
</template>

<style scoped lang="scss" module="m">
.foo { color: v-bind(color); .bar { margin: 0 } }
</style>
`,
	options: `<!-- @strictTemplates true -->
<template lang="pug">
div(style="color: red") {{ a }}
</template>

<script>
export default { data: () => ({ a: 1 }) };
</script>

<script setup>
const b = 1;
</script>

<style src="./a.css"></style>
<style>
@import './b.css';
.a {}
</style>

<i18n lang="json">
{ "a": "b" }
</i18n>
`,
};

// What closes or opens a block, an element, an attribute, a string, a comment or an expression.
const fragments =
	('</template>|<template>|</script>|</style |</STYLE>|<style scoped>.a{}</style>|<i18n>|</i18n>|<div>|</div>|'
		+ '<!--|-->|{{|}}|"|\'|<|>|/|{|}|(|)|:a="b"|v-for="x in y"|style="top: 0"|lang="ts"|pug|const z = 1;|&amp;|foo|a|.|=| |\n|\r\n')
		.split('|');

function createRandom(seed: number) {
	return (count: number) => {
		seed = (seed * 1103515245 + 12345) & 0x7fffffff;
		return (seed >> 8) % count;
	};
}

const generate = (text: string, old?: VueVirtualCode, plugin = plugins.sfc) =>
	plugin.createVirtualCode('/a.vue', text, old);

/** All that a consumer can read of a code, but for the plugins and options it was generated with. */
function read({ text, ir, scriptAnalysis, embeddedCodes, mappings }: VueVirtualCode) {
	const read = new Set<unknown>();
	const bindings = [...scriptAnalysis.getSetupBindings()];
	return JSON.stringify({ text, ir, bindings, embeddedCodes: embeddedCodes.map(readCode), mappings }, (key, value) => {
		if (typeof value !== 'object' || !value) {
			return typeof value === 'symbol' ? 'symbol' : value;
		}
		if (typeof value.forEachChild === 'function') {
			return [value.kind, value.pos, value.end, value.sourceFile?.text ?? value.text];
		}
		if (key === 'parent' && read.has(value)) {
			return;
		}
		read.add(value);
		return value instanceof Map || value instanceof Set ? [...value] : value;
	});
}

function readCode({ id, languageId, text, mappings, embeddedCodes }: VirtualCode): unknown {
	return { id, languageId, text, mappings, embeddedCodes: embeddedCodes?.map(readCode) };
}

for (
	const [name, source, plugin] of [
		['setup', sources.setup, plugins.sfc],
		['options', sources.options, plugins.sfc],
		['a VitePress page', `# {{ a }}\n\n${sources.setup}`, plugins.vitepress],
	] as const
) {
	test(`any edit gives the code that the new text gives on its own, and leaves the old one as it was: ${name}`, () => {
		for (let round = 0; round < 40; round++) {
			const random = createRandom(round);
			let text: string = source;
			let code = generate(text, undefined, plugin);
			const edits: string[] = [];
			for (let i = 0; i < 6; i++) {
				const start = random(text.length + 1);
				const length = random(3) ? 0 : Math.min(random(12), text.length - start);
				const fragment = fragments[random(fragments.length)]!;
				edits.push(JSON.stringify([start, length, fragment]));
				text = text.slice(0, start) + fragment + text.slice(start + length);
				const old = code;
				const oldContent = read(old);
				code = generate(text, old, plugin);
				const expected = read(generate(text, undefined, plugin));
				const message = `round ${round}, edits ${edits.join(' ')}`;
				assert.strictEqual(read(code), expected, message);
				assert.strictEqual(read(old), oldContent, `old code, ${message}`);
				// a second version of the same one
				assert.strictEqual(read(generate(text, old, plugin)), expected, `second code, ${message}`);
			}
		}
	});
}

test('an edit inside an expression of the template leaves the template of the old code as it was', () => {
	const old = generate(sources.setup);
	const oldContent = read(old);
	const text = sources.setup.replace('{{ a.length }}', '{{ a.length + 1 }}');
	assert.strictEqual(read(generate(text, old)), read(generate(text)));
	assert.strictEqual(read(old), oldContent);
});

test('a code does not keep the ones before it', async () => {
	setFlagsFromString('--expose-gc');
	const codes: WeakRef<VueVirtualCode>[] = [];
	let code: VueVirtualCode | undefined;
	for (let i = 0; i < 5; i++) {
		code = generate(sources.setup + '\n'.repeat(i), code);
		codes.push(new WeakRef(code));
	}
	// a `WeakRef` keeps its target until the job that made it is over
	await new Promise(resolve => setTimeout(resolve));
	runInNewContext('gc')();
	assert.deepStrictEqual(codes.map(ref => ref.deref()), [undefined, undefined, undefined, undefined, code]);
});

test('an edit keeps the parts it does not change', () => {
	const old = generate(sources.setup);
	const code = generate(sources.setup.replace('margin: 0', 'margin: 1'), old);
	assert.notStrictEqual(code.ir.styles[0]!.content, old.ir.styles[0]!.content);
	assert.strictEqual(code.ir.template!.ast, old.ir.template!.ast);
	assert.strictEqual(code.ir.scriptSetup!.ast, old.ir.scriptSetup!.ast);
});
