import assert from 'node:assert/strict';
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

	const res = await server.tsserver.message({
		seq: server.nextSeq(),
		command: 'quickinfo',
		arguments: {
			file: URI.parse(document.uri).fsPath,
			position: offset,
		},
	});

	await server.close(document.uri);

	assert.strictEqual(res.success, true);
	assert.strictEqual(res.body?.displayString, 'var Math: Math');
});

test('setup refs are unwrapped in template', async () => {
	const content = `<script setup lang="ts">
import { computed, ref } from 'vue';
const count = ref(0);
const message = ref('hello');
const double = computed(() => count.value * 2);
let plain = 1;
</script>

<template>
	{{ count }}
	{{ message }}
	{{ double }}
	{{ message.length }}
	{{ plain }}
</template>`;

	const server = await getLanguageServer();
	const document = await server.open(
		URI.file(`${testWorkspacePath}/tsconfigProject/fixture.vue`).toString(),
		'vue',
		content,
	);
	const templateStart = content.indexOf('<template>');
	const hover = async (text: string, from = templateStart) => {
		const res = await server.tsserver.message({
			seq: server.nextSeq(),
			command: 'quickinfo',
			arguments: {
				file: URI.parse(document.uri).fsPath,
				position: content.indexOf(text, from),
			},
		});
		return res.body?.displayString;
	};

	assert.strictEqual(await hover('count.value', 0), 'const count: Ref<number, number>');
	assert.strictEqual(await hover('count }}'), '(property) count: number');
	assert.strictEqual(await hover('message }}'), '(property) message: string');
	assert.strictEqual(await hover('double }}'), '(property) double: number');
	assert.strictEqual(await hover('message.length'), '(property) message: string');
	assert.strictEqual(await hover('plain }}'), 'let plain: number');

	await server.close(document.uri);
});

test('setup refs are unwrapped in the template of a VitePress page, and not in its script', async () => {
	const content = `# {{ count }}

<script setup lang="ts">
import { ref } from 'vue';
const count = ref(0);
</script>

<button @click="count++">{{ count }}</button>
`;

	const server = await getLanguageServer();
	// a page on disk: the TypeScript server finds the pages of a project on disk
	const document = await server.open(
		URI.file(`${testWorkspacePath}/tscBuild/vitepress/main.md`).toString(),
		'markdown',
		content,
	);
	const hover = async (text: string) => {
		const res = await server.tsserver.message({
			seq: server.nextSeq(),
			command: 'quickinfo',
			arguments: {
				file: URI.parse(document.uri).fsPath,
				position: content.indexOf(text),
			},
		});
		return res.body?.displayString;
	};

	assert.strictEqual(await hover('count = ref'), 'const count: Ref<number, number>');
	assert.strictEqual(await hover('count }}\n'), '(property) count: number');
	assert.strictEqual(await hover('count }}</button>'), '(property) count: number');

	await server.close(document.uri);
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

		const res = await server.tsserver.message({
			seq: server.nextSeq(),
			command: 'quickinfo',
			arguments: {
				file: URI.parse(document.uri).fsPath,
				position: content.lastIndexOf('count') + 2,
			},
		});

		await server.close(document.uri);

		assert.strictEqual(res.success, true);
		assert.strictEqual(res.body?.documentation, 'Number of selected rows.');
		assert.strictEqual(res.body?.displayString, '(property) count: number');
		assert.ok(!res.body?.displayString.includes('const count'));
	});
}

test('event documentation of a component', async () => {
	const content = `<script setup lang="ts">
defineEmits<{
	/** Saves the item */
	save: [id: number];
}>();
</script>
<template><Fixture /></template>`;

	const server = await getLanguageServer();
	const document = await server.open(
		URI.file(`${testWorkspacePath}/tsconfigProject/fixture.vue`).toString(),
		'vue',
		content,
	);

	const res = await server.tsserver.message({
		seq: server.nextSeq(),
		command: '_vue:getComponentMeta',
		arguments: [URI.parse(document.uri).fsPath.replace(/\\/g, '/'), 'Fixture'],
	});

	await server.close(document.uri);

	assert.deepStrictEqual(
		res.body?.events.map(({ name, description }: any) => ({ name, description })),
		[{ name: 'save', description: 'Saves the item' }],
	);
});

for (
	const [title, script] of [
		['a default import', `import Registered from './registered-child.vue';`],
		['a named import', `import { Child as Registered } from './registered-child';`],
		[
			'a variable',
			`import { Child } from './registered-child';
const Registered = Child;`,
		],
		[
			'the `components` option',
			`import { Child } from './registered-child';
export default { components: { Registered: Child } };`,
		],
		[
			'a global component by an indexed access',
			`declare module 'vue' {
	interface GlobalComponents { Registered: typeof import('./registered-child.vue')['default'] }
}
export {};`,
		],
		[
			'a global component by a qualified name',
			`declare module 'vue' {
	interface GlobalComponents { Registered: typeof import('./registered-child.vue').default }
}
export {};`,
		],
		[
			'a global component by `typeof`',
			`import { Child } from './registered-child';
declare module 'vue' {
	interface GlobalComponents { Registered: typeof Child }
}`,
		],
		[
			'a component of the same file',
			`import { defineComponent } from 'vue';
export default {
	components: {
		/** A child */
		Registered: defineComponent({
			name: 'RegisteredChild',
			props: { size: String, color: { type: String, default: "red" } },
			emits: {
				/** Saves the item */
				save: (_id: number) => true,
			},
		}),
	},
};`,
		],
	] as const
) {
	test(`component meta of ${title}`, async () => {
		const server = await getLanguageServer();
		const open = (name: string, languageId: string, content: string) =>
			server.open(URI.file(`${testWorkspacePath}/tsconfigProject/${name}`).toString(), languageId, content);
		const documents = [
			await open(
				'registered-child.vue',
				'vue',
				`<script lang="ts">
/** A child */
export default { name: 'RegisteredChild' };
</script>
<script setup lang="ts">
withDefaults(defineProps<{ size?: string; color?: string }>(), { color: "red" });
defineEmits<{
	/** Saves the item */
	save: [id: number];
}>();
</script>`,
			),
			await open('registered-child.ts', 'typescript', `export { default as Child } from './registered-child.vue';`),
			// the child has no default for the prop that the parent has one for
			await open(
				'fixture.vue',
				'vue',
				`<script lang="ts">
${script}
</script>
<script setup lang="ts">
withDefaults(defineProps<{ size?: string }>(), { size: "of the parent" });
</script>
<template><Registered /></template>`,
			),
		];

		const { body } = await server.tsserver.message({
			seq: server.nextSeq(),
			command: '_vue:getComponentMeta',
			arguments: [URI.parse(documents.at(-1)!.uri).fsPath.replace(/\\/g, '/'), 'Registered'],
		});

		for (const { uri } of documents) {
			await server.close(uri);
		}

		assert.deepStrictEqual(
			{
				name: body?.name,
				description: body?.description,
				defaults: Object.fromEntries(
					body?.props.filter((prop: any) => !prop.global).map((prop: any) => [prop.name, prop.default]),
				),
				events: body?.events.map((event: any) => [event.name, event.description]),
			},
			{
				name: 'RegisteredChild',
				description: 'A child',
				defaults: { size: undefined, color: '"red"' },
				events: [['save', 'Saves the item']],
			},
		);
	});
}

for (
	const [title, script] of [
		['itself', `interface GlobalComponents { Registered: GlobalComponents['Registered'] }`],
		[
			'a component that it registers',
			`interface GlobalComponents { Registered: GlobalComponents['Other']; Other: GlobalComponents['Registered'] }`,
		],
		['its own type', `interface GlobalComponents { Registered: typeof components.Registered }`],
	] as const
) {
	test(`component meta of a component that is registered as ${title}`, async () => {
		const server = await getLanguageServer();
		const document = await server.open(
			URI.file(`${testWorkspacePath}/tsconfigProject/fixture.vue`).toString(),
			'vue',
			`<script lang="ts">
declare const components: import('vue').GlobalComponents;
declare module 'vue' {
	${script}
}
export {};
</script>
<template><Registered /></template>`,
		);

		const { success, body } = await server.tsserver.message({
			seq: server.nextSeq(),
			command: '_vue:getComponentMeta',
			arguments: [URI.parse(document.uri).fsPath.replace(/\\/g, '/'), 'Registered'],
		});

		await server.close(document.uri);

		assert.deepStrictEqual(
			{ success, name: body?.name, props: body?.props, events: body?.events },
			{ success: true, name: undefined, props: [], events: [] },
		);
	});
}

test('the documentation of a tag and of a directive in a Pug template', async () => {
	const content = `<script setup lang="ts">
import { defineComponent } from 'vue';
const Button = defineComponent({ props: { foo: String } });
</script>
<template lang="pug">
Button.foo(foo="a" v-if="true")
button.foo(v-else)
</template>`;
	const server = await getLanguageServer();
	const document = await server.open(
		URI.file(`${testWorkspacePath}/tsc/pug/main.vue`).toString(),
		'vue',
		content,
	);
	const hover = (text: string) =>
		server.vueserver.connection.sendRequest('textDocument/hover', {
			textDocument: { uri: document.uri },
			position: document.positionAt(content.indexOf(text) + 1),
		});
	try {
		assert.match(JSON.stringify(await hover('button.foo')), /The button element represents a button/);
		assert.strictEqual(await hover('Button.foo'), null);
		assert.match(JSON.stringify(await hover('v-if')), /Conditionally render an element/);
	}
	finally {
		await server.close(document.uri);
	}
});
