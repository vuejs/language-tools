import type { TextDocument } from '@volar/language-server';
import type * as ts from 'typescript';
import { afterEach, expect, test } from 'vitest';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server';

test('#2410', async () => {
	expect(
		await requestRenameToVueServer('fixture.vue', 'vue', `<template><|h1></h1></template>`, 'h2'),
	).toMatchInlineSnapshot(`
			{
			  "changes": {
			    "file://\${testWorkspacePath}/fixture.vue": [
			      {
			        "newText": "h2",
			        "range": {
			          "end": {
			            "character": 18,
			            "line": 0,
			          },
			          "start": {
			            "character": 16,
			            "line": 0,
			          },
			        },
			      },
			      {
			        "newText": "h2",
			        "range": {
			          "end": {
			            "character": 13,
			            "line": 0,
			          },
			          "start": {
			            "character": 11,
			            "line": 0,
			          },
			        },
			      },
			    ],
			  },
			}
		`);
	expect(
		await requestRenameToVueServer('fixture.vue', 'vue', `<template><h1|></h1></template>`, 'h2'),
	).toMatchInlineSnapshot(`
			{
			  "changes": {
			    "file://\${testWorkspacePath}/fixture.vue": [
			      {
			        "newText": "h2",
			        "range": {
			          "end": {
			            "character": 18,
			            "line": 0,
			          },
			          "start": {
			            "character": 16,
			            "line": 0,
			          },
			        },
			      },
			      {
			        "newText": "h2",
			        "range": {
			          "end": {
			            "character": 13,
			            "line": 0,
			          },
			          "start": {
			            "character": 11,
			            "line": 0,
			          },
			        },
			      },
			    ],
			  },
			}
		`);
});

test('CSS', async () => {
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "info": {
		    "canRename": true,
		    "displayName": "'foo'",
		    "fullDisplayName": "'foo'",
		    "kind": "property",
		    "kindModifiers": "",
		    "triggerSpan": {
		      "end": {
		        "line": 3,
		        "offset": 28,
		      },
		      "start": {
		        "line": 3,
		        "offset": 25,
		      },
		    },
		  },
		  "locs": [
		    {
		      "file": "\${testWorkspacePath}/fixture.vue",
		      "locs": [
		        {
		          "end": {
		            "line": 3,
		            "offset": 28,
		          },
		          "start": {
		            "line": 3,
		            "offset": 25,
		          },
		        },
		        {
		          "end": {
		            "line": 8,
		            "offset": 8,
		          },
		          "start": {
		            "line": 8,
		            "offset": 5,
		          },
		        },
		      ],
		    },
		  ],
		}
	`);
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "info": {
		    "canRename": true,
		    "displayName": "'foo'",
		    "fullDisplayName": "__type.'foo'",
		    "kind": "property",
		    "kindModifiers": "",
		    "triggerSpan": {
		      "end": {
		        "line": 3,
		        "offset": 20,
		      },
		      "start": {
		        "line": 3,
		        "offset": 17,
		      },
		    },
		  },
		  "locs": [
		    {
		      "file": "\${testWorkspacePath}/fixture.vue",
		      "locs": [
		        {
		          "end": {
		            "line": 3,
		            "offset": 20,
		          },
		          "start": {
		            "line": 3,
		            "offset": 17,
		          },
		        },
		        {
		          "end": {
		            "line": 7,
		            "offset": 8,
		          },
		          "start": {
		            "line": 7,
		            "offset": 5,
		          },
		        },
		      ],
		    },
		  ],
		}
	`);
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "info": {
		    "canRename": true,
		    "displayName": "foo",
		    "fullDisplayName": "foo",
		    "kind": "const",
		    "kindModifiers": "",
		    "triggerSpan": {
		      "end": {
		        "line": 8,
		        "offset": 28,
		      },
		      "start": {
		        "line": 8,
		        "offset": 25,
		      },
		    },
		  },
		  "locs": [
		    {
		      "file": "\${testWorkspacePath}/fixture.vue",
		      "locs": [
		        {
		          "end": {
		            "line": 12,
		            "offset": 35,
		          },
		          "start": {
		            "line": 12,
		            "offset": 32,
		          },
		        },
		        {
		          "end": {
		            "line": 12,
		            "offset": 29,
		          },
		          "start": {
		            "line": 12,
		            "offset": 26,
		          },
		        },
		        {
		          "end": {
		            "line": 11,
		            "offset": 35,
		          },
		          "start": {
		            "line": 11,
		            "offset": 32,
		          },
		        },
		        {
		          "end": {
		            "line": 11,
		            "offset": 29,
		          },
		          "start": {
		            "line": 11,
		            "offset": 26,
		          },
		        },
		        {
		          "end": {
		            "line": 10,
		            "offset": 29,
		          },
		          "start": {
		            "line": 10,
		            "offset": 26,
		          },
		        },
		        {
		          "end": {
		            "line": 9,
		            "offset": 29,
		          },
		          "start": {
		            "line": 9,
		            "offset": 26,
		          },
		        },
		        {
		          "end": {
		            "line": 8,
		            "offset": 28,
		          },
		          "start": {
		            "line": 8,
		            "offset": 25,
		          },
		        },
		        {
		          "contextEnd": {
		            "line": 3,
		            "offset": 18,
		          },
		          "contextStart": {
		            "line": 3,
		            "offset": 4,
		          },
		          "end": {
		            "line": 3,
		            "offset": 13,
		          },
		          "start": {
		            "line": 3,
		            "offset": 10,
		          },
		        },
		      ],
		    },
		  ],
		}
	`);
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
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "info": {
		    "canRename": true,
		    "displayName": "aaaBbb",
		    "fullDisplayName": "__object.aaaBbb",
		    "kind": "property",
		    "kindModifiers": "",
		    "triggerSpan": {
		      "end": {
		        "line": 7,
		        "offset": 24,
		      },
		      "start": {
		        "line": 7,
		        "offset": 18,
		      },
		    },
		  },
		  "locs": [
		    {
		      "file": "\${testWorkspacePath}/tsconfigProject/foo.vue",
		      "locs": [
		        {
		          "end": {
		            "line": 4,
		            "offset": 17,
		          },
		          "start": {
		            "line": 4,
		            "offset": 11,
		          },
		        },
		        {
		          "end": {
		            "line": 3,
		            "offset": 18,
		          },
		          "start": {
		            "line": 3,
		            "offset": 11,
		          },
		        },
		      ],
		    },
		    {
		      "file": "\${testWorkspacePath}/tsconfigProject/fixture.vue",
		      "locs": [
		        {
		          "contextEnd": {
		            "line": 7,
		            "offset": 32,
		          },
		          "contextStart": {
		            "line": 7,
		            "offset": 18,
		          },
		          "end": {
		            "line": 7,
		            "offset": 24,
		          },
		          "start": {
		            "line": 7,
		            "offset": 18,
		          },
		        },
		        {
		          "end": {
		            "line": 3,
		            "offset": 14,
		          },
		          "start": {
		            "line": 3,
		            "offset": 8,
		          },
		        },
		      ],
		    },
		  ],
		}
	`);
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
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "info": {
		    "canRename": true,
		    "displayName": "aaaBbb",
		    "fullDisplayName": "__type.aaaBbb",
		    "kind": "property",
		    "kindModifiers": "",
		    "triggerSpan": {
		      "end": {
		        "line": 7,
		        "offset": 24,
		      },
		      "start": {
		        "line": 7,
		        "offset": 18,
		      },
		    },
		  },
		  "locs": [
		    {
		      "file": "\${testWorkspacePath}/tsconfigProject/foo.vue",
		      "locs": [
		        {
		          "end": {
		            "line": 4,
		            "offset": 17,
		          },
		          "start": {
		            "line": 4,
		            "offset": 11,
		          },
		        },
		        {
		          "end": {
		            "line": 3,
		            "offset": 18,
		          },
		          "start": {
		            "line": 3,
		            "offset": 11,
		          },
		        },
		      ],
		    },
		    {
		      "file": "\${testWorkspacePath}/tsconfigProject/fixture.vue",
		      "locs": [
		        {
		          "end": {
		            "line": 3,
		            "offset": 14,
		          },
		          "start": {
		            "line": 3,
		            "offset": 8,
		          },
		        },
		        {
		          "contextEnd": {
		            "line": 7,
		            "offset": 32,
		          },
		          "contextStart": {
		            "line": 7,
		            "offset": 18,
		          },
		          "end": {
		            "line": 7,
		            "offset": 24,
		          },
		          "start": {
		            "line": 7,
		            "offset": 18,
		          },
		        },
		      ],
		    },
		  ],
		}
	`);
});

test('Component dynamic props', async () => {
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "info": {
		    "canRename": true,
		    "displayName": "foo",
		    "fullDisplayName": "foo",
		    "kind": "const",
		    "kindModifiers": "",
		    "triggerSpan": {
		      "end": {
		        "line": 3,
		        "offset": 15,
		      },
		      "start": {
		        "line": 3,
		        "offset": 12,
		      },
		    },
		  },
		  "locs": [
		    {
		      "file": "\${testWorkspacePath}/tsconfigProject/fixture.vue",
		      "locs": [
		        {
		          "end": {
		            "line": 3,
		            "offset": 15,
		          },
		          "start": {
		            "line": 3,
		            "offset": 12,
		          },
		        },
		        {
		          "contextEnd": {
		            "line": 7,
		            "offset": 22,
		          },
		          "contextStart": {
		            "line": 7,
		            "offset": 4,
		          },
		          "end": {
		            "line": 7,
		            "offset": 13,
		          },
		          "start": {
		            "line": 7,
		            "offset": 10,
		          },
		        },
		      ],
		    },
		  ],
		}
	`);
});

test('#6176', async () => {
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "info": {
		    "canRename": true,
		    "displayName": "foo",
		    "fullDisplayName": "foo",
		    "kind": "const",
		    "kindModifiers": "",
		    "triggerSpan": {
		      "end": {
		        "line": 3,
		        "offset": 15,
		      },
		      "start": {
		        "line": 3,
		        "offset": 12,
		      },
		    },
		  },
		  "locs": [
		    {
		      "file": "\${testWorkspacePath}/tsconfigProject/fixture.vue",
		      "locs": [
		        {
		          "end": {
		            "line": 3,
		            "offset": 15,
		          },
		          "start": {
		            "line": 3,
		            "offset": 12,
		          },
		        },
		        {
		          "end": {
		            "line": 8,
		            "offset": 13,
		          },
		          "start": {
		            "line": 8,
		            "offset": 10,
		          },
		        },
		      ],
		    },
		  ],
		}
	`);
});

test('Component returns', async () => {
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "info": {
		    "canRename": true,
		    "displayName": "foo",
		    "fullDisplayName": "foo",
		    "kind": "property",
		    "kindModifiers": "",
		    "triggerSpan": {
		      "end": {
		        "line": 3,
		        "offset": 11,
		      },
		      "start": {
		        "line": 3,
		        "offset": 8,
		      },
		    },
		  },
		  "locs": [
		    {
		      "file": "\${testWorkspacePath}/tsconfigProject/fixture.vue",
		      "locs": [
		        {
		          "contextEnd": {
		            "line": 12,
		            "offset": 13,
		          },
		          "contextStart": {
		            "line": 12,
		            "offset": 7,
		          },
		          "end": {
		            "line": 12,
		            "offset": 10,
		          },
		          "start": {
		            "line": 12,
		            "offset": 7,
		          },
		        },
		        {
		          "end": {
		            "line": 3,
		            "offset": 11,
		          },
		          "start": {
		            "line": 3,
		            "offset": 8,
		          },
		        },
		      ],
		    },
		  ],
		}
	`);
});

test('<script setup>', async () => {
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "info": {
		    "canRename": true,
		    "displayName": "foo",
		    "fullDisplayName": "foo",
		    "kind": "const",
		    "kindModifiers": "",
		    "triggerSpan": {
		      "end": {
		        "line": 3,
		        "offset": 11,
		      },
		      "start": {
		        "line": 3,
		        "offset": 8,
		      },
		    },
		  },
		  "locs": [
		    {
		      "file": "\${testWorkspacePath}/tsconfigProject/fixture.vue",
		      "locs": [
		        {
		          "end": {
		            "line": 3,
		            "offset": 11,
		          },
		          "start": {
		            "line": 3,
		            "offset": 8,
		          },
		        },
		        {
		          "contextEnd": {
		            "line": 7,
		            "offset": 18,
		          },
		          "contextStart": {
		            "line": 7,
		            "offset": 4,
		          },
		          "end": {
		            "line": 7,
		            "offset": 13,
		          },
		          "start": {
		            "line": 7,
		            "offset": 10,
		          },
		        },
		      ],
		    },
		  ],
		}
	`);
});

test('Component tags', async () => {
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "info": {
		    "canRename": true,
		    "displayName": "AaBb",
		    "fullDisplayName": "AaBb",
		    "kind": "alias",
		    "kindModifiers": "export",
		    "triggerSpan": {
		      "end": {
		        "line": 8,
		        "offset": 15,
		      },
		      "start": {
		        "line": 8,
		        "offset": 11,
		      },
		    },
		  },
		  "locs": [
		    {
		      "file": "\${testWorkspacePath}/tsconfigProject/fixture.vue",
		      "locs": [
		        {
		          "end": {
		            "line": 4,
		            "offset": 19,
		          },
		          "start": {
		            "line": 4,
		            "offset": 14,
		          },
		        },
		        {
		          "end": {
		            "line": 4,
		            "offset": 11,
		          },
		          "start": {
		            "line": 4,
		            "offset": 6,
		          },
		        },
		        {
		          "end": {
		            "line": 3,
		            "offset": 17,
		          },
		          "start": {
		            "line": 3,
		            "offset": 13,
		          },
		        },
		        {
		          "end": {
		            "line": 3,
		            "offset": 10,
		          },
		          "start": {
		            "line": 3,
		            "offset": 6,
		          },
		        },
		        {
		          "contextEnd": {
		            "line": 8,
		            "offset": 35,
		          },
		          "contextStart": {
		            "line": 8,
		            "offset": 4,
		          },
		          "end": {
		            "line": 8,
		            "offset": 15,
		          },
		          "start": {
		            "line": 8,
		            "offset": 11,
		          },
		        },
		      ],
		    },
		  ],
		}
	`);
});

test('Global component tags', async () => {
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "info": {
		    "canRename": true,
		    "displayName": "Foo",
		    "fullDisplayName": ""vue".GlobalComponents.Foo",
		    "kind": "property",
		    "kindModifiers": "declare",
		    "triggerSpan": {
		      "end": {
		        "line": 5,
		        "offset": 9,
		      },
		      "start": {
		        "line": 5,
		        "offset": 6,
		      },
		    },
		  },
		  "locs": [
		    {
		      "file": "\${testWorkspacePath}/tsconfigProject/fixture.vue",
		      "locs": [
		        {
		          "end": {
		            "line": 11,
		            "offset": 15,
		          },
		          "start": {
		            "line": 11,
		            "offset": 12,
		          },
		        },
		        {
		          "end": {
		            "line": 11,
		            "offset": 9,
		          },
		          "start": {
		            "line": 11,
		            "offset": 6,
		          },
		        },
		        {
		          "contextEnd": {
		            "line": 5,
		            "offset": 15,
		          },
		          "contextStart": {
		            "line": 5,
		            "offset": 6,
		          },
		          "end": {
		            "line": 5,
		            "offset": 9,
		          },
		          "start": {
		            "line": 5,
		            "offset": 6,
		          },
		        },
		      ],
		    },
		  ],
		}
	`);
});

test('#4673', async () => {
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "info": {
		    "canRename": true,
		    "displayName": "styl",
		    "fullDisplayName": "__type.styl",
		    "kind": "property",
		    "kindModifiers": "",
		    "triggerSpan": {
		      "end": {
		        "line": 9,
		        "offset": 22,
		      },
		      "start": {
		        "line": 9,
		        "offset": 18,
		      },
		    },
		  },
		  "locs": [
		    {
		      "file": "\${testWorkspacePath}/fixture.vue",
		      "locs": [
		        {
		          "end": {
		            "line": 9,
		            "offset": 22,
		          },
		          "start": {
		            "line": 9,
		            "offset": 18,
		          },
		        },
		        {
		          "end": {
		            "line": 16,
		            "offset": 23,
		          },
		          "start": {
		            "line": 16,
		            "offset": 19,
		          },
		        },
		        {
		          "end": {
		            "line": 5,
		            "offset": 40,
		          },
		          "start": {
		            "line": 5,
		            "offset": 36,
		          },
		        },
		      ],
		    },
		  ],
		}
	`);
});

test('Scoped Classes', async () => {
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "info": {
		    "canRename": true,
		    "displayName": "'foo'",
		    "fullDisplayName": "__type.'foo'",
		    "kind": "property",
		    "kindModifiers": "",
		    "triggerSpan": {
		      "end": {
		        "line": 3,
		        "offset": 22,
		      },
		      "start": {
		        "line": 3,
		        "offset": 19,
		      },
		    },
		  },
		  "locs": [
		    {
		      "file": "\${testWorkspacePath}/fixture.vue",
		      "locs": [
		        {
		          "end": {
		            "line": 5,
		            "offset": 23,
		          },
		          "start": {
		            "line": 5,
		            "offset": 20,
		          },
		          "suffixText": ": foo",
		        },
		        {
		          "end": {
		            "line": 4,
		            "offset": 32,
		          },
		          "start": {
		            "line": 4,
		            "offset": 29,
		          },
		        },
		        {
		          "end": {
		            "line": 4,
		            "offset": 23,
		          },
		          "start": {
		            "line": 4,
		            "offset": 20,
		          },
		        },
		        {
		          "end": {
		            "line": 3,
		            "offset": 22,
		          },
		          "start": {
		            "line": 3,
		            "offset": 19,
		          },
		        },
		        {
		          "end": {
		            "line": 8,
		            "offset": 8,
		          },
		          "start": {
		            "line": 8,
		            "offset": 5,
		          },
		        },
		      ],
		    },
		  ],
		}
	`);
});

test('Template Ref', async () => {
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "info": {
		    "canRename": true,
		    "displayName": "foo",
		    "fullDisplayName": "__type.foo",
		    "kind": "property",
		    "kindModifiers": "",
		    "triggerSpan": {
		      "end": {
		        "line": 8,
		        "offset": 34,
		      },
		      "start": {
		        "line": 8,
		        "offset": 31,
		      },
		    },
		  },
		  "locs": [
		    {
		      "file": "\${testWorkspacePath}/tsconfigProject/fixture.vue",
		      "locs": [
		        {
		          "end": {
		            "line": 3,
		            "offset": 16,
		          },
		          "start": {
		            "line": 3,
		            "offset": 13,
		          },
		        },
		        {
		          "end": {
		            "line": 8,
		            "offset": 34,
		          },
		          "start": {
		            "line": 8,
		            "offset": 31,
		          },
		        },
		      ],
		    },
		  ],
		}
	`);
});

test('Same Name Shorthand', async () => {
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "info": {
		    "canRename": true,
		    "displayName": "fooBar",
		    "fullDisplayName": "__object.fooBar",
		    "kind": "property",
		    "kindModifiers": "",
		    "triggerSpan": {
		      "end": {
		        "line": 3,
		        "offset": 19,
		      },
		      "start": {
		        "line": 3,
		        "offset": 12,
		      },
		    },
		  },
		  "locs": [
		    {
		      "file": "\${testWorkspacePath}/tsconfigProject/fixture.vue",
		      "locs": [
		        {
		          "end": {
		            "line": 4,
		            "offset": 25,
		          },
		          "prefixText": "fooBar: ",
		          "start": {
		            "line": 4,
		            "offset": 19,
		          },
		        },
		        {
		          "end": {
		            "line": 3,
		            "offset": 19,
		          },
		          "prefixText": "foo-bar="",
		          "start": {
		            "line": 3,
		            "offset": 12,
		          },
		          "suffixText": """,
		        },
		        {
		          "contextEnd": {
		            "line": 8,
		            "offset": 21,
		          },
		          "contextStart": {
		            "line": 8,
		            "offset": 4,
		          },
		          "end": {
		            "line": 8,
		            "offset": 16,
		          },
		          "start": {
		            "line": 8,
		            "offset": 10,
		          },
		        },
		      ],
		    },
		  ],
		}
	`);
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "info": {
		    "canRename": true,
		    "displayName": "fooBar",
		    "fullDisplayName": "__type.fooBar",
		    "kind": "property",
		    "kindModifiers": "declare",
		    "triggerSpan": {
		      "end": {
		        "line": 9,
		        "offset": 11,
		      },
		      "start": {
		        "line": 9,
		        "offset": 5,
		      },
		    },
		  },
		  "locs": [
		    {
		      "file": "\${testWorkspacePath}/tsconfigProject/fixture.vue",
		      "locs": [
		        {
		          "end": {
		            "line": 4,
		            "offset": 25,
		          },
		          "start": {
		            "line": 4,
		            "offset": 19,
		          },
		          "suffixText": ": fooBar",
		        },
		        {
		          "end": {
		            "line": 3,
		            "offset": 19,
		          },
		          "start": {
		            "line": 3,
		            "offset": 12,
		          },
		          "suffixText": "="fooBar"",
		        },
		        {
		          "contextEnd": {
		            "line": 9,
		            "offset": 20,
		          },
		          "contextStart": {
		            "line": 9,
		            "offset": 5,
		          },
		          "end": {
		            "line": 9,
		            "offset": 11,
		          },
		          "start": {
		            "line": 9,
		            "offset": 5,
		          },
		        },
		      ],
		    },
		  ],
		}
	`);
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
	expect(result.info.canRename).toBe(true);
	expect(toRanges(result.locs)).toEqual([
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
		expect(result.info.canRename).toBe(true);
		expect(toRanges(result.locs)).toEqual(expected);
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
	expect(toRanges(result.locs)).toEqual([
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
	expect(toRanges(setupResult.locs)).toEqual([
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

const openedDocuments: TextDocument[] = [];

test('Setup binding access positions', async () => {
	// interpolation read
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "info": {
		    "canRename": true,
		    "displayName": "count",
		    "fullDisplayName": "count",
		    "kind": "const",
		    "kindModifiers": "",
		    "triggerSpan": {
		      "end": {
		        "line": 3,
		        "offset": 13,
		      },
		      "start": {
		        "line": 3,
		        "offset": 8,
		      },
		    },
		  },
		  "locs": [
		    {
		      "file": "\${testWorkspacePath}/tsconfigProject/fixture.vue",
		      "locs": [
		        {
		          "end": {
		            "line": 3,
		            "offset": 13,
		          },
		          "start": {
		            "line": 3,
		            "offset": 8,
		          },
		        },
		        {
		          "contextEnd": {
		            "line": 8,
		            "offset": 25,
		          },
		          "contextStart": {
		            "line": 8,
		            "offset": 4,
		          },
		          "end": {
		            "line": 8,
		            "offset": 15,
		          },
		          "start": {
		            "line": 8,
		            "offset": 10,
		          },
		        },
		      ],
		    },
		  ],
		}
	`);

	// v-for source
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "info": {
		    "canRename": true,
		    "displayName": "nums",
		    "fullDisplayName": "nums",
		    "kind": "const",
		    "kindModifiers": "",
		    "triggerSpan": {
		      "end": {
		        "line": 3,
		        "offset": 26,
		      },
		      "start": {
		        "line": 3,
		        "offset": 22,
		      },
		    },
		  },
		  "locs": [
		    {
		      "file": "\${testWorkspacePath}/tsconfigProject/fixture.vue",
		      "locs": [
		        {
		          "end": {
		            "line": 3,
		            "offset": 26,
		          },
		          "start": {
		            "line": 3,
		            "offset": 22,
		          },
		        },
		        {
		          "contextEnd": {
		            "line": 8,
		            "offset": 35,
		          },
		          "contextStart": {
		            "line": 8,
		            "offset": 4,
		          },
		          "end": {
		            "line": 8,
		            "offset": 14,
		          },
		          "start": {
		            "line": 8,
		            "offset": 10,
		          },
		        },
		      ],
		    },
		  ],
		}
	`);

	// inline event handler write target
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "info": {
		    "canRename": true,
		    "displayName": "count",
		    "fullDisplayName": "count",
		    "kind": "const",
		    "kindModifiers": "",
		    "triggerSpan": {
		      "end": {
		        "line": 3,
		        "offset": 26,
		      },
		      "start": {
		        "line": 3,
		        "offset": 21,
		      },
		    },
		  },
		  "locs": [
		    {
		      "file": "\${testWorkspacePath}/tsconfigProject/fixture.vue",
		      "locs": [
		        {
		          "end": {
		            "line": 3,
		            "offset": 26,
		          },
		          "start": {
		            "line": 3,
		            "offset": 21,
		          },
		        },
		        {
		          "contextEnd": {
		            "line": 8,
		            "offset": 25,
		          },
		          "contextStart": {
		            "line": 8,
		            "offset": 4,
		          },
		          "end": {
		            "line": 8,
		            "offset": 15,
		          },
		          "start": {
		            "line": 8,
		            "offset": 10,
		          },
		        },
		      ],
		    },
		  ],
		}
	`);

	// v-bind shorthand
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "info": {
		    "canRename": true,
		    "displayName": "count",
		    "fullDisplayName": "__object.count",
		    "kind": "property",
		    "kindModifiers": "",
		    "triggerSpan": {
		      "end": {
		        "line": 3,
		        "offset": 16,
		      },
		      "start": {
		        "line": 3,
		        "offset": 11,
		      },
		    },
		  },
		  "locs": [
		    {
		      "file": "\${testWorkspacePath}/tsconfigProject/fixture.vue",
		      "locs": [
		        {
		          "end": {
		            "line": 3,
		            "offset": 16,
		          },
		          "prefixText": "count="",
		          "start": {
		            "line": 3,
		            "offset": 11,
		          },
		          "suffixText": """,
		        },
		        {
		          "contextEnd": {
		            "line": 8,
		            "offset": 25,
		          },
		          "contextStart": {
		            "line": 8,
		            "offset": 4,
		          },
		          "end": {
		            "line": 8,
		            "offset": 15,
		          },
		          "start": {
		            "line": 8,
		            "offset": 10,
		          },
		        },
		      ],
		    },
		  ],
		}
	`);

	// inline for-of with a same-named loop variable: matches plain TS, which
	// binds the source to the loop declaration (TS2448), so rename covers the
	// loop variable's occurrences
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "info": {
		    "canRename": true,
		    "displayName": "nums",
		    "fullDisplayName": "nums",
		    "kind": "const",
		    "kindModifiers": "",
		    "triggerSpan": {
		      "end": {
		        "line": 3,
		        "offset": 44,
		      },
		      "start": {
		        "line": 3,
		        "offset": 40,
		      },
		    },
		  },
		  "locs": [
		    {
		      "file": "\${testWorkspacePath}/tsconfigProject/fixture.vue",
		      "locs": [
		        {
		          "end": {
		            "line": 3,
		            "offset": 44,
		          },
		          "start": {
		            "line": 3,
		            "offset": 40,
		          },
		        },
		        {
		          "end": {
		            "line": 3,
		            "offset": 36,
		          },
		          "start": {
		            "line": 3,
		            "offset": 32,
		          },
		        },
		      ],
		    },
		  ],
		}
	`);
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
	expect(res1.locs.map((l: any) => l.file)).toEqual(['${testWorkspacePath}/tsconfigProject/fixture.vue']);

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
	expect(res2.locs.map((l: any) => l.file)).toEqual(['${testWorkspacePath}/tsconfigProject/fixture.vue']);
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
	expect(offset).toBeGreaterThanOrEqual(0);
	const content = _content.slice(0, offset) + _content.slice(offset + 1);

	const server = await getLanguageServer();
	let document = await prepareDocument(fileName, languageId, content);

	const position = document.positionAt(offset);
	const edit = await server.vueserver.sendRenameRequest(document.uri, position, newName);
	expect(edit?.changes).toBeDefined();

	for (const [uri, edits] of Object.entries(edit!.changes!)) {
		delete edit!.changes![uri];
		edit!.changes!['file://${testWorkspacePath}' + uri.slice(URI.file(testWorkspacePath).toString().length)] = edits;
	}

	return edit;
}

async function requestRenameToTsServer(fileName: string, languageId: string, _content: string) {
	const offset = _content.indexOf('|');
	expect(offset).toBeGreaterThanOrEqual(0);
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

	expect(res!.success).toBe(true);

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
