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
		return (res.body as { name: string }[]).sort((a, b) => a.name.localeCompare(b.name));
	}
	finally {
		await server.close(document.uri);
	}
}
