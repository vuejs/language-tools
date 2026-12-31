import type { Location, TextDocument } from '@volar/language-server';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, test } from 'node:test';
import { URI } from 'vscode-uri';
import { formatLocations, getLanguageServer, testWorkspacePath } from './server.ts';

test('TS to vue: default import name', async () => {
	assert.deepStrictEqual(
		await requestDefinition('tsconfigProject/fixture1.ts', 'typescript', `import C|omponent from './empty.vue';`),
		['tsconfigProject/empty.vue:0:0-0:0'],
	);
});

test('TS to vue: module specifier', async () => {
	assert.deepStrictEqual(
		await requestDefinition('tsconfigProject/fixture2.ts', 'typescript', `import Component from '|./empty.vue';`),
		[
			'tsconfigProject/empty.vue:0:0-0:0',
		],
	);
});

test('Alias path', async () => {
	await prepareDocument('tsconfigProject/foo.ts', 'typescript', `export const foo = 'foo';`);
	assert.deepStrictEqual(
		await requestDefinition(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script setup lang="ts">
			import { foo| } from '@/foo';
			</script>
		`,
		),
		[
			'tsconfigProject/foo.ts:0:13-0:16',
		],
	);
});

test('TS to vue: module specifier through a path alias', async () => {
	assert.deepStrictEqual(
		await requestDefinition('tsconfigProject/fixture3.ts', 'typescript', `import Component from '|@/empty.vue';`),
		['tsconfigProject/empty.vue:0:0-0:0'],
	);
});

test('#2600', async () => {
	await prepareDocument(
		'tsconfigProject/foo.vue',
		'vue',
		`
		<template>
			<h1>{{ msg }}</h1>
		</template>

		<script lang="ts">
		export default defineProps<{ msg: string }>()
		</script>
	`,
	);
	assert.deepStrictEqual(
		await requestDefinition(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script setup lang="ts">
			import Foo from '|@/foo.vue';
			</script>
		`,
		),
		['tsconfigProject/foo.vue:0:0-0:0'],
	);
});

test('Vue to vue: module specifier', async () => {
	await prepareDocument('tsconfigProject/foo.vue', 'vue', `<script lang="ts">\nexport default {};\n</script>\n`);
	assert.deepStrictEqual(
		await requestDefinition(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script setup lang="ts">
			import Foo from '|./foo.vue';
			</script>
		`,
		),
		['tsconfigProject/foo.vue:0:0-0:0'],
	);
});

test('a component with a default export of its own leads to it', async () => {
	const define = `import { defineComponent } from 'vue';\n`;
	const options = `{ props: { foo: String } }`;
	const root = `<template><div /></template>`;
	const slot = `<template><div><slot :foo="1" /></div></template>`;
	const setup = `<script setup lang="ts">\nconst a = 1;\n</script>\n${root}`;
	// `[…]` is where the name of the component leads
	const components = [
		`<script lang="ts">\n/** The component. */\n[export default] ${options};\n</script>\n${root}`,
		`<script lang="ts">\n[export default] ${options}\n</script>\n${slot}`,
		`<script lang="ts">\n${define}[export default] defineComponent(${options});\n</script>\n${root}`,
		`<script lang="ts">\n${define}[export default] defineComponent(${options});\n</script>\n${slot}`,
		// a component that reads its own slots
		`<script lang="ts">\n${define}[export default] defineComponent({ mounted() { this.$slots.a; } });\n</script>\n${slot}`,
		`<script lang="ts">\nimport type { Component } from 'vue';\n[export default] ${options} as Component;\n</script>\n${root}`,
		`<script lang="ts">\n${define}const Foo = defineComponent(${options});\n[export default] Foo;\n</script>\n${root}`,
		// nothing is generated in these statements
		`<script lang="ts">\n${define}[export default defineComponent(${options})]\n</script>`,
		`<script lang="ts">\n${define}[export default defineComponent(${options});]\nconst after = 1;\n</script>`,
		`<script lang="ts">\nexport default class [Foo] { $props!: { foo?: string }; }\n</script>\n${root}`,
		`<script lang="ts">\n${define}const [foo] = defineComponent(${options});\nexport { foo as default };\n</script>\n${root}`,
		`<script lang="ts">\n[export default] ${options};\n</script>\n${setup}`,
		`<script lang="ts">\n[export default] {};\n</script>\n${
			setup.replace('<script setup', '<script setup generic="T"')
		}`,
		`<script lang="ts">\nimport type { Component } from 'vue';\n[export default] ${options} as Component;\n</script>\n${setup}`,
		`<script>\n[export default] ${options};\n</script>\n${root}`,
		`<script>\n${define}[export default] defineComponent(${options})\n</script>\n${slot}`,
		`<script>\n[export default] ${options}\n</script>\n${setup.replace(' lang="ts"', '')}`,
		`<script>\n[export default] /** @type {import('vue').Component} */ (${options})\n</script>\n${
			setup.replace(' lang="ts"', '')
		}`,
	];
	for (const component of components) {
		const [before, target, after] = component.split(/[[\]]/) as [string, string, string];
		const child = await prepareDocument('tsconfigProject/foo.vue', 'vue', before + target + after);
		const [start, end] = [before.length, before.length + target.length].map(offset => {
			const { line, character } = child.positionAt(offset);
			return `${line}:${character}`;
		});
		const expected = [`tsconfigProject/foo.vue:${start}-${end}`];
		const parent = (name: string, tag: string) =>
			`<script setup lang="ts">\nimport ${name} from './foo.vue';\n</script>\n<template><${tag} /></template>`;
		assert.deepStrictEqual(
			await requestDefinition('tsconfigProject/fixture1.ts', 'typescript', `import F|oo from './foo.vue';`),
			expected,
			component,
		);
		assert.deepStrictEqual(
			await requestDefinition('tsconfigProject/fixture.vue', 'vue', parent('F|oo', 'Foo')),
			expected,
			component,
		);
		assert.deepStrictEqual(
			await requestDefinition('tsconfigProject/fixture.vue', 'vue', parent('Foo', 'F|oo')),
			expected,
			component,
		);
	}
});

test('a tag of the component itself leads to where its import leads', async () => {
	const setup = `<script setup lang="ts">\nconst a = 1;\n</script>\n`;
	const options = `<script lang="ts">\nexport default { props: { a: String } };\n</script>\n`;
	const [top, statement] = ['0:0-0:0', '1:0-1:14'];
	for (
		const [component, target] of [
			[`${setup}<template><div><F|oo></Foo></div></template>`, top],
			[`${setup}<template><div><Foo></F|oo></div></template>`, top],
			// the root, which receives the attributes of the component
			[`${setup}<template><f|oo /></template>`, top],
			[`${setup.replace(' lang="ts"', '')}<template><div><F|oo /></div></template>`, top],
			[`<template><div><F|oo /></div></template>`, top],
			[`${options}<template><div><F|oo /></div></template>`, statement],
			[`${options.replace(' lang="ts"', '')}<template><div><F|oo /></div></template>`, statement],
			// by its `name`
			[
				`${setup.replace('const a = 1', `defineOptions({ name: 'Bar' })`)}<template><div><B|ar /></div></template>`,
				top,
			],
			[`${options.replace('{ props', `{ name: 'Bar', props`)}<template><div><B|ar /></div></template>`, statement],
		] as const
	) {
		assert.deepStrictEqual(
			await requestDefinition('tsconfigProject/foo.vue', 'vue', component),
			[`tsconfigProject/foo.vue:${target}`],
			component,
		);
	}
});

test('a tag of a global component by the name of the file leads to the global component', async () => {
	await prepareDocument(
		'tsconfigProject/components.ts',
		'typescript',
		`import Foo from './empty.vue';\ndeclare module 'vue' {\n\tinterface GlobalComponents { Foo: typeof Foo }\n}`,
	);
	assert.deepStrictEqual(
		await requestDefinition('tsconfigProject/foo.vue', 'vue', `<template><div><F|oo /></div></template>`),
		['tsconfigProject/components.ts:2:30-2:33'],
	);
});

test('global component tags lead to the file declaring the component', async () => {
	assert.deepStrictEqual(await requestVueDefinitions('ParentGlobal.vue', '<GlobalChild', 1), ['Child.vue 0:0-0:0']);
	assert.deepStrictEqual(await requestVueDefinitions('ParentGlobal.vue', '<GlobalTsChild', 1), [
		'tsChild.ts 2:13-2:20',
	]);
	assert.deepStrictEqual(await requestVueDefinitions('ParentGlobal.vue', '</GlobalTsChild', 2), [
		'tsChild.ts 2:13-2:20',
	]);
	assert.deepStrictEqual(await requestVueDefinitions('ParentNamespace.vue', '<Foo.Bar', 5), ['Child.vue 0:0-0:0']);
});

test('component tags declared in the file itself have no definition from the Vue language server', async () => {
	assert.deepStrictEqual(await requestVueDefinitions('ParentLocal.vue', '<Local', 1), []);
	// not the global component of the same name
	assert.deepStrictEqual(await requestVueDefinitions('ParentShadow.vue', '<GlobalChild', 1), []);
});

test('component tags lead to the component of the binding the template checks against', async () => {
	assert.deepStrictEqual(await requestVueDefinitions('ParentCasing.vue', '<loading', 1), ['Child.vue 0:0-0:0']);
});

test('listeners lead to the events that TypeScript links no declaration to', async () => {
	const definitions = (search: string) =>
		requestVueDefinitions('ParentEvents.vue', search, search.lastIndexOf('@') + 1);
	assert.deepStrictEqual(await definitions('<EventsCall @foo-bar'), ['EventsCall.vue 2:5-2:13']);
	assert.deepStrictEqual(await definitions('@two'), ['EventsCall.vue 3:13-3:18']);
	assert.deepStrictEqual(await definitions('@unknown'), []);
	assert.deepStrictEqual(await definitions('<EventsGeneric :value="1" @foo-bar'), ['EventsGeneric.vue 3:1-3:7']);
	assert.deepStrictEqual(await definitions('<EventsRuntime @foo-bar'), ['EventsRuntime.vue 2:1-2:7']);
	// the TypeScript language server gives this one
	assert.deepStrictEqual(await definitions('<EventsProperty @foo-bar'), []);
	// an array declares each event by a string, in `defineEmits` and in the `emits` option
	assert.deepStrictEqual(await definitions('<EventsArray @foo-bar'), ['EventsArray.vue 1:13-1:22']);
	assert.deepStrictEqual(await definitions('<EventsOptionsArray @foo-bar'), ['EventsOptionsArray.vue 2:9-2:17']);
	// also where the array is that of a variable, whose names the types may not have (`string[]`)
	assert.deepStrictEqual(await definitions('<EventsVariable @foo-bar'), ['eventNames.ts 0:27-0:35']);
	assert.deepStrictEqual(await definitions('<EventsOptionsVariable @foo-bar'), ['eventNames.ts 0:27-0:35']);
	assert.deepStrictEqual(await definitions('<EventsOptionsVariable @foo-bar="" @two'), [
		'EventsOptionsVariable.vue 2:15-2:20',
	]);
	// Vue takes the `emits` option of `<script>` where `<script setup>` declares no event
	assert.deepStrictEqual(await definitions('<EventsBesideSetup @foo-bar'), ['EventsBesideSetup.vue 1:25-1:33']);
	assert.deepStrictEqual(await definitions('<EventsBesideSetupObject @foo-bar'), [
		'EventsBesideSetupObject.vue 1:26-1:32',
	]);
	assert.deepStrictEqual(await definitions('<EventsBesideModel @foo-bar'), []);
	// a model beside `defineEmits`; nothing in the source names the default one
	assert.deepStrictEqual(await definitions('<EventsArrayModel @update:foo-bar'), ['EventsArrayModel.vue 2:20-2:28']);
	assert.deepStrictEqual(await definitions('@update:model-value'), []);
});

/** The Vue language server's definitions at `search` + `delta` of a file in `hoverComponentMeta`, as it is on disk. */
async function requestVueDefinitions(file: string, search: string, delta: number) {
	const fileName = `${testWorkspacePath}/hoverComponentMeta/${file}`;
	const content = fs.readFileSync(fileName, 'utf8');
	const server = await getLanguageServer();
	const document = await prepareDocument(`hoverComponentMeta/${file}`, 'vue', content);
	const definitions = await server.vueserver.sendDefinitionRequest(
		document.uri,
		document.positionAt(content.indexOf(search) + delta),
	) ?? [];
	return [definitions].flat().map(definition => {
		// Without link support in the client, the server answers locations.
		const { uri, range: { start, end } } = 'targetUri' in definition
			? { uri: definition.targetUri, range: definition.targetSelectionRange }
			: definition as Location;
		return `${path.basename(URI.parse(uri).fsPath)} ${start.line}:${start.character}-${end.line}:${end.character}`;
	});
}

test('#6252', async () => {
	await prepareDocument(
		'tsconfigProject/components.ts',
		'typescript',
		`import Foo from './empty.vue'; export { Foo };`,
	);

	assert.deepStrictEqual(
		await requestDefinition(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script setup lang="ts">
			import { Foo } from './components';
			</script>
			<template>
				<F|oo />
			</template>
		`,
		),
		['tsconfigProject/empty.vue:0:0-0:0'],
	);
});

const openedDocuments: TextDocument[] = [];

afterEach(async () => {
	const server = await getLanguageServer();
	for (const document of openedDocuments) {
		await server.close(document.uri);
	}
	openedDocuments.length = 0;
});

test('Narrowed setup binding', async () => {
	const content = `<script setup lang="ts">
const maybe = Math.random() ? 'a' : undefined;
</script>

<template>
	<div v-if="maybe">{{ maybe.toUpperCase() }}</div>
	<button @click="() => maybe" />
</template>

<style>
div { color: v-bind(maybe); }
</style>
`;
	for (const search of ['{{ maybe', '=> maybe', 'v-bind(maybe']) {
		const offset = content.indexOf(search) + search.length - 'maybe'.length;
		assert.deepStrictEqual(
			await requestDefinition(
				'tsconfigProject/fixture.vue',
				'vue',
				content.slice(0, offset) + '|' + content.slice(offset),
			),
			['tsconfigProject/fixture.vue:1:6-1:11'],
		);
	}
});

for (
	const [form, declaration] of [
		['array', `defineEmits(['foo', 'close'])`],
		['object', `defineEmits({ foo: null, close: null })`],
		['type', `defineEmits<{ foo: []; close: [] }>()`],
		['signature', `defineEmits<{ (e: 'foo'): void; (e: 'close'): void }>()`],
	] as const
) {
	test(`Event of defineEmits: ${form}`, async () => {
		const content = `<script setup lang="ts">
const emit = ${declaration};
emit('foo');
</script>
<template><p @click="$emit('foo')" /></template>`;
		const column = `const emit = ${declaration}`.indexOf('foo');
		for (const search of [`\nemit('`, `$emit('`]) {
			const offset = content.indexOf(search) + search.length;
			assert.deepStrictEqual(
				await requestDefinition(
					'tsconfigProject/fixture.vue',
					'vue',
					`${content.slice(0, offset)}|${content.slice(offset)}`,
				),
				[`tsconfigProject/fixture.vue:1:${column}-1:${column + 3}`],
			);
		}
	});
}

test('A listener leads to the event of a type that is no identifier', async () => {
	const child = `<script setup lang="ts">\ndefineEmits<{ 'update:foo': []; close: [] }>();\n</script>`;
	await prepareDocument('tsconfigProject/foo.vue', 'vue', child);
	const content = `<script setup lang="ts">
import Child from './foo.vue';
</script>
<template><Child @up|date:foo="() => {}" /></template>`;
	assert.deepStrictEqual(await requestDefinition('tsconfigProject/fixture.vue', 'vue', content), [
		'tsconfigProject/foo.vue:1:14-1:26',
	]);
});

async function requestDefinition(fileName: string, languageId: string, content: string) {
	const offset = content.indexOf('|');
	assert.ok(offset >= 0);
	content = content.slice(0, offset) + content.slice(offset + 1);

	const server = await getLanguageServer();
	let document = await prepareDocument(fileName, languageId, content);

	return formatLocations(
		await server.typescript('textDocument/definition', {
			textDocument: { uri: document.uri },
			position: document.positionAt(offset),
		}),
	);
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
