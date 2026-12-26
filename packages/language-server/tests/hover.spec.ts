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

// `¦` marks the hovered place. The type is what the Vue language server shows there, beside TypeScript's hover of the
// binding; without one it shows nothing.
for (
	const [title, script, template, expected] of [
		['a ref', `const count = ref(0);`, `{{ co¦unt }}`, 'number'],
		['a ref, at the end of its name', `const count = ref(0);`, `{{ count¦ }}`, 'number'],
		['a shallowRef', `const shallow = shallowRef({ a: 1 });`, `{{ sha¦llow }}`, '{\n    a: number;\n}'],
		['a computed', `const double = computed(() => 1);`, `{{ dou¦ble }}`, 'number'],
		['a model', `const model = defineModel<string>();`, `<input v-model="mod¦el">`, 'string | undefined'],
		['a ref of a composable', `const { inner } = { inner: ref(0) };`, `{{ in¦ner }}`, 'number'],
		['a ref or a value', `const size = 1 as number | Ref<string>;`, `{{ si¦ze }}`, 'string | number'],
		['a ref with an object read from it', `const user = ref({ id: 1 });`, `{{ us¦er.id }}`, '{\n    id: number;\n}'],
		['a ref of a type alias', `type Id = string | number; const id = {} as Ref<Id>;`, `{{ i¦d }}`, 'Id'],
		['a condition', `const maybe = ref<string>();`, `<p v-if="may¦be" />`, 'string | undefined'],
		['a ref narrowed', `const maybe = ref<string>();`, `<p v-if="maybe">{{ may¦be }}</p>`, 'string'],
		[
			'a ref narrowed by v-else',
			`const id = ref<string | number>(0);`,
			`<p v-if="typeof id === 'string'" /><p v-else>{{ i¦d }}</p>`,
			'number',
		],
		[
			'a binding that is no ref, narrowed',
			`const maybe = {} as string | undefined;`,
			`<p v-if="maybe">{{ may¦be }}</p>`,
			'string',
		],
		['a ref in v-for', `const items = ref([1]);`, `<p v-for="item in ite¦ms">{{ item }}</p>`, 'number[]'],
		['a ref that a handler sets', `let count = ref(0);`, `<p @click="cou¦nt = 1" />`, 'number'],
		['a ref in a function of a handler', `const count = ref(0);`, `<p @click="() => { cou¦nt++ }" />`, 'number'],
		['a ref passed as a prop', `const count = ref(0);`, `<progress :max="cou¦nt" />`, 'number'],
		[
			'a template ref',
			`const el = useTemplateRef('el');`,
			`<p ref="el" /><p :title="e¦l?.title" />`,
			'HTMLParagraphElement | null',
		],
		[
			'a template ref narrowed',
			`const el = useTemplateRef('el');`,
			`<p ref="el" /><p v-if="el">{{ e¦l.title }}</p>`,
			'HTMLParagraphElement',
		],
		['a ref of a type parameter', `const first = {} as Ref<T>;`, `{{ fir¦st }}`, 'T'],
		['a plain variable', `let count = 1;`, `{{ cou¦nt }}`],
		['a function', `function fn(a: string) { return a; }`, `{{ f¦n('') }}`],
		['a reactive object', `const state = reactive({ count: ref(1) });`, `{{ sta¦te.count }}`],
		['an object with a value', `const box = { value: 1 };`, `{{ bo¦x.value }}`],
		['the value of an object', `const box = { value: 1 };`, `{{ box.va¦lue }}`],
		['a prop', `defineProps<{ count: number }>();`, `{{ cou¦nt }}`],
		['a destructured prop', `const { count } = defineProps<{ count: number }>();`, `{{ cou¦nt }}`],
		['a condition on a binding that is no ref', `const maybe = {} as string | undefined;`, `<p v-if="may¦be" />`],
		['a type parameter, maybe a ref', `const first = {} as T;`, `{{ fir¦st }}`],
		[
			'a type parameter, maybe a ref, narrowed',
			`const first = {} as T | undefined;`,
			`<p v-if="first">{{ fir¦st }}</p>`,
		],
		// TypeScript shows the property, whose type is that of the value or what the component takes
		['a shorthand attribute', `const max = ref(0);`, `<progress :ma¦x />`],
		['a shorthand property', `const count = ref(0);`, `{{ { cou¦nt } }}`],
	] as [title: string, script: string, template: string, expected?: string][]
) {
	test(`value read in the template: ${title}`, async () => {
		const value = await getReadValue(`<script setup lang="ts" generic="T extends object">
import { computed, reactive, ref, type Ref, shallowRef, useTemplateRef } from 'vue';
${script}
</script>
<template>${template}</template>`);
		assert.strictEqual(value, expected);
	});
}

test('value read in the template of a JavaScript file', async () => {
	const script = `<script setup>
import { ref } from 'vue';
const maybe = /** @type {import('vue').Ref<string | undefined>} */ (ref());
</script>
`;
	assert.strictEqual(await getReadValue(`${script}<template>{{ may¦be }}</template>`), 'string | undefined');
	assert.strictEqual(
		await getReadValue(`${script}<template><p v-if="maybe">{{ may¦be }}</p></template>`),
		'string',
	);
});

test('value read by a v-bind() of a style', async () => {
	const value = await getReadValue(`<script setup lang="ts">
import { ref } from 'vue';
const size = ref('1px');
</script>
<template></template>
<style>
p { width: v-bind(si¦ze); }
</style>`);
	assert.strictEqual(value, 'string');
});

test('value read in the template is not cut before the type of the binding', async () => {
	const names = Array.from({ length: 20 }, (_, i) => `property${i}`);
	const value = await getReadValue(`<script setup lang="ts">
import { ref } from 'vue';
const state = ref({ ${names.map(name => `${name}: 1`).join(', ')} });
</script>
<template>{{ sta¦te }}</template>`);
	assert.strictEqual(value, `{\n${names.map(name => `    ${name}: number;\n`).join('')}}`);
});

test('a ref in the script shows no value', async () => {
	const value = await getReadValue(`<script setup lang="ts">
import { ref } from 'vue';
const cou¦nt = ref(0);
</script>
<template>{{ count }}</template>`);
	assert.strictEqual(value, undefined);
});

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

for (
	const [form, attribute, declaration] of [
		['call signatures', '', `defineEmits<{\n/** The doc. */ (event: 'fooBar', id: number): void }>()`],
		['named tuples', '', 'defineEmits<{\n/** The doc. */ fooBar: [id: number] }>()'],
		['named tuples of a generic component', ' generic="T"', 'defineEmits<{\n/** The doc. */ fooBar: [id: T] }>()'],
		['a runtime argument', '', 'defineEmits({\n/** The doc. */ fooBar: (id: number) => true })'],
	] as const
) {
	test(`the documentation of an event declared by ${form}, on a listener and in its completion`, async () => {
		const server = await getLanguageServer();
		const uri = (name: string) => URI.file(`${testWorkspacePath}/tsconfigProject/${name}`).toString();
		const child = await server.open(
			uri('fixture-child.vue'),
			'vue',
			`<script setup lang="ts"${attribute}>\n${declaration};\n</script>\n<template><i /></template>`,
		);
		const content = `<script setup lang="ts">
import Child from './fixture-child.vue';
</script>
<template><Child @foo-bar="" /><Child @ /></template>`;
		const parent = await server.open(uri('fixture.vue'), 'vue', content);
		try {
			const hover = await server.vueserver.sendHoverRequest(
				parent.uri,
				parent.positionAt(content.indexOf('@foo-bar') + 1),
			);
			assert.deepStrictEqual(hover?.contents, { kind: 'markdown', value: 'The doc.' });
			const list = await server.vueserver.sendCompletionRequest(
				parent.uri,
				parent.positionAt(content.indexOf('@ />') + 1),
			);
			assert.partialDeepStrictEqual(
				list?.items.find(item => item.label === '@foo-bar')?.documentation,
				{ value: 'The doc.' },
			);
		}
		finally {
			await server.close(parent.uri);
			await server.close(child.uri);
		}
	});
}

test('the documentation of an `on*` prop comes from the TypeScript language server only', async () => {
	const content = `<script setup lang="ts">
declare const Child: new () => { $props: {
	/** The doc. */ onFoo?: () => void } };
</script>
<template><Child @foo="" /></template>`;
	const server = await getLanguageServer();
	const document = await server.open(
		URI.file(`${testWorkspacePath}/tsconfigProject/fixture.vue`).toString(),
		'vue',
		content,
	);
	try {
		const position = document.positionAt(content.indexOf('@foo') + 1);
		assert.strictEqual(await server.vueserver.sendHoverRequest(document.uri, position), null);
		const hover = await server.typescript('textDocument/hover', { textDocument: { uri: document.uri }, position });
		assert.ok(hover.contents.value.includes('The doc.'));
	}
	finally {
		await server.close(document.uri);
	}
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

/** The type of the value that the Vue language server shows at the `¦` of `marked`. */
async function getReadValue(marked: string) {
	const content = marked.replace('¦', '');
	const server = await getLanguageServer();
	const document = await server.open(
		URI.file(`${testWorkspacePath}/tsconfigProject/fixture.vue`).toString(),
		'vue',
		content,
	);
	try {
		const hover = await server.vueserver.sendHoverRequest(document.uri, document.positionAt(marked.indexOf('¦')));
		const contents = hover?.contents as { value: string } | undefined;
		return contents?.value.match(/```typescript\n\(property\) \w+: ([^`]*)\n```/)?.[1];
	}
	finally {
		await server.close(document.uri);
	}
}
