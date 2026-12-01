import { DocumentDropRequest, type TextDocument } from '@volar/language-server';
import { afterEach, expect, test } from 'vitest';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server';

test('Add dropped component to existing components option', async () => {
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "additionalEdit": {
		    "changes": {
		      "file://\${testWorkspacePath}/tsconfigProject/fixture.vue": [
		        {
		          "newText": "
		import Empty from './empty.vue'",
		          "range": {
		            "end": {
		              "character": 31,
		              "line": 3,
		            },
		            "start": {
		              "character": 31,
		              "line": 3,
		            },
		          },
		        },
		        {
		          "newText": ", Empty",
		          "range": {
		            "end": {
		              "character": 21,
		              "line": 6,
		            },
		            "start": {
		              "character": 21,
		              "line": 6,
		            },
		          },
		        },
		      ],
		    },
		  },
		  "insertText": "<Empty$0 />",
		  "insertTextFormat": 2,
		}
	`);
});

test('Add components option for dropped component', async () => {
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "additionalEdit": {
		    "changes": {
		      "file://\${testWorkspacePath}/tsconfigProject/fixture.vue": [
		        {
		          "newText": "
		import Empty from './empty.vue'",
		          "range": {
		            "end": {
		              "character": 41,
		              "line": 4,
		            },
		            "start": {
		              "character": 41,
		              "line": 4,
		            },
		          },
		        },
		        {
		          "newText": ",
						components: { Empty }",
		          "range": {
		            "end": {
		              "character": 19,
		              "line": 7,
		            },
		            "start": {
		              "character": 19,
		              "line": 7,
		            },
		          },
		        },
		      ],
		    },
		  },
		  "insertText": "<Empty$0 />",
		  "insertTextFormat": 2,
		}
	`);
});

test('Add components option for dropped component with script setup', async () => {
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "additionalEdit": {
		    "changes": {
		      "file://\${testWorkspacePath}/tsconfigProject/fixture.vue": [
		        {
		          "newText": "
		import Empty from './empty.vue'",
		          "range": {
		            "end": {
		              "character": 29,
		              "line": 8,
		            },
		            "start": {
		              "character": 29,
		              "line": 8,
		            },
		          },
		        },
		        {
		          "newText": ",
						components: { Empty }",
		          "range": {
		            "end": {
		              "character": 23,
		              "line": 3,
		            },
		            "start": {
		              "character": 23,
		              "line": 3,
		            },
		          },
		        },
		      ],
		    },
		  },
		  "insertText": "<Empty$0 />",
		  "insertTextFormat": 2,
		}
	`);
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
	const document = openedDocuments.find(document => document.uri.endsWith('/tsconfigProject/fixture.vue'))!;
	const edits = Object.values(edit!.additionalEdit!.changes!)[0]!;
	let text = document.getText();
	for (
		const { range, newText } of [...edits].sort((a, b) =>
			document.offsetAt(b.range.start) - document.offsetAt(a.range.start)
		)
	) {
		text = text.slice(0, document.offsetAt(range.start)) + newText + text.slice(document.offsetAt(range.end));
	}
	expect(text).toContain(
		`	components: {
		// shown on every page
		Foo,
		Empty,
	},`,
	);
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
	expect(edit).toBeNull();
});

const openedDocuments: TextDocument[] = [];

afterEach(async () => {
	const server = await getLanguageServer();
	for (const document of openedDocuments) {
		await server.close(document.uri);
	}
	openedDocuments.length = 0;
});

async function requestDocumentDrop(fileName: string, content: string, droppedFileName: string) {
	const offset = content.indexOf('|');
	expect(offset).toBeGreaterThanOrEqual(0);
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
	expect(edit?.additionalEdit?.changes).toBeDefined();

	for (const [uri, edits] of Object.entries(edit!.additionalEdit!.changes!)) {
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
	if (openedDocuments.every(d => d.uri !== document.uri)) {
		openedDocuments.push(document);
	}
	return document;
}
