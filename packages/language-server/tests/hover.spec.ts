import assert from 'node:assert/strict';
import { test } from 'node:test';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server.ts';

test('global at leading code is not cut', async () => {
	const content = `<template>
	{{Math.max(foo)}}
</template>

<script setup lang="ts">
const foo = 1;
</script>`;
	const offset = content.indexOf('Math');

	const server = await getLanguageServer();
	const document = await server.open(
		URI.file(`${testWorkspacePath}/tsconfigProject/fixture.vue`).toString(),
		'vue',
		content,
	);

	const res = await server.tsserver.message({
		seq: server.nextSeq(),
		command: 'quickinfo',
		arguments: {
			file: URI.parse(document.uri).fsPath,
			position: offset,
		},
	});

	await server.close(document.uri);

	assert.strictEqual(res.success, true);
	assert.strictEqual(res.body?.displayString, 'var Math: Math');
});

test('setup refs are unwrapped in template', async () => {
	const content = `<script setup lang="ts">
import { computed, ref } from 'vue';
const count = ref(0);
const message = ref('hello');
const double = computed(() => count.value * 2);
let plain = 1;
</script>

<template>
	{{ count }}
	{{ message }}
	{{ double }}
	{{ message.length }}
	{{ plain }}
</template>`;

	const server = await getLanguageServer();
	const document = await server.open(
		URI.file(`${testWorkspacePath}/tsconfigProject/fixture.vue`).toString(),
		'vue',
		content,
	);
	const templateStart = content.indexOf('<template>');
	const hover = async (text: string, from = templateStart) => {
		const res = await server.tsserver.message({
			seq: server.nextSeq(),
			command: 'quickinfo',
			arguments: {
				file: URI.parse(document.uri).fsPath,
				position: content.indexOf(text, from),
			},
		});
		return res.body?.displayString;
	};

	assert.strictEqual(await hover('count.value', 0), 'const count: Ref<number, number>');
	assert.strictEqual(await hover('count }}'), '(property) count: number');
	assert.strictEqual(await hover('message }}'), '(property) message: string');
	assert.strictEqual(await hover('double }}'), '(property) double: number');
	assert.strictEqual(await hover('message.length'), '(property) message: string');
	assert.strictEqual(await hover('plain }}'), 'let plain: number');

	await server.close(document.uri);
});

test('setup refs are unwrapped in the template of a VitePress page, and not in its script', async () => {
	const content = `# {{ count }}

<script setup lang="ts">
import { ref } from 'vue';
const count = ref(0);
</script>

<button @click="count++">{{ count }}</button>
`;

	const server = await getLanguageServer();
	// a page on disk: the TypeScript server finds the pages of a project on disk
	const document = await server.open(
		URI.file(`${testWorkspacePath}/tscBuild/vitepress/main.md`).toString(),
		'markdown',
		content,
	);
	const hover = async (text: string) => {
		const res = await server.tsserver.message({
			seq: server.nextSeq(),
			command: 'quickinfo',
			arguments: {
				file: URI.parse(document.uri).fsPath,
				position: content.indexOf(text),
			},
		});
		return res.body?.displayString;
	};

	assert.strictEqual(await hover('count = ref'), 'const count: Ref<number, number>');
	assert.strictEqual(await hover('count }}\n'), '(property) count: number');
	assert.strictEqual(await hover('count }}</button>'), '(property) count: number');

	await server.close(document.uri);
});

for (
	const initializer of [
		'ref(1)',
		'computed(() => 1)',
		'computed({ get: () => 1, set: (_value: string) => {} })',
	]
) {
	test(`setup binding documentation with ${initializer}`, async () => {
		const content = `<script setup lang="ts">
import { computed, ref } from 'vue';
/** Number of selected rows. */
const count = ${initializer};
</script>
<template>{{ count }}</template>`;

		const server = await getLanguageServer();
		const document = await server.open(
			URI.file(`${testWorkspacePath}/tsconfigProject/fixture.vue`).toString(),
			'vue',
			content,
		);

		const res = await server.tsserver.message({
			seq: server.nextSeq(),
			command: 'quickinfo',
			arguments: {
				file: URI.parse(document.uri).fsPath,
				position: content.lastIndexOf('count') + 2,
			},
		});

		await server.close(document.uri);

		assert.strictEqual(res.success, true);
		assert.strictEqual(res.body?.documentation, 'Number of selected rows.');
		assert.strictEqual(res.body?.displayString, '(property) count: number');
		assert.ok(!res.body?.displayString.includes('const count'));
	});
}

test('event documentation of a component', async () => {
	const content = `<script setup lang="ts">
defineEmits<{
	/** Saves the item */
	save: [id: number];
}>();
</script>
<template><Fixture /></template>`;

	const server = await getLanguageServer();
	const document = await server.open(
		URI.file(`${testWorkspacePath}/tsconfigProject/fixture.vue`).toString(),
		'vue',
		content,
	);

	const res = await server.tsserver.message({
		seq: server.nextSeq(),
		command: '_vue:getComponentMeta',
		arguments: [URI.parse(document.uri).fsPath.replace(/\\/g, '/'), 'Fixture'],
	});

	await server.close(document.uri);

	assert.deepStrictEqual(
		res.body?.events.map(({ name, description }: any) => ({ name, description })),
		[{ name: 'save', description: 'Saves the item' }],
	);
});
