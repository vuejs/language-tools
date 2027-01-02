import type { TextDocument, TextDocumentEdit } from '@volar/language-server';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { URI } from 'vscode-uri';
import { dedent } from '../../../tests/dedent.ts';
import { getLanguageServer, testWorkspacePath } from './server.ts';

const openedDocuments: TextDocument[] = [];

afterEach(async () => {
	const server = await getLanguageServer();
	for (const document of openedDocuments) {
		await server.close(document.uri);
	}
	openedDocuments.length = 0;
});

test('Extract into new dumb component', async () => {
	assert.strictEqual(
		await requestExtractedComponent(
			'tsconfigProject/fixture.vue',
			`
<template>
	<div>[<span>{{ msg }}</span><input v-model="count" />]</div>
</template>

<script lang="ts">
export default {
	props: { msg: { type: String, required: true } },
	data: () => ({ count: 0 }),
};
</script>
`,
		),
		dedent`
			<template>
				<span>{{ msg }}</span><input v-model="count" />
			</template>

			<script setup lang="ts">
			defineProps<{
				msg: string;
			}>()
			const count = defineModel<number>('count', { required: true })
			</script>

		`,
	);
});

test('Instance properties are not props of the new component', async () => {
	assert.strictEqual(
		await requestExtractedComponent(
			'tsconfigProject/fixture.vue',
			`
<template>
	<div>[<p v-bind="$attrs" @click="$emit('change')">{{ $slots.default }} {{ $el }} {{ foo }}</p>]</div>
</template>

<script lang="ts">
export default {
	data: () => ({ foo: 0 }),
};
</script>
`,
		),
		dedent`
			<template>
				<p v-bind="$attrs" @click="$emit('change')">{{ $slots.default }} {{ $el }} {{ foo }}</p>
			</template>

			<script setup lang="ts">
			defineProps<{
				foo: number;
			}>()
			</script>

		`,
	);
});

test('Instance properties are not props of the new component under `<script setup>`', async () => {
	assert.doesNotMatch(
		(await requestExtractedComponent(
			'tsconfigProject/fixture.vue',
			`
<template>
	<div>[<p v-bind="$attrs" @click="$emit('change')">{{ $slots.default }} {{ $el }}</p>]</div>
</template>

<script setup lang="ts">
</script>
`,
		))!,
		/^\t\$/m,
	);
});

test('Setup bindings and the variables of an enclosing `v-for` are props of the new component', async () => {
	assert.strictEqual(
		getScript(
			await requestExtractedComponent(
				'tsconfigProject/fixture.vue',
				`
<script setup lang="ts">
import { ref } from 'vue';
import Comp from './empty.vue';
const count = ref(0);
const total = ref(0);
const shown = ref(true);
const msg = 'hi';
const items = Array.of({ name: 'a' });
</script>

<template>
	<ul v-for="item in items">[<li>
		<Comp />
		{{ total + 1 }} {{ msg === 'a' }} {{ item.name }} {{ Math.max(1) }}
		<button @click="count++"></button>
		<b v-if="shown"></b>
		<p v-for="n in 3">{{ n }}</p>
	</li>]</ul>
</template>
`,
			),
		),
		dedent`
			defineProps<{
				total: number;
				msg: "hi";
				item: { name: string; };
				shown: boolean;
			}>()
			const count = defineModel<number>('count', { required: true })
		`,
	);
});

test('Only what the selection assigns, increments or decrements is a model of the new component', async () => {
	assert.strictEqual(
		getScript(
			await requestExtractedComponent(
				'tsconfigProject/fixture.vue',
				`
<template>
	<div>[<p @click="count++; --total; size = size * 2">{{ foo + 1 }} {{ -bar }}</p>]</div>
</template>

<script lang="ts">
export default {
	data: () => ({ count: 0, total: 1, size: 1, foo: 1, bar: 2 }),
};
</script>
`,
			),
		),
		dedent`
			defineProps<{
				foo: number;
				bar: number;
			}>()
			const count = defineModel<number>('count', { required: true })
			const total = defineModel<number>('total', { required: true })
			const size = defineModel<number>('size', { required: true })
		`,
	);
});

test('The variables of an enclosing slot are props of the new component, also as `v-bind` shorthands', async () => {
	assert.strictEqual(
		getScript(
			await requestExtractedComponent(
				'tsconfigProject/fixture.vue',
				`
<script setup lang="ts">
import type { FunctionalComponent } from 'vue';
const List: FunctionalComponent<{}, {}, { default: (props: { row: number }) => any }> = () => null;
const title = 'hi';
</script>

<template>
	<List v-slot="{ row }">[<span :title :data-row="row">{{ row }}</span>]</List>
</template>
`,
			),
		),
		dedent`
			defineProps<{
				title: "hi";
				row: number;
			}>()
		`,
	);
});

/** The content of the `<script setup>` of an extracted component. */
test('Extract variables that are written in parentheses, with `!` and with `as`', async () => {
	const component = await requestExtractedComponent(
		'tsconfigProject/fixture.vue',
		`<script setup lang="ts">
import { ref } from 'vue';
const a = ref<string>();
const b = ref<unknown>();
const c = ref('');
const d = ref(0);
const e = ref<unknown>();
const f = ref({ g: '' });
</script>

<template>
	<div>[<p @click="d!++; (e as string) = ''"><input v-model="a!" /><input v-model="b as string" /><input v-model=" (c) " /><input v-model="f.g" /></p>]</div>
</template>
`,
	);
	assert.deepStrictEqual(
		[...getScript(component)!.matchAll(/defineModel<.*?>\('(\w)'/g)].map(match => match[1]).sort(),
		[
			'a',
			'b',
			'c',
			'd',
			'e',
		],
	);
});

test('Extract a v-model whose variable is written with escapes', async () => {
	const component = await requestExtractedComponent(
		'tsconfigProject/fixture.vue',
		String.raw`<script setup lang="ts">
import { ref } from 'vue';
const text = ref('');
</script>

<template>
	<div>[<input v-model="t\u0065xt" />]</div>
</template>
`,
	);
	assert.strictEqual(getScript(component), `const text = defineModel<string>('text', { required: true })`);
});

function getScript(component: string | undefined) {
	return component?.match(/<script setup lang="ts">\n([\s\S]*)\n<\/script>/)?.[1];
}

/** The content of the component extracted from the template code between `[` and `]`. */
async function requestExtractedComponent(fileName: string, content: string) {
	const start = content.indexOf('[');
	const end = content.indexOf(']') - 1;
	content = content.replace('[', '').replace(']', '');

	const server = await getLanguageServer();
	const uri = URI.file(`${testWorkspacePath}/${fileName}`);
	const document = await server.open(uri.toString(), 'vue', content);
	openedDocuments.push(document);

	const codeActions = await server.vueserver.sendCodeActionsRequest(
		document.uri,
		{ start: document.positionAt(start), end: document.positionAt(end) },
		{ diagnostics: [], only: ['refactor'] },
	);
	const codeAction = codeActions?.find(action =>
		'title' in action && action.title === 'Extract into new dumb component'
	);
	assert.notStrictEqual(codeAction, undefined);

	const resolved = await server.vueserver.sendCodeActionResolveRequest(codeAction as any);
	const newFileEdit = resolved.edit?.documentChanges?.find(
		(change): change is TextDocumentEdit =>
			'textDocument' in change && change.textDocument.uri.endsWith('/NewComponent.vue'),
	);
	return newFileEdit?.edits[0]?.newText;
}
