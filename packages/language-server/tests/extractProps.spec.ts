import assert from 'node:assert/strict';
import { test } from 'node:test';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server.ts';

// "Extract into new component": what the selected template reads from outside the selection becomes a prop,
// and a model when the selection writes it.
test('Setup bindings, template locals and writes', async () => {
	const props = await collectExtractProps(
		`<script setup lang="ts">
import { ref } from 'vue';
import Comp from './empty.vue';
const count = ref(0);
const total = ref(0);
const shown = ref(true);
const msg = 'hi';
const items = [{ name: 'a' }];
</script>
<template>
<ul v-for="item in items">
	<li>
		<Comp />
		{{ total + 1 }} {{ msg === 'a' }} {{ item.name }} {{ Math.max(1) }}
		<button @click="count++"></button>
		<b v-if="shown"></b>
		<p v-for="n in 3">{{ n }}</p>
	</li>
</ul>
</template>
`,
		/<li>[\s\S]*<\/li>/,
	);
	assert.deepStrictEqual(props, [
		{ name: 'count', type: 'number', model: true },
		{ name: 'item', type: '{ name: string; }', model: false },
		{ name: 'msg', type: '"hi"', model: false },
		{ name: 'shown', type: 'boolean', model: false },
		{ name: 'total', type: 'number', model: false },
	]);
});

test('Context properties', async () => {
	const props = await collectExtractProps(
		`<script lang="ts">
export default { data: () => ({ count: 0, foo: 1 }) };
</script>
<template>
<div><p @click="count++">{{ foo + 1 }}</p></div>
</template>
`,
		/<p[\s\S]*<\/p>/,
	);
	assert.deepStrictEqual(props, [
		{ name: 'count', type: 'number', model: true },
		{ name: 'foo', type: 'number', model: false },
	]);
});

test('Instance properties are not props', async () => {
	for (const lang of ['options', 'setup']) {
		const script = lang === 'options'
			? `<script lang="ts">
export default { data: () => ({ foo: 1 }) };
</script>`
			: `<script setup lang="ts">
const foo: number = 1;
</script>`;
		const props = await collectExtractProps(
			`${script}
<template>
<div><p v-bind="$attrs" @click="$emit('change')">{{ $slots.default }} {{ $el }} {{ foo }}</p></div>
</template>
`,
			/<p[\s\S]*<\/p>/,
		);
		assert.deepStrictEqual(props, [{ name: 'foo', type: 'number', model: false }], lang);
	}
});

test('v-model writes its variable', async () => {
	const props = await collectExtractProps(
		`<script setup lang="ts">
import { ref } from 'vue';
import Comp from './empty.vue';
const text = ref('');
const checked = ref(false);
const form = ref({ name: '' });
</script>
<template>
<div><p><input v-model="text"><input type="checkbox" v-model="checked"><Comp v-model:title="form.name" /></p></div>
</template>
`,
		/<p[\s\S]*<\/p>/,
	);
	assert.deepStrictEqual(props, [
		{ name: 'checked', type: 'boolean', model: true },
		{ name: 'form', type: '{ name: string; }', model: false },
		{ name: 'text', type: 'string', model: true },
	]);
});

test('a variable is written in parentheses, with `!` and with `as` too', async () => {
	const props = await collectExtractProps(
		`<script setup lang="ts">
import { ref } from 'vue';
const a = ref<string>();
const b = ref<unknown>();
const c = ref('');
const d = ref<number>();
const e = ref<unknown>();
const f = ref({ g: '' });
</script>
<template>
<div><p @click="d!++; (e as string) = ''"><input v-model="a!"><input v-model="b as string"><input v-model=" (c) "><input v-model="f.g"></p></div>
</template>
`,
		/<p[\s\S]*<\/p>/,
	);
	assert.deepStrictEqual(props.map(({ name, model }) => [name, model]), [
		['a', true],
		['b', true],
		['c', true],
		['d', true],
		['e', true],
		['f', false],
	]);
});

test('v-model writes a variable that is written with escapes', async () => {
	const props = await collectExtractProps(
		String.raw`<script setup lang="ts">
import { ref } from 'vue';
const text = ref('');
</script>
<template>
<div><p><input v-model="t\u0065xt"></p></div>
</template>
`,
		/<p[\s\S]*<\/p>/,
	);
	assert.deepStrictEqual(props, [{ name: 'text', type: 'string', model: true }]);
});

async function collectExtractProps(content: string, selection: RegExp) {
	const server = await getLanguageServer();
	const uri = URI.file(`${testWorkspacePath}/tsconfigProject/fixture.vue`);
	const document = await server.open(uri.toString(), 'vue', content);
	try {
		const templateStart = content.indexOf('<template>') + '<template>'.length;
		const match = content.match(selection)!;
		const start = match.index! - templateStart;
		const res = await server.tsserver.message({
			seq: server.nextSeq(),
			command: '_vue:collectExtractProps',
			arguments: [uri.fsPath, [start, start + match[0].length]],
		});
		return (res.body as { name: string; type: string; model: boolean }[]).sort((a, b) => a.name.localeCompare(b.name));
	}
	finally {
		await server.close(document.uri);
	}
}
