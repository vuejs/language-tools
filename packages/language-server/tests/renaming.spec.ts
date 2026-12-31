import type { TextDocument } from '@volar/language-server';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import type * as ts from 'typescript';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server.ts';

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
			'fixture.vue',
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
		{
			info: {
				canRename: true,
				displayName: "'foo'",
				fullDisplayName: "'foo'",
				kind: 'property',
				kindModifiers: '',
				triggerSpan: {
					end: {
						line: 3,
						offset: 28,
					},
					start: {
						line: 3,
						offset: 25,
					},
				},
			},
			locs: [
				{
					file: '${testWorkspacePath}/fixture.vue',
					locs: [
						{
							end: {
								line: 8,
								offset: 8,
							},
							start: {
								line: 8,
								offset: 5,
							},
						},
						{
							end: {
								line: 3,
								offset: 28,
							},
							start: {
								line: 3,
								offset: 25,
							},
						},
					],
				},
			],
		},
	);
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'fixture.vue',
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
		{
			info: {
				canRename: true,
				displayName: "'foo'",
				fullDisplayName: "__type.'foo'",
				kind: 'property',
				kindModifiers: '',
				triggerSpan: {
					end: {
						line: 3,
						offset: 20,
					},
					start: {
						line: 3,
						offset: 17,
					},
				},
			},
			locs: [
				{
					file: '${testWorkspacePath}/fixture.vue',
					locs: [
						{
							end: {
								line: 7,
								offset: 8,
							},
							start: {
								line: 7,
								offset: 5,
							},
						},
						{
							end: {
								line: 3,
								offset: 20,
							},
							start: {
								line: 3,
								offset: 17,
							},
						},
					],
				},
			],
		},
	);
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'fixture.vue',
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
		{
			info: {
				canRename: true,
				displayName: 'foo',
				fullDisplayName: 'foo',
				kind: 'const',
				kindModifiers: '',
				triggerSpan: {
					end: {
						line: 8,
						offset: 28,
					},
					start: {
						line: 8,
						offset: 25,
					},
				},
			},
			locs: [
				{
					file: '${testWorkspacePath}/fixture.vue',
					locs: [
						{
							contextEnd: {
								line: 3,
								offset: 18,
							},
							contextStart: {
								line: 3,
								offset: 4,
							},
							end: {
								line: 3,
								offset: 13,
							},
							start: {
								line: 3,
								offset: 10,
							},
						},
						{
							end: {
								line: 8,
								offset: 28,
							},
							start: {
								line: 8,
								offset: 25,
							},
						},
						{
							end: {
								line: 9,
								offset: 29,
							},
							start: {
								line: 9,
								offset: 26,
							},
						},
						{
							end: {
								line: 10,
								offset: 29,
							},
							start: {
								line: 10,
								offset: 26,
							},
						},
						{
							end: {
								line: 11,
								offset: 29,
							},
							start: {
								line: 11,
								offset: 26,
							},
						},
						{
							end: {
								line: 11,
								offset: 35,
							},
							start: {
								line: 11,
								offset: 32,
							},
						},
						{
							end: {
								line: 12,
								offset: 29,
							},
							start: {
								line: 12,
								offset: 26,
							},
						},
						{
							end: {
								line: 12,
								offset: 35,
							},
							start: {
								line: 12,
								offset: 32,
							},
						},
					],
				},
			],
		},
	);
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
		{
			info: {
				canRename: true,
				displayName: 'aaaBbb',
				fullDisplayName: '__object.aaaBbb',
				kind: 'property',
				kindModifiers: '',
				triggerSpan: {
					end: {
						line: 7,
						offset: 24,
					},
					start: {
						line: 7,
						offset: 18,
					},
				},
			},
			locs: [
				{
					file: '${testWorkspacePath}/tsconfigProject/fixture.vue',
					locs: [
						{
							contextEnd: {
								line: 7,
								offset: 32,
							},
							contextStart: {
								line: 7,
								offset: 18,
							},
							end: {
								line: 7,
								offset: 24,
							},
							start: {
								line: 7,
								offset: 18,
							},
						},
						{
							end: {
								line: 3,
								offset: 14,
							},
							start: {
								line: 3,
								offset: 8,
							},
						},
					],
				},
				{
					file: '${testWorkspacePath}/tsconfigProject/foo.vue',
					locs: [
						{
							end: {
								line: 3,
								offset: 18,
							},
							start: {
								line: 3,
								offset: 11,
							},
						},
						{
							end: {
								line: 4,
								offset: 17,
							},
							start: {
								line: 4,
								offset: 11,
							},
						},
					],
				},
			],
		},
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
		{
			info: {
				canRename: true,
				displayName: 'aaaBbb',
				fullDisplayName: '__type.aaaBbb',
				kind: 'property',
				kindModifiers: '',
				triggerSpan: {
					end: {
						line: 7,
						offset: 24,
					},
					start: {
						line: 7,
						offset: 18,
					},
				},
			},
			locs: [
				{
					file: '${testWorkspacePath}/tsconfigProject/fixture.vue',
					locs: [
						{
							contextEnd: {
								line: 7,
								offset: 32,
							},
							contextStart: {
								line: 7,
								offset: 18,
							},
							end: {
								line: 7,
								offset: 24,
							},
							start: {
								line: 7,
								offset: 18,
							},
						},
						{
							end: {
								line: 3,
								offset: 14,
							},
							start: {
								line: 3,
								offset: 8,
							},
						},
					],
				},
				{
					file: '${testWorkspacePath}/tsconfigProject/foo.vue',
					locs: [
						{
							end: {
								line: 3,
								offset: 18,
							},
							start: {
								line: 3,
								offset: 11,
							},
						},
						{
							end: {
								line: 4,
								offset: 17,
							},
							start: {
								line: 4,
								offset: 11,
							},
						},
					],
				},
			],
		},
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
		{
			file: '${testWorkspacePath}/tsconfigProject/fixture.vue',
			ranges: ['2:29-2:35', '3:7-3:13', '5:14-5:20'],
		},
		{
			file: '${testWorkspacePath}/tsconfigProject/foo.vue',
			ranges: ['4:17-4:24', '4:34-4:40'],
		},
	];
	await prepareDocument('tsconfigProject/foo.vue', 'vue', parent);
	for (const name of [`'aaaBbb`, `props.aaaBbb`, `{{ aaaBbb`]) {
		const { locs } = await requestRenameToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			child.replace(name, `${name}|`),
		);
		assert.deepStrictEqual(toRanges(locs), expected, name);
	}
	for (const name of ['aaa-bbb', ':aaaBbb']) {
		const { locs } = await requestRenameToTsServer('tsconfigProject/foo.vue', 'vue', parent.replace(name, `${name}|`));
		assert.deepStrictEqual(toRanges(locs), expected, name);
	}
});

const eventDeclarations: Record<string, string> = {
	array: `defineEmits(['«myEvent»', 'close'])`,
	object: `defineEmits({ «myEvent»: null, close: null })`,
	type: `defineEmits<{ «myEvent»: []; close: [] }>()`,
	signature: `defineEmits<{ (e: '«myEvent»'): void; (e: 'close'): void }>()`,
	'signature of many': `defineEmits<{ (e: '«myEvent»' | 'close'): void }>()`,
	'hyphenated array': `defineEmits(['«my-event»', 'close'])`,
	'hyphenated type': `defineEmits<{ '«my-event»': []; close: [] }>()`,
};

for (const [form, declaration] of Object.entries(eventDeclarations)) {
	test(`Component events: ${form}`, async () => {
		const name = form.startsWith('hyphenated') ? 'my-event' : 'myEvent';
		await assertRenamesAll({
			'tsconfigProject/fixture.vue': `<script lang="ts" setup>
const emit = ${declaration};
emit('«${name}»');
defineExpose({ go: (ok: boolean) => emit(ok ? '«${name}»' : 'close') });
function other(emit: (e: '${name}' | 'close') => void) {
	emit('${name}');
}
</script>
<template><a @click="$emit('«${name}»')" @blur="emit('«${name}»')" /></template>`,
			// TypeScript takes the equal strings of equal types for one
			'tsconfigProject/foo.vue': `<script lang="ts" setup>
const emit = ${declaration.replace(/[«»]/g, '')};
emit('${name}');
</script>`,
		});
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
		{
			info: {
				canRename: true,
				displayName: 'foo',
				fullDisplayName: 'foo',
				kind: 'const',
				kindModifiers: '',
				triggerSpan: {
					end: {
						line: 3,
						offset: 15,
					},
					start: {
						line: 3,
						offset: 12,
					},
				},
			},
			locs: [
				{
					file: '${testWorkspacePath}/tsconfigProject/fixture.vue',
					locs: [
						{
							contextEnd: {
								line: 7,
								offset: 22,
							},
							contextStart: {
								line: 7,
								offset: 4,
							},
							end: {
								line: 7,
								offset: 13,
							},
							start: {
								line: 7,
								offset: 10,
							},
						},
						{
							end: {
								line: 3,
								offset: 15,
							},
							start: {
								line: 3,
								offset: 12,
							},
						},
					],
				},
			],
		},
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
		{
			info: {
				canRename: true,
				displayName: 'foo',
				fullDisplayName: 'foo',
				kind: 'const',
				kindModifiers: '',
				triggerSpan: {
					end: {
						line: 3,
						offset: 15,
					},
					start: {
						line: 3,
						offset: 12,
					},
				},
			},
			locs: [
				{
					file: '${testWorkspacePath}/tsconfigProject/fixture.vue',
					locs: [
						{
							end: {
								line: 8,
								offset: 13,
							},
							start: {
								line: 8,
								offset: 10,
							},
						},
						{
							end: {
								line: 3,
								offset: 15,
							},
							start: {
								line: 3,
								offset: 12,
							},
						},
					],
				},
			],
		},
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
		{
			info: {
				canRename: true,
				displayName: 'foo',
				fullDisplayName: 'foo',
				kind: 'property',
				kindModifiers: '',
				triggerSpan: {
					end: {
						line: 3,
						offset: 11,
					},
					start: {
						line: 3,
						offset: 8,
					},
				},
			},
			locs: [
				{
					file: '${testWorkspacePath}/tsconfigProject/fixture.vue',
					locs: [
						{
							end: {
								line: 3,
								offset: 11,
							},
							start: {
								line: 3,
								offset: 8,
							},
						},
						{
							contextEnd: {
								line: 12,
								offset: 13,
							},
							contextStart: {
								line: 12,
								offset: 7,
							},
							end: {
								line: 12,
								offset: 10,
							},
							start: {
								line: 12,
								offset: 7,
							},
						},
					],
				},
			],
		},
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
		{
			info: {
				canRename: true,
				displayName: 'foo',
				fullDisplayName: 'foo',
				kind: 'const',
				kindModifiers: '',
				triggerSpan: {
					end: {
						line: 3,
						offset: 11,
					},
					start: {
						line: 3,
						offset: 8,
					},
				},
			},
			locs: [
				{
					file: '${testWorkspacePath}/tsconfigProject/fixture.vue',
					locs: [
						{
							contextEnd: {
								line: 7,
								offset: 18,
							},
							contextStart: {
								line: 7,
								offset: 4,
							},
							end: {
								line: 7,
								offset: 13,
							},
							start: {
								line: 7,
								offset: 10,
							},
						},
						{
							end: {
								line: 3,
								offset: 11,
							},
							start: {
								line: 3,
								offset: 8,
							},
						},
					],
				},
			],
		},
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
		{
			info: {
				canRename: true,
				displayName: 'AaBb',
				fullDisplayName: 'AaBb',
				kind: 'alias',
				kindModifiers: 'export',
				triggerSpan: {
					end: {
						line: 8,
						offset: 15,
					},
					start: {
						line: 8,
						offset: 11,
					},
				},
			},
			locs: [
				{
					file: '${testWorkspacePath}/tsconfigProject/fixture.vue',
					locs: [
						{
							contextEnd: {
								line: 8,
								offset: 35,
							},
							contextStart: {
								line: 8,
								offset: 4,
							},
							end: {
								line: 8,
								offset: 15,
							},
							start: {
								line: 8,
								offset: 11,
							},
						},
						{
							end: {
								line: 3,
								offset: 10,
							},
							start: {
								line: 3,
								offset: 6,
							},
						},
						{
							end: {
								line: 3,
								offset: 17,
							},
							start: {
								line: 3,
								offset: 13,
							},
						},
						{
							end: {
								line: 4,
								offset: 11,
							},
							start: {
								line: 4,
								offset: 6,
							},
						},
						{
							end: {
								line: 4,
								offset: 19,
							},
							start: {
								line: 4,
								offset: 14,
							},
						},
					],
				},
			],
		},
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
		{
			info: {
				canRename: true,
				displayName: 'Foo',
				fullDisplayName: '"vue".GlobalComponents.Foo',
				kind: 'property',
				kindModifiers: 'declare',
				triggerSpan: {
					end: {
						line: 5,
						offset: 9,
					},
					start: {
						line: 5,
						offset: 6,
					},
				},
			},
			locs: [
				{
					file: '${testWorkspacePath}/tsconfigProject/fixture.vue',
					locs: [
						{
							contextEnd: {
								line: 5,
								offset: 15,
							},
							contextStart: {
								line: 5,
								offset: 6,
							},
							end: {
								line: 5,
								offset: 9,
							},
							start: {
								line: 5,
								offset: 6,
							},
						},
						{
							end: {
								line: 11,
								offset: 9,
							},
							start: {
								line: 11,
								offset: 6,
							},
						},
						{
							end: {
								line: 11,
								offset: 15,
							},
							start: {
								line: 11,
								offset: 12,
							},
						},
					],
				},
			],
		},
	);
});

test('Import of the file itself', async () => {
	const { locs } = await requestRenameToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`<script lang="ts" setup>\nimport M|e from './fixture.vue';\n</script>\n<template><div><Me /><Fixture /></div></template>`,
	);
	assert.deepStrictEqual(toRanges(locs), [
		{ file: '${testWorkspacePath}/tsconfigProject/fixture.vue', ranges: ['2:8-2:10', '4:17-4:19'] },
	]);
});

test('#4673', async () => {
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'fixture.vue',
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
		{
			info: {
				canRename: true,
				displayName: 'styl',
				fullDisplayName: '__type.styl',
				kind: 'property',
				kindModifiers: '',
				triggerSpan: {
					end: {
						line: 9,
						offset: 22,
					},
					start: {
						line: 9,
						offset: 18,
					},
				},
			},
			locs: [
				{
					file: '${testWorkspacePath}/fixture.vue',
					locs: [
						{
							end: {
								line: 5,
								offset: 40,
							},
							start: {
								line: 5,
								offset: 36,
							},
						},
						{
							end: {
								line: 16,
								offset: 23,
							},
							start: {
								line: 16,
								offset: 19,
							},
						},
						{
							end: {
								line: 9,
								offset: 22,
							},
							start: {
								line: 9,
								offset: 18,
							},
						},
					],
				},
			],
		},
	);
});

test('Scoped Classes', async () => {
	assert.deepStrictEqual(
		await requestRenameToTsServer(
			'fixture.vue',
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
		{
			info: {
				canRename: true,
				displayName: "'foo'",
				fullDisplayName: "__type.'foo'",
				kind: 'property',
				kindModifiers: '',
				triggerSpan: {
					end: {
						line: 3,
						offset: 22,
					},
					start: {
						line: 3,
						offset: 19,
					},
				},
			},
			locs: [
				{
					file: '${testWorkspacePath}/fixture.vue',
					locs: [
						{
							end: {
								line: 8,
								offset: 8,
							},
							start: {
								line: 8,
								offset: 5,
							},
						},
						{
							end: {
								line: 3,
								offset: 22,
							},
							start: {
								line: 3,
								offset: 19,
							},
						},
						{
							end: {
								line: 4,
								offset: 23,
							},
							start: {
								line: 4,
								offset: 20,
							},
						},
						{
							end: {
								line: 4,
								offset: 32,
							},
							start: {
								line: 4,
								offset: 29,
							},
						},
						{
							end: {
								line: 5,
								offset: 23,
							},
							start: {
								line: 5,
								offset: 20,
							},
							suffixText: ': foo',
						},
					],
				},
			],
		},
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
		{
			info: {
				canRename: true,
				displayName: 'foo',
				fullDisplayName: '__type.foo',
				kind: 'property',
				kindModifiers: '',
				triggerSpan: {
					end: {
						line: 8,
						offset: 34,
					},
					start: {
						line: 8,
						offset: 31,
					},
				},
			},
			locs: [
				{
					file: '${testWorkspacePath}/tsconfigProject/fixture.vue',
					locs: [
						{
							end: {
								line: 8,
								offset: 34,
							},
							start: {
								line: 8,
								offset: 31,
							},
						},
						{
							end: {
								line: 3,
								offset: 16,
							},
							start: {
								line: 3,
								offset: 13,
							},
						},
					],
				},
			],
		},
	);
});

test('Same Name Shorthand', async () => {
	assert.deepStrictEqual(
		await requestRenameToTsServer(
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
		{
			info: {
				canRename: true,
				displayName: 'fooBar',
				fullDisplayName: '__object.fooBar',
				kind: 'property',
				kindModifiers: '',
				triggerSpan: {
					end: {
						line: 3,
						offset: 19,
					},
					start: {
						line: 3,
						offset: 12,
					},
				},
			},
			locs: [
				{
					file: '${testWorkspacePath}/tsconfigProject/fixture.vue',
					locs: [
						{
							contextEnd: {
								line: 8,
								offset: 21,
							},
							contextStart: {
								line: 8,
								offset: 4,
							},
							end: {
								line: 8,
								offset: 16,
							},
							start: {
								line: 8,
								offset: 10,
							},
						},
						{
							end: {
								line: 3,
								offset: 19,
							},
							prefixText: 'foo-bar="',
							start: {
								line: 3,
								offset: 12,
							},
							suffixText: '"',
						},
						{
							end: {
								line: 4,
								offset: 25,
							},
							prefixText: 'fooBar: ',
							start: {
								line: 4,
								offset: 19,
							},
						},
					],
				},
			],
		},
	);
	assert.deepStrictEqual(
		await requestRenameToTsServer(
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
		{
			info: {
				canRename: true,
				displayName: 'fooBar',
				fullDisplayName: '__type.fooBar',
				kind: 'property',
				kindModifiers: 'declare',
				triggerSpan: {
					end: {
						line: 9,
						offset: 11,
					},
					start: {
						line: 9,
						offset: 5,
					},
				},
			},
			locs: [
				{
					file: '${testWorkspacePath}/tsconfigProject/fixture.vue',
					locs: [
						{
							contextEnd: {
								line: 9,
								offset: 20,
							},
							contextStart: {
								line: 9,
								offset: 5,
							},
							end: {
								line: 9,
								offset: 11,
							},
							start: {
								line: 9,
								offset: 5,
							},
						},
						{
							end: {
								line: 3,
								offset: 19,
							},
							start: {
								line: 3,
								offset: 12,
							},
							suffixText: '="fooBar"',
						},
						{
							end: {
								line: 4,
								offset: 25,
							},
							start: {
								line: 4,
								offset: 19,
							},
							suffixText: ': fooBar',
						},
					],
				},
			],
		},
	);
});

test('Same Name Shorthand in another file', async () => {
	// the shorthand in the parent keeps binding its own `fooBar` when the prop is renamed from where it is declared
	const parent = `<script setup lang="ts">
import Child from './fixture.vue';
import { Comp } from './fixture';
const fooBar = 1;
</script>
<template>
<Child :foo-bar />
<Comp :foo-bar />
</template>
`;
	const parentFile = '${testWorkspacePath}/tsconfigProject/empty.vue';
	const parentEdits = (result: ts.server.protocol.RenameResponseBody) =>
		result.locs.find(({ file }) => file === parentFile)?.locs.map(({ start, prefixText, suffixText }) => ({
			line: start.line,
			prefixText,
			suffixText,
		}));

	await prepareDocument('tsconfigProject/empty.vue', 'vue', parent);
	await prepareDocument(
		'tsconfigProject/fixture.ts',
		'typescript',
		`export declare function Comp(props: { fooBar: number }): void;`,
	);

	// from a component
	assert.deepStrictEqual(
		parentEdits(
			await requestRenameToTsServer(
				'tsconfigProject/fixture.vue',
				'vue',
				`<script setup lang="ts">
defineProps<{ foo|Bar: number }>();
</script>
`,
			),
		),
		[{ line: 7, prefixText: undefined, suffixText: '="fooBar"' }],
	);

	// from a .ts file
	assert.deepStrictEqual(
		parentEdits(
			await requestRenameToTsServer(
				'tsconfigProject/fixture.ts',
				'typescript',
				`export declare function Comp(props: { foo|Bar: number }): void;`,
			),
		),
		[{ line: 8, prefixText: undefined, suffixText: '="fooBar"' }],
	);
});

// from #6280
test('#6237', async () => {
	await prepareDocument('tsconfigProject/constants.ts', 'typescript', 'export const options = { mode: 0 };');
	const result = await requestRenameToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`<script setup lang="ts">
import { options } from './constants';
</script>
<template>
<button @click="() => opt|ions.mode" />
<button @click="() => { options.mode; }" />
</template>`,
	);
	assert.strictEqual(result.info.canRename, true);
	assert.deepStrictEqual(toRanges(result.locs), [
		{
			file: '${testWorkspacePath}/tsconfigProject/constants.ts',
			ranges: ['1:14-1:21'],
		},
		{
			file: '${testWorkspacePath}/tsconfigProject/fixture.vue',
			ranges: ['2:10-2:17', '5:23-5:30', '6:25-6:32'],
		},
	]);
});

test('Narrowed setup binding', async () => {
	// the declaration, the reads of the template (one in a closure), and the read of the style
	const expected = [
		{
			file: '${testWorkspacePath}/tsconfigProject/fixture.vue',
			ranges: ['2:7-2:12', '6:13-6:18', '6:23-6:28', '7:24-7:29', '11:21-11:26'],
		},
	];
	for (
		const content of [
			`<script setup lang="ts">
const |maybe = Math.random() ? 'a' : undefined;
</script>

<template>
	<div v-if="maybe">{{ maybe.toUpperCase() }}</div>
	<button @click="() => maybe" />
</template>

<style>
div { color: v-bind(maybe); }
</style>
`,
			`<script setup lang="ts">
const maybe = Math.random() ? 'a' : undefined;
</script>

<template>
	<div v-if="maybe">{{ |maybe.toUpperCase() }}</div>
	<button @click="() => maybe" />
</template>

<style>
div { color: v-bind(maybe); }
</style>
`,
			`<script setup lang="ts">
const maybe = Math.random() ? 'a' : undefined;
</script>

<template>
	<div v-if="maybe">{{ maybe.toUpperCase() }}</div>
	<button @click="() => maybe" />
</template>

<style>
div { color: v-bind(|maybe); }
</style>
`,
		]
	) {
		const result = await requestRenameToTsServer('tsconfigProject/fixture.vue', 'vue', content);
		assert.strictEqual(result.info.canRename, true);
		assert.deepStrictEqual(toRanges(result.locs), expected);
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
	const result = await requestRenameToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		options.replace('{ myDir', '{ |myDir'),
	);
	assert.deepStrictEqual(toRanges(result.locs), [
		{ file: '${testWorkspacePath}/tsconfigProject/fixture.vue', ranges: ['2:7-2:12', '4:16-4:21'] },
	]);
	const setup = `<script setup lang="ts">
const vMyDir = { mounted() {} };
</script>

<template>
	<div v-my-dir></div>
</template>
`;
	const setupResult = await requestRenameToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		setup.replace('const vMyDir', 'const |vMyDir'),
	);
	assert.deepStrictEqual(toRanges(setupResult.locs), [
		{ file: '${testWorkspacePath}/tsconfigProject/fixture.vue', ranges: ['2:7-2:13'] },
	]);
});

function toRanges(locations: ts.server.protocol.SpanGroup[]) {
	return locations.map(({ file, locs }) => ({
		file,
		ranges: locs.map(({ start, end }) => [start.line, start.offset, end.line, end.offset])
			.sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!)
			.map(([line, offset, endLine, endOffset]) => `${line}:${offset}-${endLine}:${endOffset}`),
	})).sort((a, b) => a.file.localeCompare(b.file));
}

/**
 * Renames from each place between `«` and `»`, and expects each of these renames to change all of the places, and nothing
 * else in the files.
 */
async function assertRenamesAll(files: Record<string, string>) {
	const markRE = /«([^»]*)»/g;
	const server = await getLanguageServer();
	const starts: { file: string; position: number; name: string }[] = [];
	const expected: { file: string; ranges: string[] }[] = [];
	for (const [name, marked] of Object.entries(files)) {
		const document = await prepareDocument(name, 'vue', marked.replace(markRE, '$1'));
		const ranges = [...marked.matchAll(markRE)].map((match, i) => {
			const start = match.index - i * 2;
			const range = [start, start + match[1]!.length].map(offset => {
				const { line, character } = document.positionAt(offset);
				return `${line + 1}:${character + 1}`;
			}).join('-');
			starts.push({ file: URI.parse(document.uri).fsPath, position: start + 1, name: `${name}:${range}` });
			return range;
		});
		if (ranges.length) {
			expected.push({ file: '${testWorkspacePath}/' + name, ranges });
		}
	}
	expected.sort((a, b) => a.file.localeCompare(b.file));
	for (const { file, position, name } of starts) {
		const res = await server.tsserver.message({
			seq: server.nextSeq(),
			command: 'rename',
			arguments: { file, position, findInStrings: false, findInComments: false },
		});
		const { info, locs } = res.body as ts.server.protocol.RenameResponseBody;
		assert.deepStrictEqual(
			info.canRename
				? toRanges(locs.map(span => ({
					...span,
					file: '${testWorkspacePath}' + span.file.slice(testWorkspacePath.length),
				})))
				: info,
			expected,
			`from ${name}`,
		);
	}
}

test('Class name that a CSS module has twice', async () => {
	await assertRenamesAll({
		'tsconfigProject/fixture.vue': `<template><p :class="$style.«foo»" /></template>
<style module>
.«foo» { }
.«foo»:hover { }
.bar { }
</style>
<style module="other">
.foo { }
</style>`,
	});
});

test('Class name that the style writes with escapes', async () => {
	const refused = async (content: string) => {
		const { info, locs } = await requestRenameToTsServer('tsconfigProject/fixture.vue', 'vue', content);
		assert.deepStrictEqual(locs, []);
		assert.strictEqual(info.canRename, false);
		return info.localizedErrorMessage;
	};
	const message = String
		.raw`You cannot rename this class, because the style writes it with escapes, as '.md\:flex', where the new name would be without them.`;
	const scoped = String.raw`<style scoped>
.md\:flex { }
</style>`;
	assert.strictEqual(await refused(`<template><p class="md:|flex" /></template>\n${scoped}`), message);
	assert.strictEqual(await refused(`<template><p :class="{ 'md:|flex': true }" /></template>\n${scoped}`), message);
	assert.strictEqual(
		await refused(String.raw`<template><p :class="$style['md:|flex']" /></template>
<style module>
.md\:flex { }
</style>`),
		message,
	);
	// with one style that writes the name as it is
	assert.strictEqual(
		await refused(String.raw`<template><p class="|été" /></template>
<style scoped>
.été { }
.\e9 té { }
</style>`),
		String
			.raw`You cannot rename this class, because the style writes it with escapes, as '.\e9 té', where the new name would be without them.`,
	);
});

const openedDocuments: TextDocument[] = [];

test('Variable of a components or directives option in shorthand', async () => {
	const server = await getLanguageServer();
	const configure = (providePrefixAndSuffixTextForRename: true | null) =>
		server.tsserver.message({
			seq: server.nextSeq(),
			command: 'configure',
			arguments: { preferences: { providePrefixAndSuffixTextForRename } },
		});
	// as VS Code does
	await configure(true);
	try {
		for (const name of ['components', 'directives']) {
			const result = await requestRenameToTsServer(
				'tsconfigProject/fixture.vue',
				'vue',
				`<script lang="ts">
const |${name} = { foo: {} };
export default { ${name} };
</script>

<template><foo v-foo /></template>
`,
			);
			// the key stays: `{ components: renamed }`
			assert.deepStrictEqual(
				result.locs.flatMap(({ locs }: any) => locs).map(({ start, prefixText }: any) => [start.line, prefixText]),
				[[2, undefined], [3, `${name}: `]],
			);
		}
	}
	finally {
		// the other tests have no preference
		await configure(null);
	}
});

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
		{
			info: {
				canRename: true,
				displayName: 'count',
				fullDisplayName: 'count',
				kind: 'const',
				kindModifiers: '',
				triggerSpan: {
					end: {
						line: 3,
						offset: 13,
					},
					start: {
						line: 3,
						offset: 8,
					},
				},
			},
			locs: [
				{
					file: '${testWorkspacePath}/tsconfigProject/fixture.vue',
					locs: [
						{
							contextEnd: {
								line: 8,
								offset: 25,
							},
							contextStart: {
								line: 8,
								offset: 4,
							},
							end: {
								line: 8,
								offset: 15,
							},
							start: {
								line: 8,
								offset: 10,
							},
						},
						{
							end: {
								line: 3,
								offset: 13,
							},
							start: {
								line: 3,
								offset: 8,
							},
						},
					],
				},
			],
		},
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
		{
			info: {
				canRename: true,
				displayName: 'nums',
				fullDisplayName: 'nums',
				kind: 'const',
				kindModifiers: '',
				triggerSpan: {
					end: {
						line: 3,
						offset: 26,
					},
					start: {
						line: 3,
						offset: 22,
					},
				},
			},
			locs: [
				{
					file: '${testWorkspacePath}/tsconfigProject/fixture.vue',
					locs: [
						{
							contextEnd: {
								line: 8,
								offset: 35,
							},
							contextStart: {
								line: 8,
								offset: 4,
							},
							end: {
								line: 8,
								offset: 14,
							},
							start: {
								line: 8,
								offset: 10,
							},
						},
						{
							end: {
								line: 3,
								offset: 26,
							},
							start: {
								line: 3,
								offset: 22,
							},
						},
					],
				},
			],
		},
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
		{
			info: {
				canRename: true,
				displayName: 'count',
				fullDisplayName: 'count',
				kind: 'const',
				kindModifiers: '',
				triggerSpan: {
					end: {
						line: 3,
						offset: 26,
					},
					start: {
						line: 3,
						offset: 21,
					},
				},
			},
			locs: [
				{
					file: '${testWorkspacePath}/tsconfigProject/fixture.vue',
					locs: [
						{
							contextEnd: {
								line: 8,
								offset: 25,
							},
							contextStart: {
								line: 8,
								offset: 4,
							},
							end: {
								line: 8,
								offset: 15,
							},
							start: {
								line: 8,
								offset: 10,
							},
						},
						{
							end: {
								line: 3,
								offset: 26,
							},
							start: {
								line: 3,
								offset: 21,
							},
						},
					],
				},
			],
		},
	);

	// v-bind shorthand
	assert.deepStrictEqual(
		await requestRenameToTsServer(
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
		{
			info: {
				canRename: true,
				displayName: 'count',
				fullDisplayName: '__object.count',
				kind: 'property',
				kindModifiers: '',
				triggerSpan: {
					end: {
						line: 3,
						offset: 16,
					},
					start: {
						line: 3,
						offset: 11,
					},
				},
			},
			locs: [
				{
					file: '${testWorkspacePath}/tsconfigProject/fixture.vue',
					locs: [
						{
							contextEnd: {
								line: 8,
								offset: 25,
							},
							contextStart: {
								line: 8,
								offset: 4,
							},
							end: {
								line: 8,
								offset: 15,
							},
							start: {
								line: 8,
								offset: 10,
							},
						},
						{
							end: {
								line: 3,
								offset: 16,
							},
							prefixText: 'count="',
							start: {
								line: 3,
								offset: 11,
							},
							suffixText: '"',
						},
					],
				},
			],
		},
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
		{
			info: {
				canRename: true,
				displayName: 'nums',
				fullDisplayName: 'nums',
				kind: 'const',
				kindModifiers: '',
				triggerSpan: {
					end: {
						line: 3,
						offset: 44,
					},
					start: {
						line: 3,
						offset: 40,
					},
				},
			},
			locs: [
				{
					file: '${testWorkspacePath}/tsconfigProject/fixture.vue',
					locs: [
						{
							end: {
								line: 3,
								offset: 36,
							},
							start: {
								line: 3,
								offset: 32,
							},
						},
						{
							end: {
								line: 3,
								offset: 44,
							},
							start: {
								line: 3,
								offset: 40,
							},
						},
					],
				},
			],
		},
	);
});

test('#6186', async () => {
	const res1 = await requestRenameToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<script setup lang="ts">
		const foo = 1;
		</script>

		<template>
			{{ foo +|foo }}
		</template>
		`,
	);
	assert.deepStrictEqual(res1.locs.map((l: any) => l.file), ['${testWorkspacePath}/tsconfigProject/fixture.vue']);

	const res2 = await requestRenameToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<script setup lang="ts">
		const foo = 1;
		</script>

		<template>
			{{ |foo }}
		</template>
		`,
	);
	assert.deepStrictEqual(res2.locs.map((l: any) => l.file), ['${testWorkspacePath}/tsconfigProject/fixture.vue']);
});

afterEach(async () => {
	const server = await getLanguageServer();
	for (const document of openedDocuments) {
		await server.close(document.uri);
	}
	openedDocuments.length = 0;
});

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

	const res = await server.tsserver.message({
		seq: server.nextSeq(),
		command: 'rename',
		arguments: {
			file: URI.parse(document.uri).fsPath,
			position: offset,
			findInStrings: false,
			findInComments: false,
		},
	});

	assert.strictEqual(res!.success, true);

	for (const loc of res!.body.locs) {
		loc.file = '${testWorkspacePath}' + loc.file.slice(testWorkspacePath.length);
	}

	return res.body;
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

test('#6472', async () => {
	// renaming the variable leaves the tag of the void `<input>` and its declaration alone
	const result = await requestRenameToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`<script setup lang="ts">
const input = '';
</script>
<template>
<input :value="inp|ut">
</template>`,
	);
	assert.deepStrictEqual(toRanges(result.locs), [
		{
			file: '${testWorkspacePath}/tsconfigProject/fixture.vue',
			ranges: ['2:7-2:12', '5:16-5:21'],
		},
	]);
});
