import { AutoInsertRequest, type TextDocument } from '@volar/language-server';
import { afterEach, expect, test } from 'vitest';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server';

test('top-level ref in template interpolation', async () => {
	expect(
		await req(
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
		),
	).toBeFalsy();
});

// Top-level `let` ref (generated as `__VLS_unwrap(x, ...)[0]`) is unwrapped too -> no `.value`.
test('top-level let ref in template', async () => {
	expect(
		await req(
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
		),
	).toBeFalsy();
});

// v-for local that is a Ref: the template does NOT unwrap it -> `.value` is correct.
test('v-for local that is a Ref in template', async () => {
	expect(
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
	).toBe('${1:.value}');
});

// Nested ref in a plain object: only top-level refs are unwrapped -> `.value` is correct.
test('nested ref property in template', async () => {
	expect(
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
	).toBe('${1:.value}');
});

// Script setup still works.
test('script setup', async () => {
	expect(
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
	).toBe('${1:.value}');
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
