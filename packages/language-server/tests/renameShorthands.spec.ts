import type { Position, Range, TextDocument, TextEdit } from '@volar/language-server';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { afterEach, test } from 'node:test';
import { URI } from 'vscode-uri';
import { LspDocument } from '../../content-mapper/tests/lsp.ts';
import { formatLocations, getLanguageServer, testWorkspacePath } from './server.ts';

// TypeScript renames and the Vue language server adds the shorthands and the hyphenated props of templates to its edits,
// as an editor connects them (`vue/completeRename`).

/** `|` marks each place in `files` that a rename to `newName` starts at; `renamed` is their text after any of them. */
interface Form {
	name: string;
	directory?: string;
	newName?: string;
	files: Record<string, string>;
	renamed: Record<string, string>;
}

const sfc = (script: string, template: string, style = '') =>
	`<script setup lang="ts">\n${script}\n</script>\n<template>\n${template}\n</template>\n${style}`;
const child = `<script setup lang="ts">
defineProps<{ count?: number; fooBar?: number }>();
defineSlots<{ default(props: { item: number; sub: { a: number } }): any }>();
</script>
`;
const declareChild =
	"import { defineComponent } from 'vue';\nconst Child = defineComponent({ props: { foo: String } });";
const importChild = `import Child from './foo.vue';\n`;
const importRef = `import { ref } from 'vue';\n`;
const declareFn = `declare function fn(o: { count?: any; a?: any }): void;\n`;
const form = (
	name: string,
	script: string,
	template: string,
	renamedScript: string,
	renamedTemplate: string,
	style = '',
	renamedStyle = style,
): Form => ({
	name,
	files: { 'fixture.vue': sfc(script, template, style), 'foo.vue': child },
	renamed: { 'fixture.vue': sfc(renamedScript, renamedTemplate, renamedStyle), 'foo.vue': child },
});

const forms: Form[] = [
	form(
		':count, ref, component',
		importChild + importRef + 'const |count = ref(0);',
		'<Child :|count /><p>{{ |count }}</p>',
		importChild + importRef + 'const NEW = ref(0);',
		'<Child :count="NEW" /><p>{{ NEW }}</p>',
	),
	form(
		':foo-bar, ref',
		importChild + importRef + 'const |fooBar = ref(0);',
		'<Child :|foo-b|ar /><p>{{ fooBar }}</p>',
		importChild + importRef + 'const NEW = ref(0);',
		'<Child :foo-bar="NEW" /><p>{{ NEW }}</p>',
	),
	form(
		':fooBar, const',
		importChild + 'const |fooBar = 0;',
		'<Child :|fooBar />',
		importChild + 'const NEW = 0;',
		'<Child :fooBar="NEW" />',
	),
	form(
		':foo-bar, const',
		importChild + 'const |fooBar = 0;',
		'<Child :|foo-bar />',
		importChild + 'const NEW = 0;',
		'<Child :foo-bar="NEW" />',
	),
	form(
		'v-bind:count',
		importChild + importRef + 'const |count = ref(0);',
		'<Child v-bind:|count />',
		importChild + importRef + 'const NEW = ref(0);',
		'<Child v-bind:count="NEW" />',
	),
	form(
		':id, native element',
		importRef + "const |id = ref('');",
		'<div :|id />',
		importRef + "const NEW = ref('');",
		'<div :id="NEW" />',
	),
	form(
		':inner-text.prop',
		importRef + "const |innerText = ref('');",
		'<div :|inner-text.camel />',
		importRef + "const NEW = ref('');",
		'<div :inner-text.camel="NEW" />',
	),
	form(
		':id.prop',
		importRef + "const |id = ref('');",
		'<div :|id.prop />',
		importRef + "const NEW = ref('');",
		'<div :id.prop="NEW" />',
	),
	form(
		'.id',
		importRef + "const |id = ref('');",
		'<div .|id />',
		importRef + "const NEW = ref('');",
		'<div .id="NEW" />',
	),
	form(
		':count, destructured defineProps',
		importChild + 'const { |count } = defineProps<{ count: number }>();',
		'<Child :|count />',
		importChild + 'const { count: NEW } = defineProps<{ count: number }>();',
		'<Child :count="NEW" />',
	),
	form(
		':count, defineProps',
		importChild + 'defineProps<{ |count: number }>();',
		'<Child :|count />',
		importChild + 'defineProps<{ NEW: number }>();',
		'<Child :count="NEW" />',
	),
	form(
		'{ count }, defineProps',
		'defineProps<{ |count: number }>();',
		'{{ { |count } }}',
		'defineProps<{ NEW: number }>();',
		'{{ { count: NEW } }}',
	),
	form(
		':count, defineModel',
		importChild + 'const |count = defineModel<number>();',
		'<Child :|count />',
		importChild + 'const NEW = defineModel<number>();',
		'<Child :count="NEW" />',
	),
	form(
		'{ count }, defineModel',
		'const |count = defineModel<number>();',
		'{{ { |count } }}',
		'const NEW = defineModel<number>();',
		'{{ { count: NEW } }}',
	),
	form(
		':count, import',
		importChild + "import { |count } from './c';",
		'<Child :|count />',
		importChild + "import { count as NEW } from './c';",
		'<Child :count="NEW" />',
	),
	form(
		':count, v-if narrowed',
		importChild + importRef + 'const |count = ref<number>();',
		'<Child v-if="|count" :|count />',
		importChild + importRef + 'const NEW = ref<number>();',
		'<Child v-if="NEW" :count="NEW" />',
	),
	form(
		'{ count }, v-if narrowed',
		importRef + 'const |count = ref<number>();',
		'<p v-if="|count">{{ { |count } }}</p>',
		importRef + 'const NEW = ref<number>();',
		'<p v-if="NEW">{{ { count: NEW } }}</p>',
	),
	form(
		':count, v-for local',
		importChild,
		'<Child v-for="|count in 3" :|count />',
		importChild,
		'<Child v-for="NEW in 3" :count="NEW" />',
	),
	form(
		'v-for destructuring',
		'const list = [{ id: 1 }];',
		'<p v-for="{ |id } in list">{{ |id }}</p>',
		'const list = [{ id: 1 }];',
		'<p v-for="{ id: NEW } in list">{{ NEW }}</p>',
	),
	form(
		'v-for destructuring + :id + { id }',
		'const list = [{ id: 1 }];',
		'<p v-for="{ |id } in list" :|id>{{ { |id } }}</p>',
		'const list = [{ id: 1 }];',
		'<p v-for="{ id: NEW } in list" :id="NEW">{{ { id: NEW } }}</p>',
	),
	form(
		'slot props + :count + { item }',
		importChild,
		'<Child><template #default="{ |item }">{{ |item }}<p :|item>{{ { |item } }}</p></template></Child>',
		importChild,
		'<Child><template #default="{ item: NEW }">{{ NEW }}<p :item="NEW">{{ { item: NEW } }}</p></template></Child>',
	),
	form(
		'{ count }, ref',
		importRef + 'const |count = ref(0);',
		'{{ { |count } }}',
		importRef + 'const NEW = ref(0);',
		'{{ { count: NEW } }}',
	),
	form('{ count }, const', 'const |count = 0;', '{{ { |count } }}', 'const NEW = 0;', '{{ { count: NEW } }}'),
	form('{ count }, let', 'let |count = 0;', '{{ { |count } }}', 'let NEW = 0;', '{{ { count: NEW } }}'),
	form(
		'{ count }, function argument',
		declareFn + importRef + 'const |count = ref(0);',
		'{{ fn({ |count }) }}',
		declareFn + importRef + 'const NEW = ref(0);',
		'{{ fn({ count: NEW }) }}',
	),
	form(
		':class="{ foo }"',
		importRef + 'const |foo = ref(true);',
		'<p :class="{ |foo }" />',
		importRef + 'const NEW = ref(true);',
		'<p :class="{ foo: NEW }" />',
		'<style scoped>\n.foo { }\n</style>\n',
	),
	form(
		':style="{ color }" and v-bind() in style',
		importRef + "const |color = ref('');",
		'<p :style="{ |color }" />',
		importRef + "const NEW = ref('');",
		'<p :style="{ color: NEW }" />',
		'<style>\np { color: v-bind(|color); }\n</style>\n',
		'<style>\np { color: v-bind(NEW); }\n</style>\n',
	),
	form(
		'{ count } in a v-bind() in style',
		declareFn + importRef + 'const |count = ref(0);',
		'<p />',
		declareFn + importRef + 'const NEW = ref(0);',
		'<p />',
		'<style>\np { color: v-bind("fn({ |count })"); }\n</style>\n',
		'<style>\np { color: v-bind("fn({ count: NEW })"); }\n</style>\n',
	),
	// the code of an expression is the source text with its character references decoded, at other offsets then
	form(
		'{ count } after a character reference, attributes',
		declareFn + importRef + 'const |count = ref(0);',
		'<p v-if="|count &lt; 1" :title="|count &amp;&amp; fn({ |count })" @click="fn(&#39;&quot;&#39;, { |count })" />',
		declareFn + importRef + 'const NEW = ref(0);',
		'<p v-if="NEW &lt; 1" :title="NEW &amp;&amp; fn({ count: NEW })" @click="fn(&#39;&quot;&#39;, { count: NEW })" />',
	),
	form(
		'{ count } after a character reference, interpolation',
		declareFn + importRef + 'const |count = ref(0);',
		'{{ |count &amp;&amp; fn({ |count }) }}',
		declareFn + importRef + 'const NEW = ref(0);',
		'{{ NEW &amp;&amp; fn({ count: NEW }) }}',
	),
	form(
		'v-bind="{ count }"',
		importChild + importRef + 'const |count = ref(0);',
		'<Child v-bind="{ |count }" />',
		importChild + importRef + 'const NEW = ref(0);',
		'<Child v-bind="{ count: NEW }" />',
	),
	form(
		'handler, inline',
		declareFn + importRef + 'const |count = ref(0);',
		'<p @click="fn({ |count })" />',
		declareFn + importRef + 'const NEW = ref(0);',
		'<p @click="fn({ count: NEW })" />',
	),
	form(
		'handler, function',
		declareFn + importRef + 'const |count = ref(0);',
		'<p @click="() => fn({ |count })" />',
		declareFn + importRef + 'const NEW = ref(0);',
		'<p @click="() => fn({ count: NEW })" />',
	),
	form(
		'handler, local',
		declareFn,
		'<p @click="() => { const |count = 1; fn({ |count }); }" />',
		declareFn,
		'<p @click="() => { const NEW = 1; fn({ count: NEW }); }" />',
	),
	form(
		'handler, parameter',
		declareFn,
		'<p @click="|count => fn({ |count })" />',
		declareFn,
		'<p @click="NEW => fn({ count: NEW })" />',
	),
	form(
		'handler, destructuring assignment',
		importRef + 'const |count = ref(0); const o = { count: 1 };',
		'<p @click="({ |count } = o)" />',
		importRef + 'const NEW = ref(0); const o = { count: 1 };',
		'<p @click="({ count: NEW } = o)" />',
	),
	form(
		'slot outlet <slot :item>',
		importRef + 'const |item = ref(0);',
		'<slot :|item />',
		importRef + 'const NEW = ref(0);',
		'<slot :item="NEW" />',
	),
	form(
		'<slot :name>',
		importRef + "const |name = ref<'a'>('a');",
		'<slot :|name />',
		importRef + "const NEW = ref<'a'>('a');",
		'<slot :name="NEW" />',
	),
	form(
		'<component :is>',
		importChild + 'const |is = Child;',
		'<component :|is />',
		importChild + 'const NEW = Child;',
		'<component :is="NEW" />',
	),
	form(
		':key',
		importRef + 'const |key = ref(0);',
		'<p :|key />',
		importRef + 'const NEW = ref(0);',
		'<p :key="NEW" />',
	),
	form(
		'v-model:count="count" (no shorthand)',
		importChild + importRef + 'const |count = ref(0);',
		'<Child v-model:count="|count" />',
		importChild + importRef + 'const NEW = ref(0);',
		'<Child v-model:count="NEW" />',
	),
	...(['count', 'fooBar'] as const).map((n): Form => {
		const k = n === 'count' ? 'count' : 'foo-bar';
		const p = (o: string, i: string) =>
			sfc(`const props = defineProps<{ ${i}?: number }>(); props.${o};`, `{{ ${o} }}`);
		return {
			name: `PROP from the child, :${k}`,
			files: {
				'foo.vue': p('|' + n, '|' + n),
				'fixture.vue': sfc(importChild + `const ${n} = 0;`, `<Child :${k} /><Child :${n}="1" />`),
			},
			renamed: {
				'foo.vue': p('NEW', 'NEW'),
				'fixture.vue': sfc(importChild + `const ${n} = 0;`, `<Child :NEW="${n}" /><Child :NEW="1" />`),
			},
		};
	}),
	{
		name: 'PROP from the child, :count of a ref',
		files: {
			'foo.vue': sfc('defineProps<{ |count?: number }>();', ''),
			'fixture.vue': sfc(
				importChild + importRef + 'const count = ref(0);',
				'<Child :count /><Child v-bind="{ count }" />',
			),
		},
		renamed: {
			'foo.vue': sfc('defineProps<{ NEW?: number }>();', ''),
			'fixture.vue': sfc(
				importChild + importRef + 'const count = ref(0);',
				'<Child :NEW="count" /><Child v-bind="{ NEW: count }" />',
			),
		},
	},
	{
		name: 'PROP from the child, :count of a destructured prop',
		files: {
			'foo.vue': sfc('defineProps<{ |count?: number }>();', ''),
			'fixture.vue': sfc(importChild + 'const { count } = defineProps<{ count?: number }>();', '<Child :count />'),
		},
		renamed: {
			'foo.vue': sfc('defineProps<{ NEW?: number }>();', ''),
			'fixture.vue': sfc(
				importChild + 'const { count } = defineProps<{ count?: number }>();',
				'<Child :NEW="count" />',
			),
		},
	},
	{
		name: 'imported component',
		files: {
			'foo.vue': sfc('defineProps<{ is?: unknown }>();', ''),
			'fixture.vue': sfc("import |Child from './foo.vue';", '<|Child />{{ { Child } }}'),
		},
		renamed: {
			'foo.vue': sfc('defineProps<{ is?: unknown }>();', ''),
			'fixture.vue': sfc("import NEW from './foo.vue';", '<NEW />{{ { Child: NEW } }}'),
		},
	},
	{
		name: 'attribute that is not a prop',
		files: {
			'fixture.vue': sfc(declareChild, '<Child |bar="1" />'),
		},
		renamed: {
			'fixture.vue': sfc(declareChild, '<Child NEW="1" />'),
		},
	},
	{
		name: 'PROP from the child, generic',
		files: {
			'foo.vue': sfc('defineProps<{ |count?: T }>();', '').replace('lang="ts"', 'lang="ts" generic="T"'),
			'fixture.vue': sfc(importChild + 'const count = 0;', '<Child :count />'),
		},
		renamed: {
			'foo.vue': sfc('defineProps<{ NEW?: T }>();', '').replace('lang="ts"', 'lang="ts" generic="T"'),
			'fixture.vue': sfc(importChild + 'const count = 0;', '<Child :NEW="count" />'),
		},
	},
	form(
		'PROPERTY of a parameter, { count } of a ref',
		declareFn.replace('count', '|count') + importRef + 'const count = ref(0);',
		'{{ fn({ count }) }}',
		declareFn.replace('count', 'NEW') + importRef + 'const count = ref(0);',
		'{{ fn({ NEW: count }) }}',
	),
	form(
		'PROPERTY of a parameter, { count } of a const',
		declareFn.replace('count', '|count') + 'const count = 0;',
		'{{ fn({ count }) }}',
		declareFn.replace('count', 'NEW') + 'const count = 0;',
		'{{ fn({ NEW: count }) }}',
	),
	form(
		'PROPERTY, destructured by v-for',
		'const list = [{ |id: 1 }];',
		'<p v-for="{ id } in list">{{ id }}</p>',
		'const list = [{ NEW: 1 }];',
		'<p v-for="{ NEW: id } in list">{{ id }}</p>',
	),
	form(
		'CLASS from the style, :class="{ foo }"',
		importRef + 'const foo = ref(true);',
		'<p :class="{ foo }" />',
		importRef + 'const foo = ref(true);',
		'<p :class="{ NEW: foo }" />',
		'<style scoped>\n.|foo { }\n</style>\n',
		'<style scoped>\n.NEW { }\n</style>\n',
	),
	form(
		'CLASS from the style, :class="{ foo }" of a const',
		'const foo = true;',
		'<p :class="{ foo }" />',
		'const foo = true;',
		'<p :class="{ NEW: foo }" />',
		'<style scoped>\n.|foo { }\n</style>\n',
		'<style scoped>\n.NEW { }\n</style>\n',
	),
	form(
		'CLASS of a CSS module that the style names twice',
		'',
		'<p :class="$style.|foo" />',
		'',
		'<p :class="$style.NEW" />',
		'<style module>\n.|foo { }\n.|foo:hover { }\n</style>\n',
		'<style module>\n.NEW { }\n.NEW:hover { }\n</style>\n',
	),
	{
		...form(
			'CLASS to a name that needs escapes in a style',
			'',
			'<p class="|foo" :class="[\'|foo\']" />',
			'',
			'<p class="md:1/2" :class="[\'md:1/2\']" />',
			'<style scoped>\n.|foo { }\n.|foo:hover { }\n</style>\n',
			'<style scoped>\n.md\\:1\\/2 { }\n.md\\:1\\/2:hover { }\n</style>\n',
		),
		newName: 'md:1/2',
	},
	{
		...form(
			'CLASS that a style writes with escapes',
			'',
			`<p class="|md:flex" :class="[{ 'md:|flex': true }]" />`,
			'',
			`<p class="2xl:flex" :class="[{ '2xl:flex': true }]" />`,
			'<style scoped>\n.|md\\:flex { }\n</style>\n<style scoped>\n.md\\|:flex:hover { }\n</style>\n',
			'<style scoped>\n.\\32 xl\\:flex { }\n</style>\n<style scoped>\n.\\32 xl\\:flex:hover { }\n</style>\n',
		),
		newName: '2xl:flex',
	},
	...[`"|it's"`, `'|a"b'`].map(string =>
		form(
			`CLASS with a quote from a script, ${string.replace('|', '')}`,
			`import { useCssModule } from 'vue';\nuseCssModule()[${string}];`,
			'',
			`import { useCssModule } from 'vue';\nuseCssModule()[${string[0]}NEW${string[0]}];`,
			'',
			`<style module>\n.${string.slice(2, -1).replace(/['"]/, '\\$&')} { }\n</style>\n`,
			'<style module>\n.NEW { }\n</style>\n',
		)
	),
	form(
		'CLASS of a CSS module that the style writes with escapes',
		"import { useCssModule } from 'vue';\nuseCssModule()['|2xl:flex'];",
		`<p :class="$style['2xl:|flex']" />`,
		"import { useCssModule } from 'vue';\nuseCssModule()['NEW'];",
		`<p :class="$style['NEW']" />`,
		'<style module>\n.\\32 |xl\\:flex { }\n.\\32 xl\\:flex|:hover { }\n</style>\n',
		'<style module>\n.NEW { }\n.NEW:hover { }\n</style>\n',
	),
	form(
		'CLASS that only the styles have, with escapes',
		'',
		'<p />',
		'',
		'<p />',
		'<style scoped>\n.|md\\:flex { }\n</style>\n<style scoped>\n.|md\\:flex:hover { }\n</style>\n',
		'<style scoped>\n.NEW { }\n</style>\n<style scoped>\n.NEW:hover { }\n</style>\n',
	),
	form(
		'CLASS that a style writes with and without escapes',
		'',
		'<p class="|été" />',
		'',
		'<p class="NEW" />',
		'<style scoped>\n.|\\e9 té { }\n.|été:hover { }\n</style>\n',
		'<style scoped>\n.NEW { }\n.NEW:hover { }\n</style>\n',
	),
	form(
		'CLASS with escapes from the style, :class="{ $foo }"',
		'const $foo = true;',
		'<p :class="{ $foo }" />',
		'const $foo = true;',
		'<p :class="{ NEW: $foo }" />',
		'<style scoped>\n.\\$|foo { }\n</style>\n',
		'<style scoped>\n.NEW { }\n</style>\n',
	),
	{
		name: 'OPTIONS setup() { return { count } }, :count',
		files: {
			'foo.vue': child,
			'fixture.vue':
				`<script lang="ts">\nimport Child from './foo.vue';\nexport default { components: { Child }, setup() { const x = 1; return { |count: x }; } };\n</script>\n<template>\n<Child :|count />{{ { count } }}{{ |count }}\n</template>\n`,
		},
		renamed: {
			'foo.vue': child,
			'fixture.vue':
				`<script lang="ts">\nimport Child from './foo.vue';\nexport default { components: { Child }, setup() { const x = 1; return { NEW: x }; } };\n</script>\n<template>\n<Child :count="NEW" />{{ { count: NEW } }}{{ NEW }}\n</template>\n`,
		},
	},
	{
		name: 'OPTIONS setup() { return { count } }, the property',
		files: {
			'foo.vue': child,
			'fixture.vue':
				`<script lang="ts">\nimport Child from './foo.vue';\nexport default { components: { Child }, setup() { const count = 1; return { count }; } };\n</script>\n<template>\n<Child :count />{{ { count } }}{{ |count }}\n</template>\n`,
		},
		renamed: {
			'foo.vue': child,
			'fixture.vue':
				`<script lang="ts">\nimport Child from './foo.vue';\nexport default { components: { Child }, setup() { const count = 1; return { NEW: count }; } };\n</script>\n<template>\n<Child :count="NEW" />{{ { count: NEW } }}{{ NEW }}\n</template>\n`,
		},
	},
	{
		// the template reads the property, which keeps its name
		name: 'OPTIONS setup() { return { count } }, the variable',
		files: {
			'foo.vue': child,
			'fixture.vue':
				`<script lang="ts">\nimport Child from './foo.vue';\nexport default { components: { Child }, setup() { const |count = 1; return { |count }; } };\n</script>\n<template>\n<Child :count />{{ { count } }}{{ count }}\n</template>\n`,
		},
		renamed: {
			'foo.vue': child,
			'fixture.vue':
				`<script lang="ts">\nimport Child from './foo.vue';\nexport default { components: { Child }, setup() { const NEW = 1; return { count: NEW }; } };\n</script>\n<template>\n<Child :count />{{ { count } }}{{ count }}\n</template>\n`,
		},
	},
	{
		// as from a use in a script: the module keeps the name that it exports
		name: 'an import, from the file that imports it',
		files: {
			'constants.ts': 'export const count = 1;',
			'foo.vue': child,
			'fixture.vue': sfc(
				importChild + "import { |count } from './constants';\n|count;",
				'<Child :|count />{{ { |count } }}{{ |count }}',
			),
		},
		renamed: {
			'constants.ts': 'export const count = 1;',
			'foo.vue': child,
			'fixture.vue': sfc(
				importChild + "import { count as NEW } from './constants';\nNEW;",
				'<Child :count="NEW" />{{ { count: NEW } }}{{ NEW }}',
			),
		},
	},
	{
		name: 'JS, :count and { count }',
		files: {
			'foo.vue': child,
			'fixture.vue': sfc(importChild + importRef + 'const |count = ref(0);', '<Child :|count />{{ { |count } }}')
				.replace(' lang="ts"', ''),
		},
		renamed: {
			'foo.vue': child,
			'fixture.vue': sfc(importChild + importRef + 'const NEW = ref(0);', '<Child :count="NEW" />{{ { count: NEW } }}')
				.replace(' lang="ts"', ''),
		},
	},
	{
		name: 'pug, :count and { count }',
		directory: 'tsconfigPug',
		files: {
			'foo.vue': child,
			'fixture.vue': `<script setup lang="ts">\n${
				importChild + importRef
			}const |count = ref(0);\n</script>\n<template lang="pug">\nChild(:|count)\np {{ { |count } }}\n</template>\n`,
		},
		renamed: {
			'foo.vue': child,
			'fixture.vue': `<script setup lang="ts">\n${
				importChild + importRef
			}const NEW = ref(0);\n</script>\n<template lang="pug">\nChild(:count="NEW")\np {{ { count: NEW } }}\n</template>\n`,
		},
	},
];

const hyphenatedProps = (script: string, name: string, hyphenated: string, use: string): Record<string, string> => ({
	'foo.vue': `<script setup lang="ts">\n${script}\n</script>\n<template>{{ ${use} }}</template>\n`,
	'fixture.vue': sfc(
		`${importChild}let x: any;`,
		[
			`:${hyphenated}="x"`,
			`:${name}="x"`,
			`${hyphenated}="x"`,
			hyphenated,
			`v-bind:${hyphenated}="x"`,
			`:${hyphenated}.camel="x"`,
			`.${hyphenated}="x"`,
			`v-model:${hyphenated}="x"`,
			`v-model:${name}="x"`,
			`v-bind="{ ${name}: x }"`,
		].map(attribute => `<Child ${attribute} />`).join('\n'),
	),
});
for (
	const [name, getScript] of [
		['a prop of a type', name => `defineProps<{ ${name}?: any }>();`],
		['a prop in quotes', name => `defineProps<{ '${name}'?: any }>();`],
		['a runtime prop', name => `defineProps({ ${name}: null });`],
		['a model', name => `defineModel<any>('${name}');`],
	] as [string, (name: string) => string][]
) {
	// TypeScript does not connect a runtime prop in the template of its component with its uses in other files
	const getUse = (use: string) => name === 'a runtime prop' ? '0' : use;
	// `baz-qux` stands for `bazQux` as `foo-bar` does for `fooBar`, and for `NEW` there is no such spelling
	for (const [newName, hyphenated] of [['bazQux', 'baz-qux'], ['NEW', 'NEW']] as const) {
		forms.push({
			name: `the hyphenated uses of ${name}, to ${newName}`,
			newName,
			files: hyphenatedProps(getScript('|fooBar'), '|fooBar', '|foo-bar', getUse('|fooBar')),
			renamed: hyphenatedProps(getScript(newName), newName, hyphenated, getUse(newName)),
		});
	}
}

const openedDocuments: TextDocument[] = [];

afterEach(async () => {
	const server = await getLanguageServer();
	for (const { uri } of openedDocuments.splice(0)) {
		await server.close(uri);
	}
});

for (const { name, directory = 'tsconfigProject', newName, files, renamed } of forms) {
	test(`rename: ${name}`, async () => {
		for (const [fileName, marked] of Object.entries(files)) {
			const parts = marked.split('|');
			for (let i = 1; i < parts.length; i++) {
				for (const [name, text] of Object.entries(files)) {
					await open(`${directory}/${name}`, text.replaceAll('|', ''));
				}
				const from = `${parts.slice(0, i).join('')}|${parts.slice(i).join('')}`;
				const offset = parts.slice(0, i).join('').length;
				// an editor asks both servers, in any order, and takes the first answer
				const answers = await prepareRename(`${directory}/${fileName}`, offset);
				assert.strictEqual([answers.typescript, answers.vue].filter(answer => answer.range).length, 1, from);
				const changes = await rename(`${directory}/${fileName}`, offset, newName);
				const texts = Object.fromEntries(
					openedDocuments.map((document): [string, string] => [
						document.uri.slice(document.uri.lastIndexOf('/') + 1),
						applyEdits(document, changes[document.uri] ?? []),
					]).filter(([name]) => name in files),
				);
				assert.deepStrictEqual(texts, renamed, `from ${from}`);
			}
		}
	});
}

test('the rename of a shorthand offers the name of the variable', async () => {
	const { uri } = await open('tsconfigProject/fixture.vue', sfc('let fooBar = 1;', '<div :foo-bar />{{ { fooBar } }}'));
	const text = openedDocuments.find(document => document.uri === uri)!.getText();
	for (
		const [offset, range, placeholder] of [
			[text.indexOf('foo-bar'), '4:6-4:13', 'fooBar'],
			[text.indexOf('foo-bar') + 'foo-bar'.length, '4:6-4:13', 'fooBar'],
			[text.lastIndexOf('fooBar'), '4:21-4:27', 'fooBar'],
		] as const
	) {
		const { typescript, vue } = await prepareRename('tsconfigProject/fixture.vue', offset);
		// an empty message makes VS Code drop the rename and ask no other server
		assert.ok(typescript.refused);
		assert.ok(vue.range);
		assert.strictEqual(formatLocations({ uri, range: vue.range })[0], `tsconfigProject/fixture.vue:${range}`);
		assert.strictEqual(vue.placeholder, placeholder);
	}
});

test('the rename of a class that a style writes with escapes offers its name', async () => {
	const text = sfc('', '<p class="md:flex" />', '<style scoped>\n.md\\:flex { }\n</style>\n');
	const { uri } = await open('tsconfigProject/fixture.vue', text);
	const { typescript, vue } = await prepareRename('tsconfigProject/fixture.vue', text.indexOf('md\\:'));
	assert.ok(typescript.refused);
	assert.ok(vue.range);
	assert.strictEqual(formatLocations({ uri, range: vue.range })[0], 'tsconfigProject/fixture.vue:7:1-7:9');
	assert.strictEqual(vue.placeholder, 'md:flex');
});

test('the rename of an event offers its name as it is written', async () => {
	const text = sfc(`const emit = defineEmits(['my-event']); emit('my-event');`, `<p @click="$emit('my-event')" />`);
	const { uri } = await open('tsconfigProject/fixture.vue', text);
	for (const { index } of text.matchAll(/my-event/g)) {
		const { typescript, vue } = await prepareRename('tsconfigProject/fixture.vue', index);
		assert.ok(typescript.refused);
		assert.ok(vue.range);
		const document = openedDocuments.find(document => document.uri === uri)!;
		assert.strictEqual(document.offsetAt(vue.range.start), index);
		assert.strictEqual(document.getText(vue.range), 'my-event');
		assert.strictEqual(vue.placeholder, 'my-event');
	}
});

// `'it\'s'` and `"it's"` are the same class, and TypeScript finds only one of them
for (
	const [name, attribute, text] of [
		['a quote', `class="it's"`, String.raw`it\'s`],
		['a double quote', `class='a"b'`, String.raw`a\"b`],
		['a backslash', String.raw`class="a\b"`, String.raw`a\\b`],
	] as const
) {
	test(`the rename of a class with ${name} is refused on both sides`, async () => {
		const content = sfc('', `<p ${attribute} />`, `<style scoped>\n.${text} { }\n</style>\n`);
		const { uri } = await open('tsconfigProject/fixture.vue', content);
		const template = content.indexOf(attribute) + 'class="'.length;
		assert.ok((await prepareRename('tsconfigProject/fixture.vue', template)).typescript.refused);
		assert.deepStrictEqual(await rename('tsconfigProject/fixture.vue', template), {});

		const style = content.indexOf(text);
		const { typescript, vue } = await prepareRename('tsconfigProject/fixture.vue', style);
		assert.ok(typescript.refused);
		assert.match(vue.refused ?? '', /a string can write it in more than one way/);
		const { vueserver } = await getLanguageServer();
		const document = openedDocuments.find(document => document.uri === uri)!;
		assert.ok(!await vueserver.sendRenameRequest(uri, document.positionAt(style), 'NEW'));
	});
}

test('the Vue language server does not rename in the style alone what TypeScript renames', async () => {
	const text = sfc(
		'',
		'<p class="foo md:flex" />',
		'<style scoped>\n.foo { }\n.md\\:flex { }\n.a { --gap: 1px; padding: var(--gap); }\n</style>\n',
	);
	const { uri } = await open('tsconfigProject/fixture.vue', text);
	const { vueserver } = await getLanguageServer();
	const document = openedDocuments.find(document => document.uri === uri)!;
	for (const [name, renamed] of [['.foo', false], ['.md', false], ['--gap', true]] as const) {
		const position = document.positionAt(text.indexOf(name) + 1);
		assert.strictEqual(!!await vueserver.sendRenameRequest(uri, position, 'NEW'), renamed, name);
	}
});

test('the rename range of an escaped shorthand covers its full spelling', async () => {
	const text = sfc('const co\\u006cor = 1;', '{{ { co\\u006cor } }}');
	const { uri } = await open('tsconfigProject/fixture.vue', text);
	const { vue } = await prepareRename('tsconfigProject/fixture.vue', text.lastIndexOf('co\\u006cor'));
	assert.ok(vue.range);
	assert.strictEqual(formatLocations({ uri, range: vue.range })[0], 'tsconfigProject/fixture.vue:4:5-4:15');
	assert.strictEqual(vue.placeholder, 'color');
});

for (
	const [name, script, template, expected] of [
		['a variable of TypeScript', '', '<p :|console />', /defined in the standard TypeScript library/],
		[
			'a prop of a library',
			"import type { TransitionProps } from 'vue';\ndefineProps<TransitionProps>();",
			'<p :|appear />',
			/defined in a 'node_modules' folder/,
		],
		['a property of the instance', '', '{{ { |$attrs } }}', /defined in a 'node_modules' folder/],
		['a name that is not declared', '', '<p :|missing />', undefined],
	] as const
) {
	test(`the rename of a shorthand is refused: ${name}`, async () => {
		const [before, after] = sfc(script, template).split('|') as [string, string];
		await open('tsconfigProject/fixture.vue', before + after);
		const { typescript, vue } = await prepareRename('tsconfigProject/fixture.vue', before.length);
		assert.ok(typescript.refused);
		if (expected) {
			assert.match(vue.refused ?? '', expected);
		}
		else {
			assert.deepStrictEqual(vue, {});
		}
	});
}

test('the rename of a shorthand starts at a use of a property that has no declaration to start at', async () => {
	const options = (returned: string, use: string) =>
		`<script lang="ts">\nexport default { setup() { const count = 1; ${returned} }, methods: { log() { ${use} } } };\n</script>\n`;
	for (
		const [returned, renamed] of [
			['return { count };', 'return { NEW: count };'],
			['return count ? { count: 1, a: 1 } : { count: 2 };', 'return count ? { NEW: 1, a: 1 } : { NEW: 2 };'],
		] as const
	) {
		const [before, after] = `${options(returned, 'this.count')}<template><p :|count /></template>\n`.split('|') as [
			string,
			string,
		];
		const document = await open('tsconfigProject/fixture.vue', before + after);
		const changes = await rename('tsconfigProject/fixture.vue', before.length);
		assert.strictEqual(
			applyEdits(document, changes[document.uri]!),
			`${options(renamed, 'this.NEW')}<template><p :count="NEW" /></template>\n`,
		);

		const unused = `${options(returned, '')}<template><p :count /></template>\n`;
		await open('tsconfigProject/fixture.vue', unused);
		const { vue } = await prepareRename('tsconfigProject/fixture.vue', unused.indexOf(':count /') + 1);
		assert.match(vue.refused ?? '', /finds no name to start at/);
	}
});

// TypeScript decides what is renamed and where, also in the files that the editor has not opened.
for (
	const [name, fileName, oldName, expected] of [
		['a variable that a closed Vue file imports', 'app/state.ts', 'count', [
			'app/Parent.vue:10:6-10:11 -> count: NEW',
			'app/Parent.vue:3:9-3:14 -> NEW',
			'app/Parent.vue:9:9-9:14 -> count="NEW"',
			'app/state.ts:2:13-2:18 -> NEW',
		]],
		['a prop that closed Vue files name in shorthands only, in two projects', 'lib/shared.ts', 'size', [
			'app/Parent.vue:9:16-9:20 -> NEW="size"',
			'app2/Other.vue:8:9-8:13 -> NEW="size"',
			'lib/shared.ts:1:1-1:5 -> NEW',
		]],
		['a local that no Vue file refers to', 'lib/shared.ts', 'unused', [
			'lib/shared.ts:7:7-7:13 -> NEW',
			'lib/shared.ts:8:8-8:14 -> NEW',
		]],
	] as const
) {
	test(`rename from a script: ${name}`, async () => {
		const text = fs.readFileSync(`${testWorkspacePath}/renameShorthands/${fileName}`, 'utf8');
		const { uri } = await open(`renameShorthands/${fileName}`, text);
		const changes = await rename(`renameShorthands/${fileName}`, text.indexOf(oldName));
		assert.ok(changes[uri]);
		assert.deepStrictEqual(formatChanges(changes), expected.map(edit => `renameShorthands/${edit}`));
	});
}

const shorthand = new LspDocument(`${testWorkspacePath}/content-mapper-lsp/Shorthand.vue`);

test('rename expands object shorthands in interpolations', async () => {
	assert.deepStrictEqual(await renameInDocument(shorthand, shorthand.at('const foo ', 0, 6)), [
		'3:6 foo -> foo: NEW',
		'9:6 foo -> NEW',
	]);
});

test('rename expands same-name shorthands', async () => {
	assert.deepStrictEqual(await renameInDocument(shorthand, shorthand.at('{ fooBar: number', 0, 2)), [
		'10:31 fooBar -> NEW',
		'1:8 foo-bar -> NEW="fooBar"',
		'2:8 fooBar -> NEW="fooBar"',
		'4:15 fooBar -> NEW: fooBar',
	]);
	assert.deepStrictEqual(await renameInDocument(shorthand, shorthand.at('const fooBar', 0, 6)), [
		'1:8 foo-bar -> foo-bar="NEW"',
		'2:8 fooBar -> fooBar="NEW"',
		'4:15 fooBar -> fooBar: NEW',
		'8:6 fooBar -> NEW',
	]);
});

// What the completion is for. When this fails, TypeScript writes shorthands itself, and the completion can go.
test('TypeScript alone leaves the shorthands out', async () => {
	const text = sfc('const count = 1; let fooBar = 1;', '<div :count />{{ { fooBar } }}');
	const { uri } = await open('tsconfigProject/fixture.vue', text);
	for (const name of ['count', 'fooBar']) {
		const edit = await (await getLanguageServer()).typescript('textDocument/rename', getRenameParams(uri, text, name));
		assert.strictEqual(edit.changes[uri].length, 1);
	}
});

test('a rename does not start at a place of the text before an edit in the text after it', async () => {
	const text = sfc('let count = 1; let other = 2;', '<div :count />');
	const { uri } = await open('tsconfigProject/fixture.vue', text);
	const edited = text.replace(':count', ':other :count');
	const server = await getLanguageServer();
	const params = getRenameParams(uri, text, 'count />');
	await assert.rejects(
		server.editDuring(uri, edited, () => server.vueserver.connection.sendRequest('vue/renameStart', params)),
		/TypeScript has another text/,
	);
});

test('edits of another text are not completed', async () => {
	const text = sfc('let count = 1;', '<div :count />');
	const { uri } = await open('tsconfigProject/fixture.vue', text);
	const server = await getLanguageServer();
	const params = getRenameParams(uri, text, 'count');
	const { changes } = await server.typescript('textDocument/rename', params);
	await open('tsconfigProject/fixture.vue', `<!-- -->\n${text}`);
	// until its next answer, TypeScript still has the text that it renamed in
	await server.typescript('textDocument/hover', params);
	await assert.rejects(
		server.vueserver.connection.sendRequest('vue/completeRename', { ...params, changes }),
		/not the text that TypeScript renamed/,
	);
});

function getRenameParams(uri: string, text: string, name: string) {
	const lines = text.slice(0, text.indexOf(name)).split('\n');
	return {
		textDocument: { uri },
		position: { line: lines.length - 1, character: lines.at(-1)!.length },
		newName: 'NEW',
	};
}

function open(fileName: string, text: string) {
	const uri = URI.file(`${testWorkspacePath}/${fileName}`).toString();
	return openDocument(uri, fileName.endsWith('.ts') ? 'typescript' : 'vue', text);
}

async function openDocument(uri: string, languageId: string, text: string) {
	const document = await (await getLanguageServer()).open(uri, languageId, text);
	const index = openedDocuments.findIndex(opened => opened.uri === document.uri);
	openedDocuments.splice(index < 0 ? openedDocuments.length : index, 1, document);
	return document;
}

/** What a server renames, or the message for the user; empty when the server leaves the name to another one. */
interface PreparedRename {
	range?: Range;
	placeholder?: string;
	refused?: string;
}

/** What the two servers answer an editor. */
async function prepareRename(fileName: string, offset: number) {
	const uri = URI.file(`${testWorkspacePath}/${fileName}`).toString();
	const document = openedDocuments.find(document => document.uri === uri)!;
	const params = { textDocument: { uri }, position: document.positionAt(offset) };
	const server = await getLanguageServer();
	const settle = (answer: Promise<{ range: Range; placeholder: string } | null>): Promise<PreparedRename> =>
		answer.then(
			result => result ? { range: result.range, placeholder: result.placeholder } : {},
			(error: Error) => ({ refused: error.message }),
		);
	return {
		typescript: await settle(server.typescript('textDocument/prepareRename', params)),
		vue: await settle(server.vueserver.connection.sendRequest('vue/renameStart', params)),
	};
}

async function rename(fileName: string, offset: number, newName = 'NEW') {
	const uri = URI.file(`${testWorkspacePath}/${fileName}`).toString();
	const document = openedDocuments.find(document => document.uri === uri)!;
	return await (await getLanguageServer()).rename(uri, document.positionAt(offset), newName);
}

/** The text after `edits`, which do not overlap. */
function applyEdits(document: TextDocument, edits: TextEdit[]) {
	let text = document.getText();
	let applied = text.length;
	const ranges = edits.map(({ range, newText }) => ({
		start: document.offsetAt(range.start),
		end: document.offsetAt(range.end),
		newText,
	}));
	for (const { start, end, newText } of ranges.sort((a, b) => b.start - a.start)) {
		assert.ok(end <= applied, `an edit overlaps another: ${newText}`);
		text = text.slice(0, start) + newText + text.slice(end);
		applied = start;
	}
	return text;
}

function formatChanges(changes: Record<string, TextEdit[]>) {
	return Object.entries(changes)
		.flatMap(([uri, edits]) => edits.map(({ range, newText }) => `${formatLocations({ uri, range })[0]} -> ${newText}`))
		.sort();
}

/** The edits in `document`, which the test workspace has on disk. */
async function renameInDocument(document: LspDocument, position: Position) {
	const server = await getLanguageServer();
	await openDocument(document.uri, 'vue', document.text);
	return Object.entries(await server.rename(document.uri, position, 'NEW'))
		.flatMap(([uri, edits]) =>
			document.is(uri) ? edits.map(({ range, newText }) => `${document.describe(range)} -> ${newText}`) : []
		)
		.sort();
}
