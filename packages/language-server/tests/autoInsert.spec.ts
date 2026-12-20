import { AutoInsertRequest, type TextDocument } from '@volar/language-server';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server.ts';

test('top-level ref in template interpolation', async () => {
	assert.ok(
		!(await req(
			`
<script setup lang="ts">
import { ref } from 'vue';
const userArr = ref<string[]>([]);
</script>

<template>
	{{ userAr| }}
</template>
`,
			'r',
		)),
	);
});

// Top-level `let` ref (generated as `__VLS_unwrap(x, ...)[0]`) is unwrapped too -> no `.value`.
test('top-level let ref in template', async () => {
	assert.ok(
		!(await req(
			`
<script setup lang="ts">
import { ref } from 'vue';
let counter = ref(0);
</script>

<template>
	{{ counte| }}
</template>
`,
			'r',
		)),
	);
});

// v-for local that is a Ref: the template does NOT unwrap it -> `.value` is correct.
test('v-for local that is a Ref in template', async () => {
	assert.strictEqual(
		await req(
			`
<script setup lang="ts">
import { ref } from 'vue';
const list = [ref(1), ref(2)];
</script>

<template>
	<div v-for="item in list">{{ ite| }}</div>
</template>
`,
			'm',
		),
		'${1:.value}',
	);
});

// Nested ref in a plain object: only top-level refs are unwrapped -> `.value` is correct.
test('nested ref property in template', async () => {
	assert.strictEqual(
		await req(
			`
<script setup lang="ts">
import { ref } from 'vue';
const obj = { count: ref(1) };
</script>

<template>
	{{ obj.coun| }}
</template>
`,
			't',
		),
		'${1:.value}',
	);
});

// Script setup still works.
test('script setup', async () => {
	assert.strictEqual(
		await req(
			`
<script setup lang="ts">
import { ref } from 'vue';
const foo = ref(0);
console.log(fo| );
</script>
`,
			'o',
		),
		'${1:.value}',
	);
});

test('An end tag typed after an element without one closes the element that is open', async () => {
	// the HTML service parses with the data of the request before it: a completion of an end tag left it none
	const server = await getLanguageServer();
	const before = '<template><section><br></</section></template>';
	const document = await server.open(
		URI.file(`${testWorkspacePath}/tsconfigProject/fixture.vue`).toString(),
		'vue',
		before,
	);
	await server.vueserver.sendCompletionRequest(document.uri, document.positionAt(before.indexOf('</') + 2));

	assert.strictEqual(await req(`<template><section><img src="x"><|</section></template>`, '/'), 'section>');
});

const openedDocuments: TextDocument[] = [];

afterEach(async () => {
	const server = await getLanguageServer();
	for (const document of openedDocuments) {
		await server.close(document.uri);
	}
	openedDocuments.length = 0;
});

async function req(contentWithCursor: string, insertedText: string) {
	const server = await getLanguageServer();
	const cursorIndex = contentWithCursor.indexOf('|');
	const content = contentWithCursor.slice(0, cursorIndex) + insertedText + contentWithCursor.slice(cursorIndex + 1);
	const uri = URI.file(`${testWorkspacePath}/tsconfigProject/fixture.vue`);
	const document = await server.open(uri.toString(), 'vue', content);
	openedDocuments.push(document);
	return await server.vueserver.connection.sendRequest(AutoInsertRequest.type, {
		textDocument: { uri: document.uri },
		selection: document.positionAt(cursorIndex + insertedText.length),
		change: { rangeOffset: cursorIndex, rangeLength: 0, text: insertedText },
	});
}
