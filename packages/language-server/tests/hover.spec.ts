import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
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

	const hover = await server.typescript('textDocument/hover', {
		textDocument: { uri: document.uri },
		position: document.positionAt(offset),
	});

	await server.close(document.uri);

	assert.ok(hover?.contents?.value.includes('var Math: Math'));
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

		const hover = await server.typescript('textDocument/hover', {
			textDocument: { uri: document.uri },
			position: document.positionAt(content.lastIndexOf('count') + 2),
		});

		await server.close(document.uri);

		assert.ok(hover?.contents?.value.includes('Number of selected rows.'));
	});
}

// The client of these tests declares no HTML tags for Markdown, so the hover is the JSDoc form (#6066).
test('rich hover of a component tag shows its meta from the TypeScript language server', async () => {
	const value = await getRichHover('Parent.vue', 'Child');

	assert.ok(value.includes('label'));
	assert.ok(value.includes('The label'));
	assert.ok(value.includes(`@default 'hello'`));
	assert.ok(value.includes('change'));
});

test('rich hover of a global component declared with typeof import()', async () => {
	const value = await getRichHover('ParentGlobal.vue', 'GlobalChild');

	assert.ok(value.includes('The label'));
	assert.ok(value.includes(`@default 'hello'`));
	assert.ok(value.includes('change'));
});

test('rich hover of a namespaced component', async () => {
	const value = await getRichHover('ParentNamespace.vue', 'Foo.Bar');

	assert.ok(value.includes('The label'));
	assert.ok(value.includes(`@default 'hello'`));
	assert.ok(value.includes('change'));
});

test('rich hover of a component that is not exported', async () => {
	const value = await getRichHover('ParentLocal.vue', 'Local');

	assert.ok(value.includes('The local label'));
	assert.ok(value.includes(`@default 'local'`));
	assert.ok(value.includes('change'));
});

test('rich hover of a component tag follows the binding the template checks against', async () => {
	const shadowing = await getRichHover('ParentShadow.vue', 'GlobalChild');
	assert.ok(shadowing.includes('The shadowing label'));
	assert.ok(!shadowing.includes('The label'));

	// `<loading>` refers to `Loading`, as `@vue/compiler-sfc` tries the PascalCase name first.
	assert.ok((await getRichHover('ParentCasing.vue', 'loading')).includes('The label'));
});

test('rich hover of a Vue file referring to itself by its `defineOptions` name', async () => {
	assert.ok((await getRichHover('SelfNamed.vue', 'Named')).includes('The named label'));
});

async function getRichHover(file: string, tag: string) {
	const fileName = path.join(testWorkspacePath, 'hoverComponentMeta', file);
	// The TypeScript language server reads the file from disk, so the document must match it.
	const content = fs.readFileSync(fileName, 'utf8');

	const server = await getLanguageServer();
	const document = await server.open(URI.file(fileName).toString(), 'vue', content);
	try {
		const hover = await server.vueserver.sendHoverRequest(
			document.uri,
			document.positionAt(content.indexOf('<' + tag) + 2),
		);
		const contents = hover?.contents as { kind: string; value: string } | undefined;
		assert.strictEqual(contents?.kind, 'markdown');
		return contents?.value;
	}
	finally {
		await server.close(document.uri);
	}
}
