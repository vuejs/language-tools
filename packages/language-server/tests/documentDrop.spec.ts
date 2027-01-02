import { DocumentDropRequest, type TextDocument } from '@volar/language-server';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { URI } from 'vscode-uri';
import { dedent } from '../../../tests/dedent.ts';
import { getLanguageServer, testWorkspacePath } from './server.ts';

test('Add dropped component to existing components option', async () => {
	assert.deepStrictEqual(
		await requestDocumentDrop(
			'tsconfigProject/fixture.vue',
			`
			<script lang="ts">
			import { defineComponent } from 'vue';
			import Foo from './foo.vue';

			export default defineComponent({
				components: { Foo },
			});
			</script>

			<template><div>|</div></template>
			`,
			'tsconfigProject/empty.vue',
		),
		{
			additionalEdit: {
				changes: {
					'file://${testWorkspacePath}/tsconfigProject/fixture.vue': [
						{
							newText: dedent`

								import Empty from './empty.vue'
							`,
							range: {
								end: {
									character: 31,
									line: 3,
								},
								start: {
									character: 31,
									line: 3,
								},
							},
						},
						{
							newText: ', Empty',
							range: {
								end: {
									character: 21,
									line: 6,
								},
								start: {
									character: 21,
									line: 6,
								},
							},
						},
					],
				},
			},
			insertText: '<Empty$0 />',
			insertTextFormat: 2,
		},
	);
});

test('Add components option for dropped component', async () => {
	assert.deepStrictEqual(
		await requestDocumentDrop(
			'tsconfigProject/fixture.vue',
			`
			<template><div>|</div></template>

			<script lang="ts">
			import { defineComponent } from 'vue';

			export default defineComponent({
				name: 'Fixture',
			});
			</script>
			`,
			'tsconfigProject/empty.vue',
		),
		{
			additionalEdit: {
				changes: {
					'file://${testWorkspacePath}/tsconfigProject/fixture.vue': [
						{
							newText: dedent`

								import Empty from './empty.vue'
							`,
							range: {
								end: {
									character: 41,
									line: 4,
								},
								start: {
									character: 41,
									line: 4,
								},
							},
						},
						{
							newText: dedent`
								,
												components: { Empty }
							`,
							range: {
								end: {
									character: 19,
									line: 7,
								},
								start: {
									character: 19,
									line: 7,
								},
							},
						},
					],
				},
			},
			insertText: '<Empty$0 />',
			insertTextFormat: 2,
		},
	);
});

test('Add components option for dropped component with script setup', async () => {
	assert.deepStrictEqual(
		await requestDocumentDrop(
			'tsconfigProject/fixture.vue',
			`
			<script lang="ts">
			export default {
				inheritAttrs: false,
			};
			</script>

			<script setup lang="ts">
			import { ref } from 'vue';
			const count = ref(0);
			</script>

			<template><div>|</div></template>
			`,
			'tsconfigProject/empty.vue',
		),
		{
			additionalEdit: {
				changes: {
					'file://${testWorkspacePath}/tsconfigProject/fixture.vue': [
						{
							newText: dedent`

								import Empty from './empty.vue'
							`,
							range: {
								end: {
									character: 29,
									line: 8,
								},
								start: {
									character: 29,
									line: 8,
								},
							},
						},
						{
							newText: dedent`
								,
												components: { Empty }
							`,
							range: {
								end: {
									character: 23,
									line: 3,
								},
								start: {
									character: 23,
									line: 3,
								},
							},
						},
					],
				},
			},
			insertText: '<Empty$0 />',
			insertTextFormat: 2,
		},
	);
});

test('Add dropped component to components option without reprinting it', async () => {
	const content = `<script lang="ts">
import { defineComponent } from 'vue';
import Foo from './foo.vue';

export default defineComponent({
	components: {
		// shown on every page
		Foo,
	},
});
</script>

<template><div>|</div></template>
`;
	const edit = await requestDocumentDrop('tsconfigProject/fixture.vue', content, 'tsconfigProject/empty.vue');
	const text = applyEdits(edit);
	assert.ok(text.includes(`	components: {
		// shown on every page
		Foo,
		Empty,
	},`));
});

test('Leave a components option that is not an object literal as it is', async () => {
	const edit = await requestDocumentDrop(
		'tsconfigProject/fixture.vue',
		`
			<script lang="ts">
			import { defineComponent } from 'vue';
			import Foo from './foo.vue';

			const components = { Foo };

			export default defineComponent({
				components,
			});
			</script>

			<template><div>|</div></template>
			`,
		'tsconfigProject/empty.vue',
	);
	assert.deepStrictEqual(
		Object.values(edit!.additionalEdit!.changes!).flat().map(({ newText }) => newText),
		[`\nimport Empty from './empty.vue'`],
	);
});

test('Drop a component that the file imports already', async () => {
	const template = '<template><div>|</div></template>';
	for (
		const [script, tag, edits] of [
			[`<script setup lang="ts">\nimport Empty from './empty.vue';\n</script>`, 'Empty', []],
			// by the name and the path that the file has for it
			[`<script setup lang="ts">\nimport Other from '../tsconfigProject/empty.vue';\n</script>`, 'Other', []],
			[
				`<script lang="ts">\nimport Empty from './empty.vue';\nexport default { components: { Empty } };\n</script>`,
				'Empty',
				[],
			],
			[
				`<script lang="ts">\nimport Empty from './empty.vue';\nexport default { components: {} };\n</script>`,
				'Empty',
				[' Empty '],
			],
			// a type is no value for the template
			[
				`<script setup lang="ts">\nimport type Type from './empty.vue';\n</script>`,
				'Empty',
				[`\nimport Empty from './empty.vue'`],
			],
		] as const
	) {
		const edit = await requestDocumentDrop(
			'tsconfigProject/fixture.vue',
			`${script}\n${template}`,
			'tsconfigProject/empty.vue',
		);
		assert.strictEqual(edit?.insertText, `<${tag}$0 />`, script);
		assert.deepStrictEqual(
			Object.values(edit.additionalEdit?.changes ?? {}).flat().map(({ newText }) => newText),
			edits,
			script,
		);
	}
});

test('Drop a component whose file name is no name of a tag', async () => {
	const content = `<script setup lang="ts">\nimport { ref } from 'vue';\n</script>\n<template><div>|</div></template>`;
	for (
		const [fileName, name] of [
			['my-card', 'MyCard'],
			['Side Bar', 'SideBar'],
			['[id]', 'Id'],
			['$id', 'Id'],
			['Café', 'Café'],
			// TypeScript names it `我的Card`: with a letter that is not ASCII in front, a tag is text
			['我的Card', 'Card'],
			['按鈕', undefined],
			['404', undefined],
		] as const
	) {
		const edit = await requestDocumentDrop('tsconfigProject/fixture.vue', content, `tsconfigProject/${fileName}.vue`);
		assert.strictEqual(edit?.insertText, name && `<${name}$0 />`, fileName);
		assert.deepStrictEqual(
			edit && Object.values(edit.additionalEdit!.changes!).flat().map(({ newText }) => newText),
			name ? [`\nimport ${name} from './${fileName}.vue'`] : null,
			fileName,
		);
	}
});

test('Drop a component into a file with tags in kebab case', async () => {
	const script = `<script setup lang="ts">\nimport { ref } from 'vue';\n</script>`;
	for (
		const [fileName, tag] of [
			['UserMenu', 'user-menu'],
			['button', 'Button'],
			['Image', 'Image'],
		] as const
	) {
		const edit = await requestDocumentDrop(
			'tsconfigProject/fixture.vue',
			`${script}\n<template><side-bar />|</template>`,
			`tsconfigProject/${fileName}.vue`,
		);
		assert.strictEqual(edit?.insertText, `<${tag}$0 />`);
	}
});

test('Drop a component by a name that the script has', async () => {
	for (
		const [script, expected] of [
			[`<script setup lang="ts">\nconst Empty = 1;\n</script>`, undefined],
			[`<script setup lang="ts">\nimport type { Empty } from './other';\n</script>`, undefined],
			[`<script setup lang="ts">\nimport Empty from './other.vue';\n</script>`, undefined],
			[`<script setup lang="ts">\nimport { Empty } from './empty.vue';\n</script>`, undefined],
			[`<script lang="ts">\nconst Empty = 1;\n</script>\n<script setup lang="ts">\n</script>`, undefined],
			// a type and a value can have one name
			[
				`<script setup lang="ts">\ninterface Empty {}\n</script>`,
				`<script setup lang="ts">\nimport Empty from './empty.vue'\n\ninterface Empty {}\n</script>`,
			],
			// the type of the component itself: both names are one import
			[
				`<script setup lang="ts">\nimport type Empty from './empty.vue';\n</script>`,
				`<script setup lang="ts">\nimport Empty from './empty.vue';\n</script>`,
			],
			[
				`<script lang="ts">\nimport type Empty from './empty.vue';\nexport default {};\n</script>`,
				`<script lang="ts">\nimport Empty from './empty.vue';\nexport default { components: { Empty } };\n</script>`,
			],
		] as const
	) {
		const edit = await requestDocumentDrop(
			'tsconfigProject/fixture.vue',
			`${script}\n<template><div>|</div></template>`,
			'tsconfigProject/empty.vue',
		);
		if (expected === undefined) {
			assert.strictEqual(edit, null, script);
		}
		else {
			assert.strictEqual(edit?.insertText, '<Empty$0 />');
			assert.strictEqual(applyEdits(edit), `${expected}\n<template><div></div></template>`);
		}
	}
});

test('Skip dropped component in SFC without script', async () => {
	const content = `<template>\n\t<div></div>\n</template>\n`;
	const server = await getLanguageServer();
	const document = await prepareDocument('tsconfigProject/fixture.vue', 'vue', content);

	const edit = await server.vueserver.connection.sendRequest(DocumentDropRequest.type, {
		textDocument: { uri: document.uri },
		position: document.positionAt(content.indexOf('<div>') + '<div>'.length),
		dataTransfer: [{
			mimeType: 'text/uri-list',
			value: URI.file(`${testWorkspacePath}/tsconfigProject/empty.vue`).toString(),
		}],
	});
	assert.strictEqual(edit, null);
});

const openedDocuments: TextDocument[] = [];

afterEach(async () => {
	const server = await getLanguageServer();
	for (const document of openedDocuments) {
		await server.close(document.uri);
	}
	openedDocuments.length = 0;
});

/** The text of the fixture with the additional edits of `drop`. */
function applyEdits(drop: Awaited<ReturnType<typeof requestDocumentDrop>>) {
	const document = openedDocuments.find(document => document.uri.endsWith('/tsconfigProject/fixture.vue'))!;
	let text = document.getText();
	for (
		const { range, newText } of Object.values(drop!.additionalEdit!.changes!).flat().sort((a, b) =>
			document.offsetAt(b.range.start) - document.offsetAt(a.range.start)
		)
	) {
		text = text.slice(0, document.offsetAt(range.start)) + newText + text.slice(document.offsetAt(range.end));
	}
	return text;
}

async function requestDocumentDrop(fileName: string, content: string, droppedFileName: string) {
	const offset = content.indexOf('|');
	assert.ok(offset >= 0);
	content = content.slice(0, offset) + content.slice(offset + 1);

	const server = await getLanguageServer();
	const document = await prepareDocument(fileName, 'vue', content);

	const edit = await server.vueserver.connection.sendRequest(DocumentDropRequest.type, {
		textDocument: { uri: document.uri },
		position: document.positionAt(offset),
		dataTransfer: [{
			mimeType: 'text/uri-list',
			value: URI.file(`${testWorkspacePath}/${droppedFileName}`).toString(),
		}],
	});
	for (const [uri, edits] of Object.entries(edit?.additionalEdit?.changes ?? {})) {
		delete edit!.additionalEdit!.changes![uri];
		edit!.additionalEdit!
			.changes!['file://${testWorkspacePath}' + uri.slice(URI.file(testWorkspacePath).toString().length)] = edits;
	}

	return edit;
}

async function prepareDocument(fileName: string, languageId: string, content: string) {
	const server = await getLanguageServer();
	const uri = URI.file(`${testWorkspacePath}/${fileName}`);
	const document = await server.open(uri.toString(), languageId, content);
	const opened = openedDocuments.findIndex(d => d.uri === document.uri);
	openedDocuments.splice(opened === -1 ? openedDocuments.length : opened, 1, document);
	return document;
}
