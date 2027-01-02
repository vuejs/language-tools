import { createLanguageService } from '@volar/language-service';
import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { URI } from 'vscode-uri';
import { createVueLanguagePlugin, createVueLanguageServicePlugins } from '../index.js';
import { createTestEnvironment } from './utils/environment.ts';
import { createTestHost } from './utils/host.ts';

/** `first line-last line` of each fold of `content`, from 1, with its kind. */
async function getFolds(content: string, format = 'sfc', languageId = 'vue') {
	const uri = URI.file('/a.vue');
	const plugin = createVueLanguagePlugin(loadTypeScript(), { ...getDefaultCompilerOptions(), format });
	const host = createTestHost(() => plugin);
	const service = createLanguageService(
		host,
		createVueLanguageServicePlugins(),
		createTestEnvironment(() => ({})),
	);
	host.set(uri, content, languageId);
	const ranges = await service.getFoldingRanges(uri) ?? [];
	return ranges
		.sort((a, b) => a.startLine - b.startLine)
		.map(({ startLine, endLine, kind }) => `${startLine + 1}-${endLine + 1}${kind ? ` ${kind}` : ''}`);
}

test('the blocks of a component fold, and what is in them', async () => {
	assert.deepStrictEqual(
		await getFolds(`<script setup lang="ts">
const a = 1;
</script>

<template>
	<div>
		{{ a }}
	</div>
</template>

<style scoped>
.a {
	color: red;
}
</style>

<i18n>
{ "a": "b" }
</i18n>
`),
		['1-2', '5-8', '6-7', '11-14', '12-13', '17-18'],
	);
});

test('the macros of <script setup> fold', async () => {
	assert.deepStrictEqual(
		await getFolds(`<script setup lang="ts">
const props = withDefaults(defineProps<{
	foo?: string;
}>(), {
	foo: 'a',
});
const emit = defineEmits<{
	change: [value: string];
}>();
const model = defineModel<string>('model', {
	default: () => {
		return 'a';
	},
});
defineSlots<{
	default(): any;
}>();
defineExpose({
	props,
	emit,
});
</script>
`),
		['1-21', '2-5', '4-5', '7-8', '10-13', '11-12', '15-16', '18-20'],
	);
	assert.deepStrictEqual(
		await getFolds(`<script setup lang="ts" generic="T extends string">
const { a, b = 1 } = defineProps<{
	a: T;
	b?: number;
}>();
</script>
`),
		['1-5', '2-4'],
	);
});

test('the options of a component with a template fold', async () => {
	for (const [start, end] of [['{', '}'], ['defineComponent({', '})']]) {
		assert.deepStrictEqual(
			await getFolds(`<script lang="ts">
export default ${start}
	data: () => ({
		count: 1,
	}),
${end};
</script>
<template><p>{{ count }}</p></template>
`),
			['1-6', '2-5', '3-4'],
		);
	}
});

test('the imports of each script block fold on their own', async () => {
	assert.deepStrictEqual(
		await getFolds(`<script lang="ts">
import { ref } from 'vue';
import { computed } from 'vue';
export const a = ref(computed);
</script>
<script setup lang="ts">
import { toRef } from 'vue';
import {
	watch,
} from 'vue';
toRef(watch);
</script>
`),
		['1-4', '2-3 imports', '6-11', '7-10 imports', '8-9'],
	);
});

test('the regions and comments of a script block fold', async () => {
	assert.deepStrictEqual(
		await getFolds(`<script setup lang="ts">
// #region imports
import { ref } from 'vue';
// #endregion

/**
 * The props
 */
defineProps<{ a: string }>();
// one
// two
const count = ref(0);
</script>
`),
		['1-12', '2-4 region', '6-8 comment', '10-11 comment'],
	);
	assert.deepStrictEqual(
		await getFolds(`<script lang="ts">
// #region component
export default {
	name: 'A',
};
// #endregion
</script>
<template><p /></template>
`),
		['1-6', '2-6 region', '3-4'],
	);
});

test('the line of the closing bracket stays in sight', async () => {
	assert.deepStrictEqual(
		await getFolds(`<script setup lang="ts">
function f() {
	return 1;
}
function g(
	a: number,
) {
	return a;
}
const h = [1].map(
	a => {
		return a;
	},
);
switch (f()) {
	case 1:
		g(1);
}
class A {
	// one
	// two
}
</script>
`),
		['1-22', '2-3', '5-8', '10-13', '11-12', '15-17', '16-17', '19-21', '20-21 comment'],
	);
});

test('JSX and JavaScript fold', async () => {
	assert.deepStrictEqual(
		await getFolds(`<script lang="tsx">
export default {
	render: () => (
		<p
			class="a"
		>
			// text
			// text
			<br />
		</p>
	),
};
</script>
`),
		['1-12', '2-11', '3-10', '4-10'],
	);
	assert.deepStrictEqual(
		await getFolds(`<script>
export default {
	props: {
		a: String,
	},
};
</script>
`),
		['1-6', '2-5', '3-4'],
	);
});

test('a region in a comment is none', async () => {
	assert.deepStrictEqual(
		await getFolds(`<script setup lang="ts">
// #region a
/*
// #region b
*/
const a = 1;
// #endregion
</script>
`),
		['1-7', '2-7 region', '3-5 comment'],
	);
});

test('the script of a page folds', async () => {
	assert.deepStrictEqual(
		(await getFolds(
			`# Title

<script setup lang="ts">
const a = {
	b: 1,
};
</script>
`,
			'vitepress',
			'markdown',
		)).filter(fold => fold.startsWith('4-')),
		['4-5'],
	);
	assert.deepStrictEqual(
		(await getFolds(
			`<div v-scope></div>
<script type="module">
const a = {
	b: 1,
};
</script>
`,
			'petite-vue',
			'html',
		)).filter(fold => fold.startsWith('3-')),
		['3-4'],
	);
});

test('a script without code has no folds', async () => {
	assert.deepStrictEqual(await getFolds(`<script src="./a.ts"></script>\n<script setup></script>\n`), []);
	assert.deepStrictEqual(await getFolds(`<script setup lang="ts" />\n<script lang="ts">\n\n</script>\n`), ['2-3']);
	assert.deepStrictEqual(await getFolds(`<template>\n\t<p />\n</template>\n`), ['1-2']);
});

test('the folds of a script that is being typed are in its block', async () => {
	const code = `
import {
	a,
} from 'a';
// #region b
/**
 * b
 */
const b = defineProps<{
	c: string;
}>();
function d(
	e = \`
\${e}\`,
) {
	return [
		<p
			f="g"
		>
		</p>,
	];
}
// #endregion
`;
	for (let length = 0; length <= code.length; length++) {
		const typed = code.slice(0, length);
		const [block, ...folds] = await getFolds(`<script setup lang="tsx">${typed}\n</script>\n<style></style>\n`);
		const last = typed.split('\n').length;
		for (const fold of folds) {
			const [start, end] = fold.split(/[- ]/).map(Number);
			assert.ok(start! < end! && end! <= last, `${fold} of ${block} after ${JSON.stringify(typed)}`);
		}
	}
});

test('a file with the line ends of Windows has the same folds', async () => {
	const content = `<script setup lang="ts">
import { ref } from 'vue';
import { computed } from 'vue';

// #region state
/*
 * State
 */
const a = ref({
	b: 1,
});
// one
// two
const c = \`
\`;
// #endregion
</script>
`;
	const folds = ['1-16', '2-3 imports', '5-16 region', '6-8 comment', '9-10', '12-13 comment'];
	assert.deepStrictEqual(await getFolds(content), folds);
	assert.deepStrictEqual(await getFolds(content.replaceAll('\n', '\r\n')), folds);
});
