import type { TextDocument, TextEdit } from '@volar/language-server';
import { DocumentDropRequest } from '@volar/language-server/protocol.js';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server.ts';

const workspace = path.join(testWorkspacePath, 'documentDrop', 'src');

test('imports a dropped component with the TypeScript language server path alias and name', async () => {
	const { document, edit } = await drop('pages/deep/SetupTarget.vue', 'components/deep/DropComponent.vue');
	assert.strictEqual(edit?.insertText, '<DropComponent$0 />');
	assert.strictEqual(
		applyEdits(document, edit?.additionalEdit?.changes?.[document.uri]),
		`<script setup lang="ts">
import DropComponent from '@/components/deep/DropComponent.vue';

const count = 1;
</script>

<template>
	<div>{{ count }}</div>
</template>
`,
	);
});

test('names the import and the tag of a dropped component as tags are named', async () => {
	for (
		const [dropped, name] of [
			// a tag in lowercase would be the element
			['components/button.vue', 'Button'],
			['components/deep/drop-item.vue', 'DropItem'],
			['components/parts/index.vue', 'Parts'],
		] as const
	) {
		const { document, edit } = await drop('pages/deep/SetupTarget.vue', dropped);
		assert.strictEqual(edit?.insertText, `<${name}$0 />`);
		const text = applyEdits(document, edit.additionalEdit?.changes?.[document.uri]);
		assert.ok(text.includes(`import ${name} from '@/${dropped}';`), text);
	}
});

test('names the tag of a dropped component in a file with tags in kebab case', async () => {
	for (
		const [dropped, tag] of [
			['components/deep/drop-item.vue', 'drop-item'],
			['components/button.vue', 'Button'],
		] as const
	) {
		assert.strictEqual((await drop('pages/deep/KebabTarget.vue', dropped)).edit?.insertText, `<${tag}$0 />`);
	}
});

test('names a dropped component from the first letter that a tag can begin with', async () => {
	const { document, edit } = await drop('pages/deep/SetupTarget.vue', 'components/舊Card.vue');
	assert.strictEqual(edit?.insertText, '<Card$0 />');
	const text = applyEdits(document, edit.additionalEdit?.changes?.[document.uri]);
	assert.ok(text.includes(`import Card from '@/components/舊Card.vue';`), text);
	for (const dropped of ['components/按鈕.vue', 'components/404.vue']) {
		assert.strictEqual((await drop('pages/deep/SetupTarget.vue', dropped)).edit, null, dropped);
	}
});

test('does not import a dropped component by a name that the script has', async () => {
	for (
		const dropped of ['components/button.vue', 'components/deep/drop-item.vue', 'components/deep/DropComponent.vue']
	) {
		assert.strictEqual((await drop('pages/deep/TakenTarget.vue', dropped)).edit, null, dropped);
	}
});

test('imports a dropped component by the name of a type that the script declares', async () => {
	const { document, edit } = await drop('pages/deep/TypeTarget.vue', 'components/deep/DropComponent.vue');
	assert.strictEqual(edit?.insertText, '<DropComponent$0 />');
	const text = applyEdits(document, edit.additionalEdit?.changes?.[document.uri]);
	assert.ok(text.includes(`import DropComponent from '@/components/deep/DropComponent.vue';`), text);
});

test('makes the import that the file has of a dropped component one for a tag', async () => {
	for (
		const [target, before, after] of [
			['SetupTypeOnlyTarget', 'import type DropComponent from', 'import DropComponent from'],
			['OptionsUnregisteredTarget', 'import type DropComponent from', 'import DropComponent from'],
			['OptionsUnregisteredTarget', 'export default {}', 'export default { components: { DropComponent } }'],
		] as const
	) {
		const { document, edit } = await drop(`pages/deep/${target}.vue`, 'components/deep/DropComponent.vue');
		assert.strictEqual(edit?.insertText, '<DropComponent$0 />');
		const text = applyEdits(document, edit.additionalEdit?.changes?.[document.uri]);
		assert.ok(document.getText().includes(before) && !text.includes(before) && text.includes(after), text);
		assert.strictEqual(text.match(/import /g)?.length, document.getText().match(/import /g)?.length);
	}
});

test('imports a dropped component that the file imports a type from', async () => {
	const { document, edit } = await drop('pages/deep/SetupTypeImportedTarget.vue', 'components/button.vue');
	assert.strictEqual(edit?.insertText, '<Button$0 />');
	const text = applyEdits(document, edit.additionalEdit?.changes?.[document.uri]);
	assert.ok(text.includes(`import Button, { type Size } from '@/components/button.vue';`), text);
});

test('registers a dropped component in the Options API with the name of its import', async () => {
	const { document, edit } = await drop('pages/deep/OptionsTarget.vue', 'components/deep/drop-item.vue');
	assert.strictEqual(edit?.insertText, '<drop-item$0 />');
	assert.ok(
		applyEdits(document, edit?.additionalEdit?.changes?.[document.uri]).includes(
			`import DropItem from '@/components/deep/drop-item.vue';`,
		),
	);
	assert.ok(applyEdits(document, edit?.additionalEdit?.changes?.[document.uri]).includes('components: { DropItem }'));
});

test('adds a dropped component to the Options API components without reprinting them', async () => {
	const { document, edit } = await drop('pages/deep/OptionsComponentsTarget.vue', 'components/deep/drop-item.vue');
	assert.ok(
		applyEdits(document, edit?.additionalEdit?.changes?.[document.uri]).includes(`	components: {
		// shown on every page
		DropComponent,
		DropItem,
	},`),
	);
});

test('leaves Options API components that are not an object literal to the code that declares them', async () => {
	const { document, edit } = await drop(
		'pages/deep/OptionsComponentsVariableTarget.vue',
		'components/deep/drop-item.vue',
	);
	const text = applyEdits(document, edit?.additionalEdit?.changes?.[document.uri]);
	assert.ok(text.includes(`import DropItem from '@/components/deep/drop-item.vue';`));
	assert.ok(text.includes(`export default defineComponent({
	components,
});`));
});

test('imports a dropped component into an empty script setup', async () => {
	const { document, edit } = await drop('pages/deep/EmptySetupTarget.vue', 'components/deep/DropComponent.vue');
	assert.strictEqual(
		applyEdits(document, edit?.additionalEdit?.changes?.[document.uri]),
		`<script setup lang="ts">
import DropComponent from '@/components/deep/DropComponent.vue';
</script>

<template>
	<div></div>
</template>
`,
	);
});

test('writes the tag alone for a dropped component that the file imports', async () => {
	for (
		const [target, tag] of [
			['pages/deep/SetupImportedTarget.vue', 'Other'],
			['pages/deep/OptionsImportedTarget.vue', 'DropComponent'],
		] as const
	) {
		const { edit } = await drop(target, 'components/deep/DropComponent.vue');
		assert.strictEqual(edit?.insertText, `<${tag}$0 />`);
		assert.deepStrictEqual(Object.values(edit.additionalEdit?.changes ?? {}).flat(), []);
	}
});

test('does not import a dropped component into an SFC without script', async () => {
	const { edit } = await drop('pages/deep/NoScriptTarget.vue', 'components/deep/DropComponent.vue');
	assert.strictEqual(edit, null);
});

async function drop(target: string, dropped: string) {
	const server = await getLanguageServer();
	const fileName = path.join(workspace, target);
	// The TypeScript language server reads the target from disk, so the document must match it.
	const content = fs.readFileSync(fileName, 'utf8');
	const document = await server.open(URI.file(fileName).toString(), 'vue', content);
	try {
		const edit = await server.vueserver.connection.sendRequest(DocumentDropRequest.type, {
			textDocument: { uri: document.uri },
			position: document.positionAt(content.indexOf('<template>') + '<template>\n\t'.length),
			dataTransfer: [{ mimeType: 'text/uri-list', value: URI.file(path.join(workspace, dropped)).toString() }],
		});
		return { document, edit };
	}
	finally {
		await server.close(document.uri);
	}
}

function applyEdits(document: TextDocument, edits: TextEdit[] | undefined) {
	let text = document.getText();
	for (
		const edit of [...edits ?? []].sort((a, b) => document.offsetAt(b.range.start) - document.offsetAt(a.range.start))
	) {
		text = text.slice(0, document.offsetAt(edit.range.start)) + edit.newText
			+ text.slice(document.offsetAt(edit.range.end));
	}
	// A Windows checkout may have CRLF fixtures
	return text.replace(/\r\n/g, '\n');
}
