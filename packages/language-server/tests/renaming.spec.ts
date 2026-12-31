import type { Range, TextDocument } from '@volar/language-server';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { URI } from 'vscode-uri';
import { formatLocations, getLanguageServer, testWorkspacePath } from './server.ts';

test('#2410', async () => {
	assert.deepStrictEqual(
		await requestRenameToVueServer('fixture.vue', 'vue', `<template><|h1></h1></template>`, 'h2'),
		{
			changes: {
				'file://${testWorkspacePath}/fixture.vue': [
					{
						newText: 'h2',
						range: {
							end: {
								character: 13,
								line: 0,
							},
							start: {
								character: 11,
								line: 0,
							},
						},
					},
					{
						newText: 'h2',
						range: {
							end: {
								character: 18,
								line: 0,
							},
							start: {
								character: 16,
								line: 0,
							},
						},
					},
				],
			},
		},
	);
	assert.deepStrictEqual(
		await requestRenameToVueServer('fixture.vue', 'vue', `<template><h1|></h1></template>`, 'h2'),
		{
			changes: {
				'file://${testWorkspacePath}/fixture.vue': [
					{
						newText: 'h2',
						range: {
							end: {
								character: 13,
								line: 0,
							},
							start: {
								character: 11,
								line: 0,
							},
						},
					},
					{
						newText: 'h2',
						range: {
							end: {
								character: 18,
								line: 0,
							},
							start: {
								character: 16,
								line: 0,
							},
						},
					},
				],
			},
		},
	);
});

test('CSS', async () => {
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<div :class="$style.foo|"></div>
			</template>

			<style module>
			/* .foo { } */
			.foo { }
			</style>

			<style module lang="scss">
			// .foo { }
			</style>
		`,
		),
		[
			'tsconfigProject/fixture.vue:2:24-2:27 -> NEW',
			'tsconfigProject/fixture.vue:7:4-7:7 -> NEW',
		],
	);
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script lang="ts" setup>
			const foo = 1;
			</script>

			<style>
			/* .bar { color: v-bind(foo); } */
			.bar { color: v-bind(foo|); }
			.bar { color: v-bind('foo'); }
			.bar { color: v-bind("foo"); }
			.bar { color: v-bind('foo + foo'); }
			.bar { color: v-bind("foo + foo"); }
			.bar { color: v-bind(); }
			</style>

			<style lang="scss">
			// .bar { color: v-bind(foo); }
			</style>
		`,
		),
		[
			'tsconfigProject/fixture.vue:10:25-10:28 -> NEW',
			'tsconfigProject/fixture.vue:10:31-10:34 -> NEW',
			'tsconfigProject/fixture.vue:11:25-11:28 -> NEW',
			'tsconfigProject/fixture.vue:11:31-11:34 -> NEW',
			'tsconfigProject/fixture.vue:2:9-2:12 -> NEW',
			'tsconfigProject/fixture.vue:7:24-7:27 -> NEW',
			'tsconfigProject/fixture.vue:8:25-8:28 -> NEW',
			'tsconfigProject/fixture.vue:9:25-9:28 -> NEW',
		],
	);
});

test('Scoped class names in a static class attribute', async () => {
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<div class="foo|"></div>
			</template>

			<style scoped>
			.foo { }
			</style>
		`,
		),
		['tsconfigProject/fixture.vue:2:16-2:19 -> NEW', 'tsconfigProject/fixture.vue:6:4-6:7 -> NEW'],
	);
});

test('The CSS service leaves the names TypeScript renames to it', async () => {
	const content = `
<script setup lang="ts">
const foo = 1;
</script>
<template><div :class="$style.mod"></div></template>
<style module>
.mod { color: v-bind(foo); }
</style>
<style>
.plain { }
</style>
`;
	const document = await prepareDocument('tsconfigProject/fixture.vue', 'vue', content);
	const server = await getLanguageServer();
	const prepareRename = (text: string) =>
		server.vueserver.connection.sendRequest('textDocument/prepareRename', {
			textDocument: { uri: document.uri },
			position: document.positionAt(content.indexOf(text) + 1),
		});
	assert.strictEqual(await prepareRename('mod {'), null);
	assert.strictEqual(await prepareRename('foo);'), null);
	assert.partialDeepStrictEqual(await prepareRename('plain'), {
		start: { line: 9, character: 0 },
		end: { line: 9, character: 6 },
	});
});

test('Component props', async () => {
	await prepareDocument(
		'tsconfigProject/foo.vue',
		'vue',
		`
		<template>
			<Comp :aaa-bbb="'foo'"></Comp>
			<Comp :aaaBbb="'foo'"></Comp>
		</template>

		<script lang="ts" setup>
		import Comp from './fixture.vue';
		</script>
	`,
	);
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				{{ aaaBbb }}
			</template>

			<script lang="ts" setup>
			defineProps({ aaaBbb|: String });
			</script>
		`,
		),
		[
			'tsconfigProject/fixture.vue:2:7-2:13 -> NEW',
			'tsconfigProject/fixture.vue:6:17-6:23 -> NEW',
			'tsconfigProject/foo.vue:3:10-3:16 -> NEW',
		],
	);
});

test('Component type props', async () => {
	await prepareDocument(
		'tsconfigProject/foo.vue',
		'vue',
		`
		<template>
			<Comp :aaa-bbb="'foo'"></Comp>
			<Comp :aaaBbb="'foo'"></Comp>
		</template>

		<script lang="ts" setup>
		import Comp from './fixture.vue';
		</script>
	`,
	);
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				{{ aaaBbb }}
			</template>

			<script lang="ts" setup>
			defineProps<{ aaaBbb|: String }>();
			</script>
		`,
		),
		[
			'tsconfigProject/fixture.vue:2:7-2:13 -> NEW',
			'tsconfigProject/fixture.vue:6:17-6:23 -> NEW',
			'tsconfigProject/foo.vue:3:10-3:16 -> NEW',
		],
	);
});

test('Component props in an array', async () => {
	const child = `<script lang="ts" setup>
const props = defineProps(['aaaBbb']);
props.aaaBbb;
</script>
<template>{{ aaaBbb }}</template>`;
	const parent = `<script lang="ts" setup>
import Comp from './fixture.vue';
</script>
<template><Comp aaa-bbb /><Comp :aaaBbb="1" /></template>`;
	const expected = [
		'tsconfigProject/fixture.vue:1:28-1:34 -> NEW',
		'tsconfigProject/fixture.vue:2:6-2:12 -> NEW',
		'tsconfigProject/fixture.vue:4:13-4:19 -> NEW',
		'tsconfigProject/foo.vue:3:16-3:23 -> NEW',
		'tsconfigProject/foo.vue:3:33-3:39 -> NEW',
	];
	await prepareDocument('tsconfigProject/foo.vue', 'vue', parent);
	for (const name of [`'aaaBbb`, `props.aaaBbb`, `{{ aaaBbb`]) {
		const changes = await requestCompletedRename('tsconfigProject/fixture.vue', 'vue', child.replace(name, `${name}|`));
		assert.deepStrictEqual(changes, expected, name);
	}
	for (const name of ['aaa-bbb', ':aaaBbb']) {
		const changes = await requestCompletedRename('tsconfigProject/foo.vue', 'vue', parent.replace(name, `${name}|`));
		assert.deepStrictEqual(changes, expected, name);
	}
});

const eventDeclarations: Record<string, (name: string) => string> = {
	array: name => `defineEmits(['${name}', 'close'])`,
	object: name => `defineEmits({ ${quote(name)}: null, close: null })`,
	type: name => `defineEmits<{ ${quote(name)}: []; close: [] }>()`,
	signature: name => `defineEmits<{ (e: '${name}'): void; (e: 'close'): void }>()`,
	'signature of many': name => `defineEmits<{ (e: '${name}' | 'close'): void }>()`,
};
/** A name with the marks of `assertRenamesAll` as the key of an object. */
function quote(name: string) {
	return name.includes('-') ? `'${name}'` : name;
}

for (const [form, declare] of Object.entries(eventDeclarations)) {
	for (const name of ['myEvent', 'my-event']) {
		test(`the event ${name} is renamed in its component only: ${form}`, async () => {
			const others = Object.fromEntries(
				// TypeScript takes the equal strings of equal types for one
				[...new Set([declare, eventDeclarations.array!, eventDeclarations.type!])].map((declare, i) => [
					`tsconfigProject/other${i}.vue`,
					`<script lang="ts" setup>\nconst emit = ${declare(name)};\nemit('${name}');\n</script>`,
				]),
			);
			await assertRenamesAll({
				'tsconfigProject/fixture.vue': `<script lang="ts" setup>
const emit = ${declare(`«${name}»`)};
emit('«${name}»');
defineExpose({ go: (ok: boolean) => emit(ok ? '«${name}»' : 'close') });
function other(emit: (e: '${name}' | 'close') => void) {
	emit('${name}');
}
</script>
<template><a @click="$emit('«${name}»')" @blur="emit('«${name}»')" /></template>`,
				...others,
			}, 'newEvent');
		});
	}
}

for (
	const [name, content] of [
		[
			'by another variable, in the scopes of the template',
			`<script lang="ts" setup>
const fire = defineEmits(['«myEvent»']);
</script>
<template>
	<a @click="fire('«myEvent»'); $emit('«myEvent»')" />
	<p v-for="item in 3" @click="() => { if (item) $emit('«myEvent»'); }">
		<a v-for="fire in [(e: 'myEvent') => e]" @click="fire('myEvent')">{{ $emit('«myEvent»') }}</a>
	</p>
</template>`,
		],
		[
			'without a variable',
			`<script lang="ts" setup>
defineEmits(['«myEvent»', 'close']);
</script>
<template><a @click="$emit('«myEvent»')" /></template>`,
		],
		[
			'without a variable, in an object',
			`<script lang="ts" setup>
defineEmits({ «myEvent»: (value: string) => !!value });
</script>
<template><a @click="$emit('«myEvent»', '')" /></template>`,
		],
		[
			'in JavaScript',
			`<script setup>
const emit = defineEmits(['«myEvent»', 'close']);
emit('«myEvent»');
</script>
<template><a @click="$emit('«myEvent»')" /></template>`,
		],
		[
			'of a generic component',
			`<script lang="ts" setup generic="T">
const emit = defineEmits<{ «myEvent»: [value: T] }>();
defineExpose({ go: (value: T) => emit('«myEvent»', value) });
</script>
<template><a @click="$emit('«myEvent»', null!)" /></template>`,
		],
		[
			'that a prop has the name of',
			`<script lang="ts" setup>
const props = defineProps<{ myEvent?: string }>();
const emit = defineEmits(['«myEvent»']);
emit('«myEvent»', props.myEvent);
</script>
<template><a :title="myEvent" @click="$emit('«myEvent»')" /></template>`,
		],
		[
			'with overloads',
			`<script lang="ts" setup>
const emit = defineEmits<{ (e: '«myEvent»', id: number): void; (e: '«myEvent»', id: string): void }>();
emit('«myEvent»', 1);
</script>
<template><a @click="$emit('«myEvent»', '')" /></template>`,
		],
		[
			'that is written with an escape and a character reference',
			String.raw`<script lang="ts" setup>
const emit = defineEmits(['«myEvent»', 'close']);
emit('«my\u0045vent»');
</script>
<template><a @click="$emit('«my&#69;vent»')" @blur="emit(&quot;«myEvent»&quot;)" /></template>`,
		],
	] as const
) {
	test(`an event is renamed at each place in its component: ${name}`, async () => {
		await assertRenamesAll({ 'tsconfigProject/fixture.vue': content }, 'new-event');
	});
}

test('an event of the type form is renamed with the listeners of its parents', async () => {
	await assertRenamesAll({
		'tsconfigProject/fixture.vue': `<script lang="ts" setup>
const emit = defineEmits<{ «myEvent»: [] }>();
emit('«myEvent»');
</script>`,
		'tsconfigProject/foo.vue': `<script lang="ts" setup>
import Child from './fixture.vue';
</script>
<template><Child @«myEvent»="() => {}" /></template>`,
	}, 'newEvent');
});

test('a rename of an equal string in a script leaves the events of the components', async () => {
	const component = (declaration: string) =>
		`<script lang="ts" setup>
const emit = ${declaration};
emit('myEvent');
</script>
<template><a @click="$emit('myEvent')" /></template>`;
	await assertRenamesAll({
		'tsconfigProject/kinds.ts': `export function open(kind: '«myEvent»' | 'close') {}\nopen('«myEvent»');`,
		'tsconfigProject/fixture.vue': component(`defineEmits(['myEvent', 'close'])`),
		'tsconfigProject/foo.vue': component(`defineEmits<{ myEvent: []; close: [] }>()`),
	}, 'newKind');
});

test('an event that an imported type declares is renamed in that type', async () => {
	await assertRenamesAll({
		'tsconfigProject/fixture.vue': `<script lang="ts" setup>
import type { Emits } from './events.ts';
const emit = defineEmits<Emits>();
emit('«myEvent»');
</script>
<template><a @click="$emit('«myEvent»')" /></template>`,
		'tsconfigProject/events.ts': `export interface Emits { «myEvent»: []; close: [] }`,
	}, 'newEvent');
});

for (
	const [name, content] of [
		["a name that is written in more than one way (it's)", `const emit = defineEmits(["^it's"]);\nemit('^it\\'s');`],
		[
			"a key that is written in more than one way (it's)",
			`const emit = defineEmits({ "^it's": null });\nemit("^it's");`,
		],
		[
			"a name in a signature that is written in more than one way (it's)",
			`const emit = defineEmits<{ (e: "^it's"): void }>();\nemit('^it\\'s');`,
		],
		// the prop keeps its name
		['the event of a model', `const emit = defineEmits(['^update:foo']);\nemit('^update:foo');`],
		['the event of a model in a type', `const emit = defineEmits<{ '^update:foo': [] }>();\nemit('^update:foo');`],
		[
			'the event of a model in a signature',
			`const emit = defineEmits<{ (e: '^update:foo'): void }>();\nemit('^update:foo');`,
		],
	] as const
) {
	test(`an event is not renamed at one place only: ${name}`, async () => {
		const marked = `<script lang="ts" setup>\n${content}\n</script>`;
		for (const { index } of marked.matchAll(/\^/g)) {
			const at = `${marked.slice(0, index)}|${marked.slice(index + 1)}`.replaceAll('^', '');
			assert.deepStrictEqual(await requestCompletedRename('tsconfigProject/fixture.vue', 'vue', at), [], at);
		}
	});
}

test('Component dynamic props', async () => {
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<div :[foo|]="123"></div>
			</template>

			<script lang="ts" setup>
			const foo = 'foo';
			</script>
		`,
		),
		[
			'tsconfigProject/fixture.vue:2:11-2:14 -> NEW',
			'tsconfigProject/fixture.vue:6:9-6:12 -> NEW',
		],
	);
});

test('#6176', async () => {
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<div :[foo|]="123"></div>
			</template>

			<script lang="ts" setup>
			import { useTemplateRef } from 'vue';
			const foo = useTemplateRef('foo');
			</script>
		`,
		),
		[
			'tsconfigProject/fixture.vue:2:11-2:14 -> NEW',
			'tsconfigProject/fixture.vue:7:9-7:12 -> NEW',
		],
	);
});

test('Component returns', async () => {
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				{{ foo| }}
			</template>

			<script lang="ts">
			import { defineComponent } from 'vue';

			export default defineComponent({
				setup() {
					return {
						foo: 1,
					};
				},
			});
			</script>
		`,
		),
		[
			'tsconfigProject/fixture.vue:11:6-11:9 -> NEW',
			'tsconfigProject/fixture.vue:2:7-2:10 -> NEW',
		],
	);
});

test('<script setup>', async () => {
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				{{ foo| }}
			</template>

			<script lang="ts" setup>
			const foo = 1;
			</script>
		`,
		),
		[
			'tsconfigProject/fixture.vue:2:7-2:10 -> NEW',
			'tsconfigProject/fixture.vue:6:9-6:12 -> NEW',
		],
	);
});

test('Component tags', async () => {
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<AaBb></AaBb>
				<aa-bb></aa-bb>
			</template>

			<script lang="ts" setup>
			import AaBb| from './empty.vue';
			</script>
		`,
		),
		[
			'tsconfigProject/fixture.vue:2:12-2:16 -> NEW',
			'tsconfigProject/fixture.vue:2:5-2:9 -> NEW',
			'tsconfigProject/fixture.vue:7:10-7:14 -> NEW',
		],
	);
});

test('Global component tags', async () => {
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script lang="ts" setup>
			declare module 'vue' {
				export interface GlobalComponents {
					Foo|: any;
				}
			}
			</script>

			<template>
				<Foo></Foo>
			</template>
		`,
		),
		[
			'tsconfigProject/fixture.vue:10:11-10:14 -> NEW',
			'tsconfigProject/fixture.vue:10:5-10:8 -> NEW',
			'tsconfigProject/fixture.vue:4:5-4:8 -> NEW',
		],
	);
	// by the name of the file
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script lang="ts" setup>
			declare module 'vue' {
				export interface GlobalComponents {
					Fixture: any;
				}
			}
			</script>

			<template>
				<Fixture|></Fixture>
			</template>
		`,
		),
		[
			'tsconfigProject/fixture.vue:10:15-10:22 -> NEW',
			'tsconfigProject/fixture.vue:10:5-10:12 -> NEW',
			'tsconfigProject/fixture.vue:4:5-4:12 -> NEW',
		],
	);
});

test('#4673', async () => {
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script setup lang="ts">
			import { useCssModule } from 'vue';
			const $style = useCssModule();
			const stylAlias = useCssModule('styl');
			</script>

			<template>
				<div :class="styl|.foo">{{  }}</div>
			</template>

			<style module>
			.foo { }
			</style>

			<style module="styl">
			.foo { }
			</style>
		`,
		),
		[
			'tsconfigProject/fixture.vue:15:18-15:22 -> NEW',
			'tsconfigProject/fixture.vue:4:35-4:39 -> NEW',
			'tsconfigProject/fixture.vue:8:17-8:21 -> NEW',
		],
	);
});

test('Scoped class names in :class from the template', async () => {
	for (const position of [`'|foo'`, `'foo|'`]) {
		assert.deepStrictEqual(
			await requestRenameToTsServer(
				'tsconfigProject/fixture.vue',
				'vue',
				`
			<template>
				<div :class="${position}"></div>
				<div :class="['foo', { 'foo': true }]"></div>
			</template>
			<style scoped>
			.foo { }
			</style>
		`,
			),
			[
				'tsconfigProject/fixture.vue:2:18-2:21 -> NEW',
				'tsconfigProject/fixture.vue:3:19-3:22 -> NEW',
				'tsconfigProject/fixture.vue:3:28-3:31 -> NEW',
				'tsconfigProject/fixture.vue:6:4-6:7 -> NEW',
			],
		);
	}
});

test('Scoped Classes', async () => {
	assert.deepStrictEqual(
		await requestCompletedRename(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<div :class="'foo|'"></div>
				<div :class="['foo', { 'foo': true }]"></div>
				<div :class="{ foo }"></div>
			</template>
			<style scoped>
			.foo { }
			</style>
		`,
		),
		[
			'tsconfigProject/fixture.vue:2:18-2:21 -> NEW',
			'tsconfigProject/fixture.vue:3:19-3:22 -> NEW',
			'tsconfigProject/fixture.vue:3:28-3:31 -> NEW',
			'tsconfigProject/fixture.vue:4:19-4:22 -> NEW: foo',
			'tsconfigProject/fixture.vue:7:4-7:7 -> NEW',
		],
	);
});

test('Scoped class names in :class from the style block', async () => {
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<div :class="'foo'"></div>
				<div :class="['foo', { 'foo': true }]"></div>
			</template>
			<style scoped>
			.fo|o { }
			</style>
		`,
		),
		[
			'tsconfigProject/fixture.vue:2:18-2:21 -> NEW',
			'tsconfigProject/fixture.vue:3:19-3:22 -> NEW',
			'tsconfigProject/fixture.vue:3:28-3:31 -> NEW',
			'tsconfigProject/fixture.vue:6:4-6:7 -> NEW',
		],
	);
});

test('Scoped class name shorthands in :class from the style block', async () => {
	assert.deepStrictEqual(
		await requestCompletedRename(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<div :class="'foo'"></div>
				<div :class="['foo', { 'foo': true }]"></div>
				<div :class="{ foo }"></div>
			</template>
			<style scoped>
			.fo|o { }
			</style>
		`,
		),
		[
			'tsconfigProject/fixture.vue:2:18-2:21 -> NEW',
			'tsconfigProject/fixture.vue:3:19-3:22 -> NEW',
			'tsconfigProject/fixture.vue:3:28-3:31 -> NEW',
			'tsconfigProject/fixture.vue:4:19-4:22 -> NEW: foo',
			'tsconfigProject/fixture.vue:7:4-7:7 -> NEW',
		],
	);
});

test('Template Ref', async () => {
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<a ref="foo"></a>
			</template>

			<script lang="ts" setup>
			import { useTemplateRef } from 'vue';
			const el = useTemplateRef('foo|');
			</script>
		`,
		),
		[
			'tsconfigProject/fixture.vue:2:12-2:15 -> NEW',
			'tsconfigProject/fixture.vue:7:30-7:33 -> NEW',
		],
	);
});

test('Same Name Shorthand', async () => {
	assert.deepStrictEqual(
		await requestCompletedRename(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<Comp :foo-bar| />
				{{ new Comp({ fooBar }) }}
			</template>

			<script lang="ts" setup>
			const fooBar = 1;
			</script>
		`,
		),
		[
			'tsconfigProject/fixture.vue:2:11-2:18 -> foo-bar="NEW"',
			'tsconfigProject/fixture.vue:3:18-3:24 -> fooBar: NEW',
			'tsconfigProject/fixture.vue:7:9-7:15 -> NEW',
		],
	);
	assert.deepStrictEqual(
		await requestCompletedRename(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<Comp :foo-bar />
				{{ new Comp({ fooBar }) }}
			</template>

			<script lang="ts" setup>
			declare function Comp(props: {
				fooBar|: number;
			}): void;
			</script>
		`,
		),
		[
			'tsconfigProject/fixture.vue:2:11-2:18 -> NEW="fooBar"',
			'tsconfigProject/fixture.vue:3:18-3:24 -> NEW: fooBar',
			'tsconfigProject/fixture.vue:8:4-8:10 -> NEW',
		],
	);
});

// from #6280: an imported binding that the template narrows, read in two closures
test('#6237', async () => {
	await prepareDocument('tsconfigProject/constants.ts', 'typescript', 'export const options = { mode: 0 };');
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`<script setup lang="ts">
import { options } from './constants';
</script>
<template>
<button @click="() => opt|ions.mode" />
<button @click="() => { options.mode; }" />
</template>`,
		),
		[
			'tsconfigProject/fixture.vue:1:9-1:16 -> options as NEW',
			'tsconfigProject/fixture.vue:4:22-4:29 -> NEW',
			'tsconfigProject/fixture.vue:5:24-5:31 -> NEW',
		],
	);
});

test('#6472', async () => {
	// renaming the variable leaves the tag of the void `<input>` and its declaration alone
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`<script setup lang="ts">
const input = '';
</script>
<template>
<input :value="inp|ut">
</template>`,
		),
		[
			'tsconfigProject/fixture.vue:1:6-1:11 -> NEW',
			'tsconfigProject/fixture.vue:4:15-4:20 -> NEW',
		],
	);
});

test('Narrowed setup binding', async () => {
	// the declaration, the reads of the template (one in a closure), and the read of the style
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
	for (const search of ['const maybe', '{{ maybe', 'v-bind(maybe']) {
		const offset = content.indexOf(search) + search.length - 'maybe'.length;
		assert.deepStrictEqual(
			await requestRenameToTsServer(
				'tsconfigProject/fixture.vue',
				'vue',
				content.slice(0, offset) + '|' + content.slice(offset),
			),
			[
				'tsconfigProject/fixture.vue:10:20-10:25 -> NEW',
				'tsconfigProject/fixture.vue:1:6-1:11 -> NEW',
				'tsconfigProject/fixture.vue:5:12-5:17 -> NEW',
				'tsconfigProject/fixture.vue:5:22-5:27 -> NEW',
				'tsconfigProject/fixture.vue:6:23-6:28 -> NEW',
			],
		);
	}
});

test('Directive', async () => {
	// A rename writes the new name as it is typed, which would not be a directive in the template
	// (`vFoo` for `v-foo`), so the template uses of a directive are not renamed; references reach them.
	const options = `<script lang="ts">
const myDir = { mounted() {} };
export default {
	directives: { myDir },
};
</script>

<template>
	<div v-my-dir></div>
</template>
`;
	assert.deepStrictEqual(
		await requestRenameToTsServer('tsconfigProject/fixture.vue', 'vue', options.replace('{ myDir', '{ |myDir')),
		[
			'tsconfigProject/fixture.vue:1:6-1:11 -> NEW',
			'tsconfigProject/fixture.vue:3:15-3:20 -> myDir: NEW',
		],
	);
	const setup = `<script setup lang="ts">
const vMyDir = { mounted() {} };
</script>

<template>
	<div v-my-dir></div>
</template>
`;
	assert.deepStrictEqual(
		await requestRenameToTsServer('tsconfigProject/fixture.vue', 'vue', setup.replace('const vMyDir', 'const |vMyDir')),
		['tsconfigProject/fixture.vue:1:6-1:12 -> NEW'],
	);
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			setup.replace('<div v-my-dir', '<div |v-my-dir'),
		),
		[],
	);
});

const openedDocuments: TextDocument[] = [];

test('Setup binding access positions', async () => {
	// interpolation read
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				{{ cou|nt }}
			</template>

			<script lang="ts" setup>
			import { ref } from 'vue';
			const count = ref(0);
			</script>
		`,
		),
		[
			'tsconfigProject/fixture.vue:2:7-2:12 -> NEW',
			'tsconfigProject/fixture.vue:7:9-7:14 -> NEW',
		],
	);

	// v-for source
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<div v-for="n in num|s">{{ n }}</div>
			</template>

			<script lang="ts" setup>
			import { ref } from 'vue';
			const nums = ref<number[]>([]);
			</script>
		`,
		),
		[
			'tsconfigProject/fixture.vue:2:21-2:25 -> NEW',
			'tsconfigProject/fixture.vue:7:9-7:13 -> NEW',
		],
	);

	// inline event handler write target
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<button @click="cou|nt++" />
			</template>

			<script lang="ts" setup>
			import { ref } from 'vue';
			const count = ref(0);
			</script>
		`,
		),
		[
			'tsconfigProject/fixture.vue:2:20-2:25 -> NEW',
			'tsconfigProject/fixture.vue:7:9-7:14 -> NEW',
		],
	);

	// inline for-of with a same-named loop variable: matches plain TS, which
	// binds the source to the loop declaration (TS2448), so rename covers the
	// loop variable's occurrences
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<button @click="for (const nums of nu|ms) {}" />
			</template>

			<script lang="ts" setup>
			import { ref } from 'vue';
			const nums = ref<number[]>([]);
			</script>
		`,
		),
		[
			'tsconfigProject/fixture.vue:2:31-2:35 -> NEW',
			'tsconfigProject/fixture.vue:2:39-2:43 -> NEW',
		],
	);
});

test('Setup binding access positions: v-bind shorthand', async () => {
	assert.deepStrictEqual(
		await requestCompletedRename(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<div :cou|nt />
			</template>

			<script lang="ts" setup>
			import { ref } from 'vue';
			const count = ref(0);
			</script>
		`,
		),
		[
			'tsconfigProject/fixture.vue:2:10-2:15 -> count="NEW"',
			'tsconfigProject/fixture.vue:7:9-7:14 -> NEW',
		],
	);
});

// The name of the argument is part of what a same-name shorthand says: `:NEW` is another argument, or none at all.
for (
	const [name, declaration, element] of [
		['the name of a slot outlet', `const name = ref('foo');`, '<slot :name />'],
		['the name of a slot outlet, from a constant', `const name = 'foo';`, '<slot :name />'],
		['the component of <component>', 'const is = shallowRef(Foo);', '<component :is />'],
	] as const
) {
	test(`a rename does not replace the argument of a same-name shorthand: ${name}`, async () => {
		assert.deepStrictEqual(
			await requestRenameToTsServer(
				'tsconfigProject/fixture.vue',
				'vue',
				`<script setup lang="ts">
import { ref, shallowRef } from 'vue';
import Foo from './empty.vue';
${declaration.replace('const ', 'const |')}
</script>
<template>${element}</template>`,
			),
			[`tsconfigProject/fixture.vue:3:6-3:${declaration.indexOf(' =')} -> NEW`],
		);
	});
}

for (
	const [name, interpolation, expected] of [
		['after an operator', '{{ foo +|foo }}', [
			'tsconfigProject/fixture.vue:2:8-2:11 -> NEW',
			'tsconfigProject/fixture.vue:6:11-6:14 -> NEW',
			'tsconfigProject/fixture.vue:6:6-6:9 -> NEW',
		]],
		['at the start of the expression', '{{ |foo }}', [
			'tsconfigProject/fixture.vue:2:8-2:11 -> NEW',
			'tsconfigProject/fixture.vue:6:6-6:9 -> NEW',
		]],
	] as const
) {
	test(`#6186 (${name})`, async () => {
		assert.deepStrictEqual(
			await requestRenameToTsServer(
				'tsconfigProject/fixture.vue',
				'vue',
				`
		<script setup lang="ts">
		const foo = 1;
		</script>

		<template>
			${interpolation}
		</template>
		`,
			),
			expected,
		);
	});
}

for (
	const [startTag, rest] of [
		['<script lang="ts">', ''],
		['<script lang="ts">', ' export default {};'],
		['<script setup lang="ts">', ''],
		['<script setup lang="ts" generic="T">', ''],
	] as const
) {
	test(`the name directly behind the start tag: ${startTag}…${rest}</script>`, async () => {
		const file = 'tsconfigProject/fixture.vue';
		const [first, second] = [0, 16].map(offset => startTag.length + offset).map(start =>
			`${file}:0:${start}-0:${start + 3}`
		);
		for (const code of ['|foo(); function foo() {}', 'foo(); function |foo() {}']) {
			assert.deepStrictEqual(
				await requestRenameToTsServer(file, 'vue', `${startTag}${code}${rest}</script>`),
				[`${first} -> NEW`, `${second} -> NEW`],
			);
		}

		const { uri } = await prepareDocument(file, 'vue', `${startTag}foo(); function foo() {}${rest}</script>`);
		const params = { textDocument: { uri }, position: { line: 0, character: startTag.length } };
		const { typescript } = await getLanguageServer();
		const hover = await typescript('textDocument/hover', params);
		assert.deepStrictEqual(formatLocations({ uri, range: hover.range }), [first]);
		assert.deepStrictEqual(formatLocations(await typescript('textDocument/definition', params)), [second]);
	});
}

// Generated code stands in the middle of the code of the user here, and its first name is not the one that is asked for.
for (
	const [name, content, expected] of [
		[
			'below the imports of a generic component',
			`<script setup lang="ts" generic="T">\nimport {} from 'vue';\n^foo();\nfunction ^foo() {}\n</script>`,
			['2:0-2:3', '3:9-3:12'],
		],
		[
			'behind `export default`',
			`<script lang="ts">\nconst ^options = {};\nexport default ^options;\n</script>\n\n<template><div /></template>`,
			['1:6-1:13', '2:15-2:22'],
		],
	] as const
) {
	test(`the name ${name}`, async () => {
		for (const place of content.matchAll(/\^/g)) {
			const marked = `${content.slice(0, place.index)}|${content.slice(place.index + 1)}`.replaceAll('^', '');
			assert.deepStrictEqual(
				await requestRenameToTsServer('tsconfigProject/fixture.vue', 'vue', marked),
				expected.map(range => `tsconfigProject/fixture.vue:${range} -> NEW`),
			);
		}
	});
}

afterEach(async () => {
	const server = await getLanguageServer();
	for (const document of openedDocuments) {
		await server.close(document.uri);
	}
	openedDocuments.length = 0;
});

test('the variable of the `components` and of the `directives` option in shorthand', async () => {
	const file = 'tsconfigProject/fixture.vue';
	for (const name of ['components', 'directives']) {
		const content =
			`<script lang="ts">\nconst ^${name} = { foo: {} };\nexport default { ^${name} };\n</script>\n\n<template><foo v-foo /></template>`;
		for (const place of content.matchAll(/\^/g)) {
			const marked = `${content.slice(0, place.index)}|${content.slice(place.index + 1)}`.replaceAll('^', '');
			assert.deepStrictEqual(await requestRenameToTsServer(file, 'vue', marked), [
				`${file}:1:6-1:16 -> NEW`,
				// the option keeps its name
				`${file}:2:17-2:27 -> ${name}: NEW`,
			]);
		}
	}
});

/**
 * Renames from each place between `«` and `»`, and expects each of these renames to write `newName` at all of the places, and
 * nothing else.
 */
async function assertRenamesAll(files: Record<string, string>, newName: string) {
	const starts: { document: TextDocument; offset: number; isQuoted: boolean }[] = [];
	const expected: string[] = [];
	for (const [fileName, marked] of Object.entries(files)) {
		const content = marked.replace(/[«»]/g, '');
		const document = await prepareDocument(fileName, fileName.endsWith('.ts') ? 'typescript' : 'vue', content);
		for (const [i, { index, 0: { length } }] of [...marked.matchAll(/«[^»]*»/g)].entries()) {
			const offset = index - i * 2;
			starts.push({ document, offset, isQuoted: /['"]/.test(content[offset - 1]!) });
			const range = { start: document.positionAt(offset), end: document.positionAt(offset + length - 2) };
			expected.push(`${formatLocations({ uri: document.uri, range })[0]} -> ${newName}`);
		}
	}
	expected.sort();
	const { rename } = await getLanguageServer();
	for (const { document, offset, isQuoted } of starts) {
		// also at the quote of a string
		for (const at of [...isQuoted ? [offset - 1] : [], offset, offset + 1]) {
			const position = document.positionAt(at);
			assert.deepStrictEqual(
				formatChanges(await rename(document.uri, position, newName)),
				expected,
				`from ${formatLocations({ uri: document.uri, range: { start: position, end: position } })[0]}`,
			);
		}
	}
}

async function requestRenameToVueServer(fileName: string, languageId: string, _content: string, newName: string) {
	const offset = _content.indexOf('|');
	assert.ok(offset >= 0);
	const content = _content.slice(0, offset) + _content.slice(offset + 1);

	const server = await getLanguageServer();
	let document = await prepareDocument(fileName, languageId, content);

	const position = document.positionAt(offset);
	const edit = await server.vueserver.sendRenameRequest(document.uri, position, newName);
	assert.notStrictEqual(edit?.changes, undefined);

	for (const [uri, edits] of Object.entries(edit!.changes!)) {
		delete edit!.changes![uri];
		edit!.changes!['file://${testWorkspacePath}' + uri.slice(URI.file(testWorkspacePath).toString().length)] = edits;
	}

	return edit;
}

async function requestRenameToTsServer(fileName: string, languageId: string, _content: string) {
	const offset = _content.indexOf('|');
	assert.ok(offset >= 0);
	const content = _content.slice(0, offset) + _content.slice(offset + 1);

	const server = await getLanguageServer();
	let document = await prepareDocument(fileName, languageId, content);

	const edit = await server.typescript('textDocument/rename', {
		textDocument: { uri: document.uri },
		position: document.positionAt(offset),
		newName: 'NEW',
	});
	return formatChanges(edit?.changes ?? {});
}

/** The edits of TypeScript and those that the Vue language server adds, which an editor applies. */
async function requestCompletedRename(fileName: string, languageId: string, _content: string) {
	const offset = _content.indexOf('|');
	assert.ok(offset >= 0);
	const document = await prepareDocument(fileName, languageId, _content.slice(0, offset) + _content.slice(offset + 1));
	return formatChanges(await (await getLanguageServer()).rename(document.uri, document.positionAt(offset), 'NEW'));
}

function formatChanges(changes: Record<string, { range: Range; newText: string }[]>) {
	return Object.entries(changes)
		.flatMap(([uri, edits]) => edits.map(({ range, newText }) => `${formatLocations({ uri, range })[0]} -> ${newText}`))
		.sort();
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
