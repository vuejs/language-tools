import type { TextDocument } from '@volar/language-server';
import { AutoInsertRequest } from '@volar/language-server/protocol.js';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server.ts';

test('.value after a ref', async () => {
	assert.strictEqual(
		await requestAutoInsert(
			'tsconfigProject/fixture.vue',
			`
			<script setup lang="ts">
			import { ref } from 'vue';
			const count = ref(0);
			count|
			</script>
			`,
		),
		'${1:.value}',
	);
});

test('No .value after a non-ref', async () => {
	assert.ok(
		!(await requestAutoInsert(
			'tsconfigProject/fixture.vue',
			`
			<script setup lang="ts">
			const count = 0;
			count|
			</script>
			`,
		)),
	);
});

test('No .value after a top-level const ref in the template, which reads it unwrapped', async () => {
	assert.ok(
		!(await requestAutoInsert(
			'tsconfigProject/fixture.vue',
			`
			<script setup lang="ts">
			import { ref } from 'vue';
			const userArr = ref<string[]>([]);
			</script>

			<template>
				{{ userArr| }}
			</template>
			`,
		)),
	);
});

test('No .value after a top-level let ref in the template, which reads it unwrapped', async () => {
	assert.ok(
		!(await requestAutoInsert(
			'tsconfigProject/fixture.vue',
			`
			<script setup lang="ts">
			import { ref } from 'vue';
			let counter = ref(0);
			</script>

			<template>
				{{ counter| }}
			</template>
			`,
		)),
	);
});

test('.value after a v-for item that is a ref in the template', async () => {
	assert.strictEqual(
		await requestAutoInsert(
			'tsconfigProject/fixture.vue',
			`
			<script setup lang="ts">
			import { ref } from 'vue';
			const list = [ref(1), ref(2)];
			</script>

			<template>
				<div v-for="item in list">{{ item| }}</div>
			</template>
			`,
		),
		'${1:.value}',
	);
});

test('.value after a v-for item with a name of one character in an event handler', async () => {
	assert.strictEqual(
		await requestAutoInsert(
			'tsconfigProject/fixture.vue',
			`
			<script setup lang="ts">
			import { ref } from 'vue';
			const list = [ref(1), ref(2)];
			</script>

			<template>
				<div v-for="i in list" @click="i|"></div>
			</template>
			`,
		),
		'${1:.value}',
	);
});

for (const tag of ['{@link count|}', '@type {typeof obj.count|}']) {
	test(`No .value after the name of a ref in the comment ${tag} of the script`, async () => {
		assert.ok(
			!(await requestAutoInsert(
				'tsconfigProject/fixture.vue',
				`
				<script setup lang="ts">
				import { ref } from 'vue';
				const count = ref(1);
				const obj = { count };
				/** ${tag} */
				obj;
				</script>
				`,
			)),
		);
	});
}

test('.value after a ref in an object property in the template', async () => {
	assert.strictEqual(
		await requestAutoInsert(
			'tsconfigProject/fixture.vue',
			`
			<script setup lang="ts">
			import { ref } from 'vue';
			const obj = { count: ref(1) };
			</script>

			<template>
				{{ obj.count| }}
			</template>
			`,
		),
		'${1:.value}',
	);
});

const openedDocuments: TextDocument[] = [];

for (const [template, expected] of [['<p>|', '$0</p>'], ['<p>{{ [] as Array<number>| }}</p>', undefined]] as const) {
	test(`The end tag inserted at ${template}`, async () => {
		assert.strictEqual(
			await requestAutoInsert(
				'tsconfigProject/fixture.vue',
				`<script setup lang="ts"></script>\n<template>${template}</template>`,
			) ?? undefined,
			expected,
		);
	});
}

afterEach(async () => {
	const server = await getLanguageServer();
	for (const document of openedDocuments) {
		await server.close(document.uri);
	}
	openedDocuments.length = 0;
});

/** Opens `content` with its `|` removed, as if the character before `|` was just typed. */
async function requestAutoInsert(fileName: string, content: string) {
	const offset = content.indexOf('|');
	assert.ok(offset > 0);
	content = content.slice(0, offset) + content.slice(offset + 1);

	const server = await getLanguageServer();
	const uri = URI.file(`${testWorkspacePath}/${fileName}`);
	const document = await server.open(uri.toString(), 'vue', content);
	openedDocuments.push(document);

	return await server.vueserver.connection.sendRequest(AutoInsertRequest.type, {
		textDocument: { uri: document.uri },
		selection: document.positionAt(offset),
		change: {
			rangeOffset: offset - 1,
			rangeLength: 0,
			text: content[offset - 1]!,
		},
	});
}
