import { forEachEmbeddedCode, type IScriptSnapshot, type VirtualCode } from '@volar/language-core';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import * as ts from 'typescript';
import { createVueLanguagePlugin, getDefaultCompilerOptions, parse, tsCodegen, type VueVirtualCode } from '../index.js';

const plugin = createVueLanguagePlugin(ts, {}, getDefaultCompilerOptions());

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
	'one root': `<template>
	<p :title="a.b">{{ a + b }} text</p>
</template>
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

function createSnapshot(text: string, change?: { old: IScriptSnapshot; range: ts.TextChangeRange }): IScriptSnapshot {
	return {
		getText: (start, end) => text.slice(start, end),
		getLength: () => text.length,
		getChangeRange: old => old === change?.old ? change.range : undefined,
	};
}

const generate = (snapshot: IScriptSnapshot, old?: VueVirtualCode) =>
	plugin.createVirtualCode!('/a.vue', 'vue', snapshot, {} as never, old)!;

/** All that a consumer can read of a code, but for the plugins and options it was generated with. */
function read({ vueSfc, ir, embeddedCodes }: VueVirtualCode) {
	const read = new Set<unknown>();
	const codegen = Object.entries(tsCodegen.get(ir)!).map(([name, get]) => [name, get()]);
	return JSON.stringify({ vueSfc, ir, codegen, embeddedCodes: embeddedCodes.map(readCode) }, (key, value) => {
		if (typeof value !== 'object' || !value) {
			return typeof value === 'symbol' ? 'symbol' : value;
		}
		if ('languageVersion' in value) {
			return value.text;
		}
		if (key === 'plugins' || key === 'parent' && read.has(value)) {
			return;
		}
		read.add(value);
		return value instanceof Map || value instanceof Set ? [...value] : value;
	});
}

function readCode({ id, languageId, text, mappings, embeddedCodes }: VirtualCode): unknown {
	return {
		id,
		languageId,
		text,
		mappings,
		embeddedCodes: embeddedCodes?.map(readCode),
	};
}

for (const [name, source] of Object.entries(sources)) {
	test(`any edit gives the code that the new text gives on its own, and leaves the old one as it was: ${name}`, () => {
		for (let round = 0; round < 40; round++) {
			const random = createRandom(round);
			let text = source;
			let snapshot = createSnapshot(text);
			let code = generate(snapshot);
			// Of a version that nobody has read, the next one takes more
			let unread = generate(snapshot);
			const unreads = [{ code: unread, expected: read(code), message: `round ${round}` }];
			const edits: string[] = [];
			for (let i = 0; i < 6; i++) {
				const start = random(text.length + 1);
				const length = random(3) ? 0 : Math.min(random(12), text.length - start);
				const fragment = fragments[random(fragments.length)]!;
				edits.push(JSON.stringify([start, length, fragment]));
				text = text.slice(0, start) + fragment + text.slice(start + length);
				snapshot = createSnapshot(text, {
					old: snapshot,
					range: { span: { start, length }, newLength: fragment.length },
				});
				const old = code;
				const oldContent = read(old);
				code = generate(snapshot, old);
				const expected = read(generate(createSnapshot(text)));
				const message = `round ${round}, edits ${edits.join(' ')}`;
				assert.strictEqual(read(code), expected, message);
				assert.strictEqual(read(old), oldContent, `old code, ${message}`);
				// a second version of the same one
				assert.strictEqual(read(generate(snapshot, old)), expected, `second code, ${message}`);
				unread = generate(snapshot, unread);
				unreads.push({ code: unread, expected, message });
			}
			for (const { code, expected, message } of unreads) {
				assert.strictEqual(read(code), expected, `unread code, ${message}`);
			}
		}
	});
}

// Each changes nothing that the part it affects was first computed from.
for (
	const [name, before, after] of [
		['a blank in the end tag of a block', '<style>.a {}</style>', '<style>.a {}</style >'],
		[
			'the language of a template',
			'<template>div(style="top: 0")</template>',
			'<template lang="pug">div(style="top: 0")</template>',
		],
		[
			'the order in which a template reads refs',
			'<script setup>\nconst a = ref(), b = ref();\n</script>\n<template><p v-if="a.x" /><p v-if="b.x" /></template>',
			'<script setup>\nconst a = ref(), b = ref();\n</script>\n<template><p v-if="b.x" /><p v-if="a.x" /></template>',
		],
	] as const
) {
	test(`an edit gives the code that the new text gives on its own: ${name}`, () => {
		const code = generate(createSnapshot(after), generate(createSnapshot(before)));
		assert.strictEqual(read(code), read(generate(createSnapshot(after))));
	});
}

test('a code does not keep the ones before it', async () => {
	setFlagsFromString('--expose-gc');
	const codes: WeakRef<VueVirtualCode>[] = [];
	let code: VueVirtualCode | undefined;
	for (let i = 0; i < 5; i++) {
		code = generate(createSnapshot(sources.setup + '\n'.repeat(i)), code);
		codes.push(new WeakRef(code));
	}
	// a `WeakRef` keeps its target until the job that made it is over
	await new Promise(resolve => setTimeout(resolve));
	runInNewContext('gc')();
	assert.deepStrictEqual(codes.map(ref => ref.deref()), [undefined, undefined, undefined, undefined, code]);
});

test('an edit keeps the parts it does not change', () => {
	const old = generate(createSnapshot(sources.setup));
	const code = generate(createSnapshot(sources.setup.replace('margin: 0', 'margin: 1')), old);
	const getCode = ({ embeddedCodes }: VueVirtualCode, id: string) =>
		embeddedCodes.flatMap(code => [...forEachEmbeddedCode(code)]).find(code => code.id === id)!;
	assert.notStrictEqual(getCode(code, 'style_0').text, getCode(old, 'style_0').text);
	assert.strictEqual(getCode(code, 'template').text, getCode(old, 'template').text);
	assert.strictEqual(code.ir.template!.ast, old.ir.template!.ast);
	assert.strictEqual(code.ir.scriptSetup!.ast, old.ir.scriptSetup!.ast);
});

test('a plugin can update the result of `parseSFC2` in a copy', () => {
	let parses = 0;
	const { createVirtualCode } = createVueLanguagePlugin(ts, {}, {
		...getDefaultCompilerOptions(),
		plugins: [() => ({
			version: 2.2,
			name: 'updates-scripts',
			order: -1,
			parseSFC2(_fileName, _languageId, content) {
				parses++;
				return parse(content);
			},
			updateSFC(oldResult, { start, end, newText }) {
				const { loc, content } = oldResult.descriptor.scriptSetup!;
				loc.source = content.slice(0, start - loc.start.offset) + newText + content.slice(end - loc.start.offset);
				loc.end.offset += loc.source.length - content.length;
				oldResult.descriptor.scriptSetup!.content = loc.source;
				return oldResult;
			},
		})],
	});
	const source = '<template>{{ a }}</template>\n<script setup lang="ts">\nconst a = 1;\n</script>\n';
	const snapshot = createSnapshot(source);
	const old = createVirtualCode!('/a.vue', 'vue', snapshot, {} as never)!;
	const oldContent = read(old);
	const text = source.replace('= 1', '= 123');
	const change = { old: snapshot, range: { span: { start: source.indexOf('= 1') + 3, length: 0 }, newLength: 2 } };
	const code = createVirtualCode!('/a.vue', 'vue', createSnapshot(text, change), {} as never, old)!;
	assert.strictEqual(parses, 1);
	assert.strictEqual(read(code), read(generate(createSnapshot(text))));
	assert.strictEqual(read(old), oldContent);
});
