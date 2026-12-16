import type { DocumentSymbol } from '@volar/language-service';
import { createLanguage, createLanguageService, createUriMap } from '@volar/language-service';
import { stringToSnapshot } from '@volar/language-service/lib/utils/common.js';
import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { URI } from 'vscode-uri';
import { createVueLanguagePlugin, createVueLanguageServicePlugins } from '../index.js';
import { createTestEnvironment } from './utils/environment.ts';

test('the symbols of the script blocks are in their blocks', async () => {
	assert.deepStrictEqual(
		await getOutline(`<script lang="ts">
import { ref } from 'vue';
export interface Item { id: string }
export default { name: 'App', methods: { open() {} } };
</script>

<script setup lang="ts" generic="T extends Item">
const props = defineProps<{ item: T }>();
const { a, b: [, c] } = load();
class List { constructor(private items: T[]) {} get size() { return 0; } }
function focus() { const inner = 1; }
onMounted(() => { let timer; });
defineExpose({ focus, close: 1 });
</script>

<template><p>{{ item }}</p></template>

<style scoped></style>
`),
		[
			['template', ['p']],
			['script', ['Item', ['id']], ['name'], ['methods', ['open']]],
			[
				'script setup',
				['props', ['item']],
				['a'],
				['c'],
				['List', ['constructor'], ['items'], ['size']],
				['focus', ['inner']],
				['onMounted() callback', ['timer']],
				['close'],
			],
			['style scoped'],
		],
	);
});

test('the outline has a script that the component does not have, as it is empty', async () => {
	assert.deepStrictEqual(
		await getOutline(`<script lang="ts">\nconst a = 1;\n</script>\n\n<script setup lang="ts">\n</script>\n`),
		[['script', ['a']], ['script setup']],
	);
});

test('the symbols of JavaScript, of JSX and beside a Pug template', async () => {
	assert.deepStrictEqual(
		await getOutline(`<script>\nexport default { computed: { 'a-b'() {} } };\n</script>\n`),
		[['script', ['computed', ['"a-b"']]]],
	);
	assert.deepStrictEqual(
		await getOutline(
			`<script setup lang="tsx">\nconst Item = () => <p>{list.map(i => <b />)}</p>;\n</script>\n<template lang="pug">\np\n</template>\n`,
		),
		[['template', ['p']], ['script setup', ['Item', ['list.map() callback']]]],
	);
});

test('code that is being typed keeps the symbols around it', async () => {
	assert.deepStrictEqual(
		await getOutline(
			`<script setup lang="ts">\nconst a = ;\nconst = 1;\nfunction () {}\nclass {}\nconst b = 1;\n</script>\n`,
		),
		[['script setup', ['a'], ['<class>'], ['b']]],
	);
});

test('a symbol has the range of its declaration and of its name', async () => {
	const content = `<script setup lang="ts">\n/** */\nasync function add() {}\n</script>\n`;
	const [block] = await getDocumentSymbols(content);
	const { range, selectionRange, kind } = block!.children![0]!;
	assert.deepStrictEqual({ range, selectionRange, kind }, {
		range: { start: { line: 2, character: 0 }, end: { line: 2, character: 23 } },
		selectionRange: { start: { line: 2, character: 15 }, end: { line: 2, character: 18 } },
		// SymbolKind.Function
		kind: 12,
	});
});

async function getOutline(content: string) {
	const toOutline = (symbol: DocumentSymbol): unknown[] => [symbol.name, ...symbol.children?.map(toOutline) ?? []];
	return (await getDocumentSymbols(content)).map(toOutline);
}

async function getDocumentSymbols(content: string) {
	const vuePlugin = createVueLanguagePlugin<URI>(
		loadTypeScript(),
		getDefaultCompilerOptions(),
		uri => uri.path,
	);
	const language = createLanguage<URI>([vuePlugin], createUriMap(false), () => {});
	const languageService = createLanguageService(
		language,
		createVueLanguageServicePlugins(),
		createTestEnvironment(() => ({})),
		{},
	);
	const uri = URI.file('/script.vue');
	language.scripts.set(uri, stringToSnapshot(content), 'vue');
	return await languageService.getDocumentSymbols(uri) ?? [];
}
