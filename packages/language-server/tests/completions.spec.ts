import type {
	CompletionItem,
	CompletionItemKind,
	CompletionList,
	TextDocument,
	TextEdit,
} from '@volar/language-server';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, test } from 'node:test';
import { URI } from 'vscode-uri';
import { dedent } from '../../../tests/dedent.ts';
import { getLanguageServer, testWorkspacePath } from './server.ts';

test('Vue tags', async () => {
	assert.deepStrictEqual(
		(await requestCompletionListToVueServer('fixture.vue', 'vue', `<|`)).items.map(item => item.label),
		[
			'template',
			'script',
			'script setup',
			'style',
			'script lang="ts"',
			'script lang="js"',
			'script lang="tsx"',
			'script lang="jsx"',
			'script setup lang="ts"',
			'script setup lang="js"',
			'script setup lang="tsx"',
			'script setup lang="jsx"',
			'style lang="css"',
			'style lang="css" scoped',
			'style lang="css" module',
			'style lang="scss"',
			'style lang="scss" scoped',
			'style lang="scss" module',
			'style lang="less"',
			'style lang="less" scoped',
			'style lang="less" module',
			'style lang="stylus"',
			'style lang="stylus" scoped',
			'style lang="stylus" module',
			'style lang="postcss"',
			'style lang="postcss" scoped',
			'style lang="postcss" module',
			'style lang="sass"',
			'style lang="sass" scoped',
			'style lang="sass" module',
			'template lang="pug"',
		],
	);
});

test('#4670', async () => {
	assert.deepStrictEqual(
		(await requestCompletionListToVueServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`<template><div click| /></template>`,
		))
			.items.map(item => item.label)
			.filter(label => label.includes('click')),
		[
			'@dblclick',
			'v-on:dblclick',
			'@auxclick',
			'v-on:auxclick',
			'@click',
			'v-on:click',
		],
	);
});

test('HTML tags and built-in components', async () => {
	assert.deepStrictEqual(
		(await requestCompletionListToVueServer('tsconfigProject/empty.vue', 'vue', `<template><| /></template>`)).items
			.map(item => item.label),
		[
			'!DOCTYPE',
			'Teleport',
			'Suspense',
			'KeepAlive',
			'BaseTransition',
			'Transition',
			'TransitionGroup',
			'Empty',
			'a',
			'abbr',
			'address',
			'area',
			'article',
			'aside',
			'audio',
			'b',
			'base',
			'bdi',
			'bdo',
			'blockquote',
			'body',
			'br',
			'button',
			'canvas',
			'caption',
			'cite',
			'code',
			'col',
			'colgroup',
			'data',
			'datalist',
			'dd',
			'del',
			'details',
			'dfn',
			'dialog',
			'div',
			'dl',
			'dt',
			'em',
			'embed',
			'fieldset',
			'figcaption',
			'figure',
			'footer',
			'form',
			'h1',
			'h2',
			'h3',
			'h4',
			'h5',
			'h6',
			'head',
			'header',
			'hgroup',
			'hr',
			'html',
			'i',
			'iframe',
			'img',
			'input',
			'ins',
			'kbd',
			'keygen',
			'label',
			'legend',
			'li',
			'link',
			'main',
			'map',
			'mark',
			'menu',
			'meta',
			'meter',
			'nav',
			'noindex',
			'noscript',
			'object',
			'ol',
			'optgroup',
			'option',
			'output',
			'p',
			'param',
			'picture',
			'pre',
			'progress',
			'q',
			'rp',
			'rt',
			'ruby',
			's',
			'samp',
			'script',
			'section',
			'select',
			'small',
			'source',
			'span',
			'strong',
			'style',
			'sub',
			'summary',
			'sup',
			'table',
			'template',
			'tbody',
			'td',
			'textarea',
			'tfoot',
			'th',
			'thead',
			'time',
			'title',
			'tr',
			'track',
			'u',
			'ul',
			'var',
			'video',
			'wbr',
			'webview',
			'svg',
			'animate',
			'animateMotion',
			'animateTransform',
			'circle',
			'clipPath',
			'defs',
			'desc',
			'ellipse',
			'feBlend',
			'feColorMatrix',
			'feComponentTransfer',
			'feComposite',
			'feConvolveMatrix',
			'feDiffuseLighting',
			'feDisplacementMap',
			'feDistantLight',
			'feDropShadow',
			'feFlood',
			'feFuncA',
			'feFuncB',
			'feFuncG',
			'feFuncR',
			'feGaussianBlur',
			'feImage',
			'feMerge',
			'feMergeNode',
			'feMorphology',
			'feOffset',
			'fePointLight',
			'feSpecularLighting',
			'feSpotLight',
			'feTile',
			'feTurbulence',
			'filter',
			'foreignObject',
			'g',
			'image',
			'line',
			'linearGradient',
			'marker',
			'mask',
			'metadata',
			'mpath',
			'path',
			'pattern',
			'polygon',
			'polyline',
			'radialGradient',
			'rect',
			'set',
			'stop',
			'switch',
			'symbol',
			'text',
			'textPath',
			'tspan',
			'use',
			'view',
			'component',
			'slot',
			'Fixture',
		],
	);
});

test('Auto import components exported from .vue and .ts files', async () => {
	const content = `<script setup lang="ts">\nconst a = 1;\n</script>\n\n<template><| /></template>`;
	assert.strictEqual(
		await applyCompletionItem('tsconfigProject/fixture.vue', content, 'Empty'),
		`<script setup lang="ts">\nimport Empty from './empty.vue';\n\nconst a = 1;\n</script>\n\n<template><Empty /></template>`,
	);
	assert.strictEqual(
		await applyCompletionItem('tsconfigProject/fixture.vue', content, 'Comp'),
		`<script setup lang="ts">\nimport { Comp } from './comp';\n\nconst a = 1;\n</script>\n\n<template><Comp /></template>`,
	);
});

test('A component is not imported by a name that the script has', async () => {
	for (
		const [attrs, script, count] of [
			['setup lang="ts"', `const Other = 1;`, 1],
			['setup lang="ts"', `const Empty = 1;`, 0],
			['setup lang="ts"', `const { a: [Empty] } = { a: [1] };`, 0],
			['setup lang="ts"', `function Empty() {}`, 0],
			['setup lang="ts"', `enum Empty {}`, 0],
			['setup lang="ts"', `namespace Empty { export const a = 1; }`, 0],
			['setup lang="ts"', `import type { Empty } from './other';`, 0],
			// a type and a value can have one name
			['setup lang="ts"', `type Empty = 1;`, 1],
			['setup lang="ts"', `interface Empty {}`, 1],
			['setup lang="ts"', `declare namespace Empty { type A = 1; }`, 1],
			['setup lang="ts"', `interface Empty {}\nconst Empty: Empty = {};`, 0],
			['setup lang="ts"', `import Empty from './empty.vue';`, 0],
			['setup lang="ts"', `import Empty from './other.vue';`, 0],
			['setup lang="ts"', `import { ref as Empty } from 'vue';`, 0],
			['setup lang="ts"', `import { Empty as Other } from './other';`, 1],
			['setup lang="ts" generic="T"', `const Empty = 1;`, 0],
			['lang="ts"', `const Empty = 1;\nexport default {};`, 0],
		] as const
	) {
		const { items } = await requestCompletionListToVueServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`<script ${attrs}>\n${script}\n</script>\n<template><Em|</template>`,
		);
		assert.strictEqual(
			items.filter(item => item.label === 'Empty' && item.labelDetails?.description).length,
			count,
			`${attrs} ${script}`,
		);
	}
	for (
		const [script, count] of [
			[`const Other = 1;`, 1],
			// a type and a value can have one name
			[`type Comp = 1;`, 1],
			// what the template does not have
			[`import type { Comp } from './comp';`, 0],
		] as const
	) {
		const { items } = await requestCompletionListToVueServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`<script setup lang="ts">\n${script}\n</script>\n<template>{{ Com| }}</template>`,
		);
		assert.strictEqual(
			items.filter(item => item.label === 'Comp' && item.labelDetails?.description).length,
			count,
			script,
		);
	}
});

test('A component that the script imports and the template cannot use yet', async () => {
	for (
		const [script, expected] of [
			[
				`<script setup lang="ts">\nimport type Empty from './empty.vue';\n</script>`,
				`<script setup lang="ts">\nimport Empty from './empty.vue';\n</script>`,
			],
			[
				`<script lang="ts">\nimport Empty from './empty.vue';\nexport default { name: 'A' };\n</script>`,
				`<script lang="ts">\nimport Empty from './empty.vue';\nexport default { name: 'A', components: { Empty } };\n</script>`,
			],
			[
				`<script lang="ts">\nimport type Empty from './empty.vue';\nexport default { components: {} };\n</script>`,
				`<script lang="ts">\nimport Empty from './empty.vue';\nexport default { components: { Empty } };\n</script>`,
			],
		] as const
	) {
		assert.strictEqual(
			await applyCompletionItem('tsconfigProject/fixture.vue', `${script}\n<template><Em|</template>`, 'Empty'),
			`${expected}\n<template><Empty</template>`,
		);
	}
	// nothing is missing, and no component
	for (
		const script of [
			`import Empty from './empty.vue';\nexport default { components: { Empty } };`,
			`import Empty from './empty';\nexport default {};`,
		]
	) {
		const { items } = await requestCompletionListToVueServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`<script lang="ts">\n${script}\n</script>\n<template><Em|</template>`,
		);
		assert.ok(!items.some(item => item.label === 'Empty' && item.labelDetails?.description), script);
	}
});

test('Auto import components into a JS script setup', async () => {
	assert.strictEqual(
		await applyCompletionItem(
			'tsconfigProject/fixture.vue',
			`<script setup>\nconst a = 1;\n</script>\n\n<template><| /></template>`,
			'Comp',
		),
		`<script setup>\nimport { Comp } from './comp';\n\nconst a = 1;\n</script>\n\n<template><Comp /></template>`,
	);
});

test('Auto import picks up the components another file changes', async () => {
	const getLabels = async () =>
		(await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', `<template><A| /></template>`))
			.items.map(item => item.label);
	const comp = fs.readFileSync(path.join(testWorkspacePath, 'tsconfigProject/comp.ts'), 'utf8');
	assert.ok(!(await getLabels()).includes('Added'));
	await prepareDocument(
		'tsconfigProject/comp.ts',
		'typescript',
		`${comp}\nexport const Added = defineComponent({});\n`,
	);
	assert.ok((await getLabels()).includes('Added'));
	await prepareDocument('tsconfigProject/comp.ts', 'typescript', comp);
	assert.ok(!(await getLabels()).includes('Added'));
});

test('Auto import into an empty script setup', async () => {
	assert.strictEqual(
		await applyCompletionItem(
			'tsconfigProject/fixture.vue',
			`<script setup lang="ts"></script>\n\n<template><| /></template>`,
			'Comp',
		),
		`<script setup lang="ts">\nimport { Comp } from './comp';\n</script>\n\n<template><Comp /></template>`,
	);
});

const computedImport = `\nimport { computed } from 'vue';\n\n`;
for (
	const [name, script, expected] of [
		['an empty block', `<script setup lang="ts">|</script>`, `<script setup lang="ts">${computedImport}</script>`],
		[
			'an empty tsx block',
			`<script setup lang="tsx">|</script>`,
			`<script setup lang="tsx">${computedImport}</script>`,
		],
		['an empty JavaScript block', `<script setup>|</script>`, `<script setup>${computedImport}</script>`],
		['an empty <script>', `<script lang="ts">|</script>`, `<script lang="ts">${computedImport}</script>`],
		[
			'an empty block beside an empty <script>',
			`<script lang="ts"></script>\n<script setup lang="ts">|</script>`,
			`<script lang="ts"></script>\n<script setup lang="ts">${computedImport}</script>`,
		],
		[
			'a block beside an empty <script>',
			`<script lang="ts"></script>\n<script setup lang="ts">\nconst a = 1;\ncomput|\n</script>`,
			`<script lang="ts"></script>\n<script setup lang="ts">${computedImport}const a = 1;\ncomput\n</script>`,
		],
		[
			'a block of blanks',
			`<script setup lang="ts">  |</script>`,
			`<script setup lang="ts">${computedImport}  </script>`,
		],
		[
			'a block of a line break',
			`<script setup lang="ts">\n|</script>`,
			`<script setup lang="ts">${computedImport}</script>`,
		],
		[
			'a block that ends with the name',
			`<script setup lang="ts">comput|</script>`,
			`<script setup lang="ts">${computedImport}comput</script>`,
		],
		[
			'a <script> that starts with `export default`',
			`<script lang="ts">export default {};\ncomput|\n</script>`,
			`<script lang="ts">\nimport { computed } from "vue";\nexport default {};\ncomput\n</script>`,
		],
		[
			'a block whose macro has the name as its argument',
			`<script setup lang="ts">\nimport { ref } from 'vue';\ndefineExpose(comput|);\n</script>`,
			`<script setup lang="ts">\nimport { computed, ref } from 'vue';\ndefineExpose(comput);\n</script>`,
		],
		[
			'a generic block, above an import after other code,',
			`<script setup lang="ts" generic="T">\nconst a = 1;\ncomput|\nimport { ref } from 'vue';\n</script>`,
			`<script setup lang="ts" generic="T">\nconst a = 1;\ncomput\nimport { computed, ref } from 'vue';\n</script>`,
		],
		[
			'a block beside a <script>, above an import after other code,',
			`<script lang="ts">\nexport {};\n</script>\n<script setup lang="ts">\nconst a = 1;\ncomput|\nimport { ref } from 'vue';\n</script>`,
			`<script lang="ts">\nexport {};\n</script>\n<script setup lang="ts">\nconst a = 1;\ncomput\nimport { computed, ref } from 'vue';\n</script>`,
		],
		[
			'a generic block that starts with code',
			`<script setup lang="ts" generic="T">const a = 1;\ncomput|\n</script>`,
			`<script setup lang="ts" generic="T">${computedImport}const a = 1;\ncomput\n</script>`,
		],
		[
			'a block that starts with code beside a <script>',
			`<script lang="ts">\nexport const b = 1;\n</script>\n<script setup lang="ts">const a = 1;\ncomput|\n</script>`,
			`<script lang="ts">\nexport const b = 1;\n</script>\n<script setup lang="ts">\nimport { computed } from 'vue';\nconst a = 1;\ncomput\n</script>`,
		],
	] as const
) {
	test(`Auto import of the TypeScript language server into ${name} changes only the block`, async () => {
		const template = `<template><div /></template>`;
		for (
			const [content, result] of [
				[`${script}\n\n${template}\n`, `${expected}\n\n${template}\n`],
				[`${template}\n\n${script}\n`, `${template}\n\n${expected}\n`],
				[`${script}\r\n\r\n${template}\r\n`, `${expected}\r\n\r\n${template}\r\n`],
			] as const
		) {
			const item = (await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content))
				.find(item => item.label === 'computed');
			assert.ok(item?.additionalTextEdits);
			const document = await prepareDocument('tsconfigProject/fixture.vue', 'vue', content.replace('|', ''));
			assert.strictEqual(
				// The TypeScript language server may generate CRLF on Windows
				applyEdits(
					document,
					item.additionalTextEdits.map(edit => ({ ...edit, newText: edit.newText.replace(/\r\n/g, '\n') })),
				),
				result,
			);
		}
	});
}

test('The `generic` attribute completes a type with its import', async () => {
	const content = `<script setup lang="ts" generic="T extends ComputedR|">\ndefineProps<{ a: T }>();\n</script>`;
	const item = (await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content))
		.find(item => item.label === 'ComputedRef');
	assert.ok(item?.additionalTextEdits);
	const document = await prepareDocument('tsconfigProject/fixture.vue', 'vue', content.replace('|', ''));
	assert.strictEqual(
		// The TypeScript language server may generate CRLF on Windows
		applyEdits(document, item.additionalTextEdits).replace(/\r\n/g, '\n'),
		`<script setup lang="ts" generic="T extends ComputedR">\nimport { ComputedRef } from 'vue';\n\ndefineProps<{ a: T }>();\n</script>`,
	);
});

// `^` is where the import is written, `|` where its name is typed in the script
const vueImport = `import { ref } from 'vue';`;
for (
	const [name, script] of [
		['with `export default` below', `<script lang="ts">\n${vueImport}\n^export default {};\n|\n</script>`],
		[
			'with a comment and `export default` below',
			`<script lang="ts">\n${vueImport}\n^/** A component */\nexport default {};\n|\n</script>`,
		],
		['with a macro below', `<script setup lang="ts">\n${vueImport}\n^defineProps<{ a?: string }>();\n|\n</script>`],
		[
			'with a macro below in JavaScript',
			`<script setup>\n${vueImport}\n^const props = defineProps(['a']);\n|\n</script>`,
		],
		[
			'with a comment and a macro below',
			`<script setup lang="ts">\n${vueImport}\n^// @ts-check\nconst emit = defineEmits<{ a: [] }>();\n|\n</script>`,
		],
		['of a generic component', `<script setup lang="ts" generic="T">\n${vueImport}\n^const a = 1;\n|\n</script>`],
		[
			'of a generic component that stand after code, indented',
			`<script setup lang="ts" generic="T">\n\tconst a = 1;\n\t${vueImport} // text\n^\tdefineProps<{ a?: T }>();\n|\n</script>`,
		],
		[
			'of a generic component that stand after code, above them',
			`<script setup lang="ts" generic="T">\nconst a = 1;\n^import {} from './zz';\nimport {} from './zzz';\nconst b = 1;\n|\n</script>`,
		],
		[
			'of <script setup> beside a <script> without imports',
			`<script lang="ts">\nexport default {};\n</script>\n<script setup lang="ts">\n${vueImport}\n^const a = 1;\n|\n</script>`,
		],
		[
			'of <script setup> beside a <script> that starts with code',
			`<script lang="ts">export const b = 1;</script>\n<script setup lang="ts">\n${vueImport}\n^defineProps<{ a?: string }>();\n|\n</script>`,
		],
		[
			'of the <script> beside <script setup>, where both have imports',
			`<script lang="ts">\n${vueImport}\n^export default {};\n</script>\n<script setup lang="ts">\nimport {} from 'vue';\nconst a = 1;\n|\n</script>`,
		],
	] as const
) {
	test(`Auto import among the imports ${name}`, async () => {
		const getExpected = (content: string, line: string) =>
			content.replace('|', '').replace(/\^([ \t]*)/, (_, indent) => `${indent}${line}\n${indent}`);
		for (const newLine of ['\n', '\r\n']) {
			const component = `${script.replace('|', '')}\n\n<template><| /></template>\n`;
			// without `<script setup>` the component is an option as well
			const expected = script.includes('<script setup')
				? component
				: component.replace('export default {}', 'export default { components: { Comp } }');
			assert.strictEqual(
				await applyCompletionItem(
					'tsconfigProject/fixture.vue',
					component.replace('^', '').replaceAll('\n', newLine),
					'Comp',
				),
				getExpected(expected.replace('|', 'Comp'), `import { Comp } from './comp';`),
			);

			const value = `${script.replace('|', 'testF|')}\n\n<template><div /></template>\n`;
			const content = value.replace('^', '').replaceAll('\n', newLine);
			const item = (await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content))
				.find(item => item.label === 'testFn');
			assert.ok(item?.additionalTextEdits);
			const document = await prepareDocument('tsconfigProject/fixture.vue', 'vue', content.replace('|', ''));
			assert.strictEqual(
				applyEdits(document, item.additionalTextEdits).replace(/\r\n/g, '\n'),
				getExpected(value, `import { testFn } from './functions';`),
			);
		}
	});
}

// TypeScript asks only the first copy of a place in the generated code, and the copy of the import is not in the function.
for (
	const [name, start] of [
		['a generic component', `<script setup lang="ts" generic="T">\n`],
		[
			'<script setup> beside a <script>',
			`<script lang="ts">\nexport const b = 1;\n</script>\n<script setup lang="ts">\n`,
		],
	] as const
) {
	test(`the lines around an import after other code see the variables of ${name}`, async () => {
		const [imported, other, code] = [`import {} from 'vue';`, `import {} from './comp';`, `const c = 1;`];
		for (
			const lines of [
				[`loc^`, imported, code],
				[imported, `loc^`, code],
				[imported, `loc^`],
				[imported, `^`, code],
				[imported, `^`],
				[imported, `^`, other],
				[imported, `loc^`, other],
				[imported, ``, `^`, ``, other],
				[imported, `^\t${other}`],
				[`${imported} ^// text`, code],
				[`${imported} /* text */^`, code],
				[`local.^`, imported, code],
				[imported, `local.^`, other],
				[`local.member(^`, imported, code],
				[imported, `local.member(^`, code],
			]
		) {
			const content = `${start}const local = { member(first: number) {} };\n${lines.join('\n')}</script>`;
			const line = lines.find(line => line.includes('^'))!;
			if (line.includes('(')) {
				const document = await prepareDocument('tsconfigProject/fixture.vue', 'vue', content.replace('^', ''));
				const help = await (await getLanguageServer()).typescript('textDocument/signatureHelp', {
					textDocument: { uri: document.uri },
					position: document.positionAt(content.indexOf('^')),
				});
				assert.strictEqual(help?.signatures[0].label, 'member(first: number): void', content);
				continue;
			}
			const labels = (await requestCompletionListToTsServer(
				'tsconfigProject/fixture.vue',
				'vue',
				content.replace('^', '|'),
			)).map(item => item.label);
			assert.ok(labels.includes(line.includes('.^') ? 'member' : 'local'), content);
		}
	});
}

test('Nothing completes in the comment behind an import after other code', async () => {
	const content =
		`<script setup lang="ts" generic="T">\nconst local = 1;\nimport {} from 'vue'; // text|\nlocal;\n</script>`;
	const { length } = await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content);
	assert.strictEqual(length, 0);
});

test('The TypeScript language server completes nothing after a self-closing script block', async () => {
	assert.deepStrictEqual(
		await requestCompletionListToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`<script setup lang="ts" />|\n\n<template><div /></template>\n`,
		),
		[],
	);
});

for (
	const [name, script, offsets] of [
		['without script', '', [0]],
		// there is no block to import into, and no item that would
		['whose script block is self-closing', `<script setup lang="ts" />\n\n`, undefined],
		['whose script block is empty', `<script setup lang="ts"></script>\n\n`, [`<script setup lang="ts">`.length]],
	] as const
) {
	test(`Auto import of the TypeScript language server leaves the template of a file ${name} as it is`, async () => {
		// at a type, where TypeScript lists what it can import
		const content = `${script}<template>{{ $attrs as C }}</template>\n`;
		const item = (await requestCompletionListToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			content.replace(`as C`, `as C|`),
		)).find(item => item.label === 'ComputedRef');
		const document = await prepareDocument('tsconfigProject/fixture.vue', 'vue', content);
		assert.deepStrictEqual(item?.additionalTextEdits?.map(edit => document.offsetAt(edit.range.start)), offsets);
	});
}

test('Auto import into a Vue file without script', async () => {
	assert.strictEqual(
		await applyCompletionItem('tsconfigProject/fixture.vue', `<template><| /></template>`, 'Comp'),
		`<script setup lang="ts">\nimport { Comp } from './comp';\n</script>\n\n<template><Comp /></template>`,
	);
});

test('Auto import into a script setup whose code a codegen plugin removes', async () => {
	assert.strictEqual(
		await applyCompletionItem(
			'languageServerCodegen/fixture.vue',
			`<script setup lang="ts">\nconst a = 1;\n</script>\n\n<template><| /></template>`,
			'Comp',
		),
		`<script setup lang="ts">\nimport { Comp } from './comp';\n\nconst a = 1;\n</script>\n\n<template><Comp /></template>`,
	);
});

test('Boolean props', async () => {
	assert.deepStrictEqual(
		await requestCompletionItemToVueServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
		<template>
			<Comp f| />
		</template>

		<script setup lang="ts">
		declare function Comp(props: { foo: boolean }): void;
		</script>
		`,
			'foo',
		),
		{
			insertTextFormat: 1,
			kind: 12,
			label: 'foo',
			textEdit: {
				newText: 'foo',
				range: {
					end: {
						character: 10,
						line: 2,
					},
					start: {
						character: 9,
						line: 2,
					},
				},
			},
		},
	);

	assert.deepStrictEqual(
		await requestCompletionItemToVueServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
		<template>
			<div sty| />
		</template>
		`,
			'style',
		),
		{
			command: {
				command: 'editor.action.triggerSuggest',
				title: 'Suggest',
			},
			insertTextFormat: 1,
			kind: 12,
			label: 'style',
			textEdit: {
				newText: 'style="$1"',
				range: {
					end: {
						character: 11,
						line: 2,
					},
					start: {
						character: 8,
						line: 2,
					},
				},
			},
		},
	);
});

test('Component props', async () => {
	const items = (await requestCompletionListToVueServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<template>
			<Comp foo="" | />
		</template>

		<script setup lang="ts">
		declare const Comp: new () => {
			$props: {
				/** The foo. */
				foo?: string;
				'onUpdate:bar'?: (value: number) => void;
				onBaz?: () => void;
			};
		};
		</script>
		`,
	)).items;
	assert.partialDeepStrictEqual(items.find(item => item.label === ':foo')?.documentation, { value: 'The foo.' });
	assert.deepStrictEqual(items.map(item => item.label).filter(label => /bar|baz/.test(label)), [
		'@update:bar',
		'v-model:bar',
		'@baz',
	]);
});

test('Component events are those that Vue takes, wherever the component declares them', async () => {
	for (
		const [component, events] of [
			['EventsArray', ['@baz', '@foo-bar']],
			// the type of the component has no name of a `string[]`
			['EventsVariable', ['@fooBar']],
			['EventsOptionsVariable', ['@fooBar', '@two']],
			// the `emits` option of `<script>` where `<script setup>` declares no event
			['EventsBesideSetup', ['@fooBar']],
			['EventsBesideSetupObject', ['@fooBar']],
			['EventsBesideModel', ['@update:modelValue']],
		] as const
	) {
		const { items } = await requestCompletionListToVueServer(
			'hoverComponentMeta/fixture.vue',
			'vue',
			`
			<template>
				<Component @| />
			</template>

			<script setup lang="ts">
			import Component from './${component}.vue';
			</script>
		`,
		);
		assert.deepStrictEqual(
			items.map(item => item.label).filter(label => /^@(foo|baz|two|update)/.test(label)).sort(),
			events,
			component,
		);
	}
});

test('A component that emits events of any name lists the listeners that are known by name', async () => {
	for (
		const [component, listeners] of [
			['EventsVariable', ['@fooBar', '@vnodeMounted']],
			['Options', ['@declared', '@foo', '@vnodeMounted']],
		] as const
	) {
		const { items } = await requestCompletionListToVueServer(
			'hoverComponentMeta/fixture.vue',
			'vue',
			`
			<template>
				<${component} @| />
			</template>

			<script setup lang="ts">
			import { defineComponent } from 'vue';
			import EventsVariable from './EventsVariable.vue';
			const events: string[] = ['foo'];
			const Options = defineComponent({
				props: { onDeclared: Function, size: { type: Number, default: 1 } },
				emits: events,
			});
			</script>
		`,
		);
		assert.deepStrictEqual(
			items.map(item => item.label).filter(label => /^@(foo|declared|vnodeMounted)/.test(label)).sort(),
			listeners,
			component,
		);
	}
});

test('Component props come from the component type, without inferring its type parameters', async () => {
	const items = (await requestCompletionListToVueServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<template>
			<Gen :value="true" f| />
		</template>

		<script setup lang="ts">
		declare const Gen: new <T>(props: { value: T; flag?: T }) => { $props: { value: T; flag?: T } };
		</script>
		`,
	)).items;
	// not a boolean prop, as `T` stays unresolved
	assert.strictEqual(items.find(item => item.label === 'flag')?.textEdit?.newText, 'flag="$1"');
});

test('Component props of an overloaded component come from its first construct signature', async () => {
	const items = (await requestCompletionListToVueServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<template>
			<Over :b="1" | />
		</template>

		<script setup lang="ts">
		declare const Over: {
			new(props: { a: string }): { $props: { a: string } };
			new(props: { b: number }): { $props: { b: number } };
		};
		</script>
		`,
	)).items;
	assert.strictEqual(items.some(item => item.label === ':a'), true);
	assert.strictEqual(items.some(item => item.label === ':b'), false);
});

test('Component props of a dynamic component', async () => {
	const items = (await requestCompletionListToVueServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<template>
			<component :is="Comp" | />
		</template>

		<script setup lang="ts">
		declare const Comp: new () => { $props: { foo?: string } };
		</script>
		`,
	)).items;
	assert.strictEqual(items.some(item => item.label === ':foo'), true);
});

test('Element attributes', async () => {
	const content = `
		<template>
			<x-foo f| />
		</template>

		<script lang="ts">
		declare module 'vue/jsx-runtime' {
			namespace JSX {
				interface IntrinsicElements {
					'x-foo': { flag?: boolean; label?: string };
				}
			}
		}
		export default {};
		</script>
		`;
	const items = (await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content)).items;
	assert.strictEqual(items.find(item => item.label === 'flag')?.textEdit?.newText, 'flag');
	assert.strictEqual(items.find(item => item.label === 'label')?.textEdit?.newText, 'label="$1"');
});

test('Directives', async () => {
	await requestCompletionItemToVueServer('fixture.vue', 'vue', `<template><div v-ht|></div></template>`, 'v-html');
	await requestCompletionItemToVueServer('fixture.vue', 'vue', `<template><div v-cl|></div></template>`, 'v-cloak');
	await requestCompletionItemToVueServer('fixture.vue', 'vue', `<template><div v-el|></div></template>`, 'v-else');
	await requestCompletionItemToVueServer('fixture.vue', 'vue', `<template><div v-p|></div></template>`, 'v-pre');
});

test('Directive modifiers', async () => {
	assert.strictEqual(
		(await requestCompletionListToVueServer(
			'fixture.vue',
			'vue',
			`<template><div :foo.|></div></template>`,
		)).items.filter(item => item.label === 'camel').length,
		1,
	);
});

test('Directive modifiers from the TypeScript language server', async () => {
	assert.deepStrictEqual(
		(await requestCompletionListToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<div v-foo.|></div>
			</template>

			<script setup lang="ts">
			let vFoo!: import('vue').FunctionDirective<any, any, 'attr' | 'prop'>;
			</script>
		`,
		)).map(item => item.label),
		['attr', 'prop'],
	);
});

for (
	const [_, content] of [
		['<script setup>', `<script setup lang="ts">\n/**| */\nfunction foo(a: number) {}\n</script>\n`],
		['<script>', `<script lang="ts">\n/**| */\nexport function foo(a: number) {}\n</script>\n`],
	] as const
) {
	test(`JSDoc comment template in ${_} comes from the TypeScript language server only`, async () => {
		assert.deepStrictEqual(
			(await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content))
				.filter(item => item.label === '/** */')
				.map(item => item.textEdit!.newText),
			['/**\n * $0\n * @param a ${1}\n */'],
		);
		assert.deepStrictEqual(
			(await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content)).items
				.filter(item => item.label === '/** */'),
			[],
		);
	});
}

// An editor joins the items of both servers: the TypeScript language server lists the template scope, which has the
// names that the template uses, and the Vue language server those that it does not use yet (`counter`, `item`, `ref`),
// as listing them in the scope would mark them used.
for (
	const [template, unused] of [
		['{{ cou|nt }}', ['counter']],
		['{{ c|ount }}', ['counter']],
		['{{ count| }}', ['counter']],
		['<span v-for="item in [1]">{{ cou|nt }}</span>', ['counter', 'item']],
		['{{ [1].map(item => cou|nt) }}', ['counter', 'item']],
		['<span :title="String(cou|nt)" />', ['counter']],
		['<span @click="cou|nt++" />', ['counter']],
	] as const
) {
	test(`setup binding completion in ${template}`, async () => {
		const content = `<script setup lang="ts">
import { ref } from 'vue';
const count = ref(1);
const counter = ref(2);
</script>
<template>${template}</template>`;
		const typescript = (await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content))
			.map(item => item.label);
		const vue = (await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content)).items
			.map(item => item.label);
		// the globals of the template scope, as at the end of the name
		const atEnd = (await requestCompletionListToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			content.replace('|', '').replace(/(?<=<template>.*)count/, 'count|'),
		)).map(item => item.label);
		assert.deepStrictEqual(typescript, atEnd);
		const variables = ['count', 'counter', 'item', 'ref', 'value', 'window'];
		const joined = [...typescript, ...vue];
		assert.deepStrictEqual(joined.filter(label => variables.includes(label)).sort(), ['count', ...unused, 'ref']);
		assert.deepStrictEqual(joined.filter((label, index) => joined.indexOf(label) !== index), []);
	});
}

test('A completion inside a name of a template expression replaces as the editor does in a script', async () => {
	const content = `<script setup lang="ts">\nconst counter = 2;\n</script>\n<template>{{ cou|nt }}</template>`;
	// the client of the tests takes no insert and replace ranges, so the server answers the insert range
	assert.strictEqual(
		await applyCompletionItem('tsconfigProject/fixture.vue', content, 'counter'),
		content.replace('cou|nt', 'counternt'),
	);
});

// Without a range an editor takes the word before the cursor as words are in HTML: `#` and `-` are part of one and `$` is not.
for (
	const [place, label, replaced] of [
		['{{ $em| }}', '$emit', '$em'],
		['{{$em|}}', '$emit', '$em'],
		['{{ |$em }}', '$emit', ''],
		['{{ $e|m }}', '$emit', '$e'],
		['{{ user-Mat| }}', 'Math', 'Mat'],
		['{{ user.$pa| }}', '$path', '$pa'],
		['{{user.$pa|}}', '$path', '$pa'],
		['<p @click="$em|"></p>', '$emit', '$em'],
		['<p :title="$em|"></p>', '$emit', '$em'],
		['<p :title="user.$pa|"></p>', '$path', '$pa'],
		['<p :title="user as Dat|"></p>', 'Date', 'Dat'],
		['<p v-for="{ $pa| } in [user]"></p>', '$path', '$pa'],
		['<Child #fo|></Child>', 'footer', 'fo'],
		['<Child><template #fo|></template></Child>', 'footer', 'fo'],
		['<Child><template v-slot:fo|></template></Child>', 'footer', 'fo'],
	]
) {
	test(`The TypeScript language server says what ${label} replaces at ${place}`, async () => {
		const content = `<script setup lang="ts">
const user = { $path: '' };
declare const Child: new () => { $slots: { footer(): any } };
</script>
<template>${place}</template>`;
		const server = await getLanguageServer();
		const document = await prepareDocument('tsconfigProject/fixture.vue', 'vue', content.replace('|', ''));
		const { items, itemDefaults } = await server.typescript('textDocument/completion', {
			textDocument: { uri: document.uri },
			position: document.positionAt(content.indexOf('|')),
		}) as CompletionList;
		const item = items.find(item => item.label === label);
		assert.ok(item);
		const range = item.textEdit ?? itemDefaults?.editRange;
		assert.ok(range);
		assert.strictEqual(
			document.getText('range' in range ? range.range : 'insert' in range ? range.insert : range),
			replaced,
		);
	});
}

test('setup binding completion at |count', async () => {
	const expression = '|count';
	const completions = await requestCompletionListToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`<script setup lang="ts">
import { ref } from 'vue';
const count = ref(1);
const counter = ref(2);
</script>
<template>{{ ${expression} }}</template>`,
	);
	// as in a name: the template scope, and from the Vue language server the bindings that the template does not read
	const vue = (await requestCompletionListToVueServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`<script setup lang="ts">
import { ref } from 'vue';
const count = ref(1);
const counter = ref(2);
</script>
<template>{{ ${expression} }}</template>`,
	)).items.map(item => item.label);
	const names = [...completions.map(item => item.label), ...vue];
	assert.deepStrictEqual(
		names.filter(label => ['count', 'counter', 'ref', 'value', 'window'].includes(label)).sort(),
		['count', 'counter', 'ref'],
	);
});

// Every place where an expression starts: with nothing typed, and with a name that no scope has yet. An editor joins the
// items of both servers, so each name is in one of them, once.
for (
	const [place, ...locals] of [
		// where the expression is empty
		['{{ | }}'],
		['{{|}}'],
		['<div :title="|"></div>'],
		['<Foo :title="|" />'],
		['<div v-if="|"></div>'],
		['<div v-show="|"></div>'],
		['<input v-model="|">'],
		['<div v-bind="|"></div>'],
		['<div @click="|"></div>', '$event'],
		['<div v-for="item in [1]" :key="|"></div>', 'item'],
		['<div v-for="item in |"></div>'],
		// where a name is missing
		['{{ count + | }}'],
		['{{ !| }}'],
		['{{ (() => { const x = | })() }}'],
		['<div v-for="item in [1]">{{ (() => { const x = | })() }}</div>', 'item'],
		['{{ count ? | : 1 }}'],
		['<div v-for="item in [1]" @click="item ? | : 1"></div>', 'item', '$event'],
		['<div :class="{ a: | }"></div>'],
		['<div @click="count = |"></div>', '$event'],
		// a name alone, which is a function to Vue until more follows
		['<div @click="$e|"></div>', '$event'],
		['<div v-for="item in [1]" @click="|c"></div>', 'item', '$event'],
		// before a comment, or a blank that is a character reference, that a name follows
		['{{ |/* c */count }}'],
		['{{ count + | /* c */ counter }}'],
		['{{ String(|/* c */ counter) }}'],
		['<div :title="count +|&#32;counter"></div>'],
		// where the code is complete
		['{{ String(|) }}'],
		['{{ [|] }}'],
		['{{ (() => { | })() }}'],
		// before what is no name
		['{{ |1 }}'],
		["{{ |'a' }}"],
		['{{ |!count }}'],
		['{{ String(count,| 1) }}'],
		['<div :title="[1, |{ count }]"></div>'],
		['<div v-for="item in |[count]" :key="item"></div>'],
		['<div @click="|if (count) {}"></div>', '$event'],
		['{{ (() => { |return 1 })() }}'],
		// after an expression, where a script lists its variables too, and at a keyword
		['{{ count | }}'],
		['{{ count |}}'],
		['{{ count.toFixed |}}'],
		['{{ String(1)|.length }}'],
		['{{ (count as any) | }}'],
		['{{ typeof| count }}'],
		['{{ this| }}'],
		['<p @click="true|"></p>', '$event'],
		['<p :title="|null"></p>'],
		// in a function of the expression
		['{{ [1].map(local => |1) }}', 'local'],
		['{{ (() => { const local = 1; |return 1 })() }}', 'local'],
		['{{ [1].map(local => |) }}', 'local'],
		['{{ [1].map(local => lo|) }}', 'local'],
		['<div @click="() => { const local = 1; return lo|; }"></div>', 'local'],
	]
) {
	test(`names of a new expression in ${place}`, async () => {
		const content = `<script setup lang="ts">
import { ref } from 'vue';
const count = ref(1);
const counter = ref(2);
defineProps<{ size: number }>();
</script>
<template>${place}</template>`;
		const names = [
			...await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content),
			...(await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content)).items,
		].map(item => item.label);
		const expected = ['count', 'counter', 'size', '$attrs', 'Math', 'typeof', ...locals];
		assert.deepStrictEqual(expected.map(name => names.filter(other => other === name).length), expected.map(() => 1));
		assert.deepStrictEqual(names.filter(name => name === 'window' || name.startsWith('__VLS_')), []);
	});
}

// a style reads the template scope too, whether or not the template has an expression
for (const template of ['<template>{{ size }}</template>\n', '<template><div /></template>\n', '']) {
	for (
		const place of [
			'v-bind(|)',
			'v-bind( | )',
			`v-bind('|')`,
			'v-bind(c|)',
			'v-bind(count + |)',
			'v-bind("count + c|")',
		]
	) {
		test(`names of a new expression in ${place} of a style with the template ${JSON.stringify(template)}`, async () => {
			const content = `<script setup lang="ts">
import { ref } from 'vue';
const count = ref(1);
const counter = ref(2);
defineProps<{ size: number }>();
</script>
${template}<style>
.a { color: ${place}; }
</style>`;
			const names = [
				...await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content),
				...(await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content)).items,
			].map(item => item.label);
			const expected = ['count', 'counter', 'size', '$attrs', 'Math'];
			assert.deepStrictEqual(expected.map(name => names.filter(other => other === name).length), expected.map(() => 1));
			assert.ok(!names.includes('window'));
		});
	}
}

test('A style completes CSS outside the expression of a v-bind() only', async () => {
	const complete = async (declaration: string) =>
		(await requestCompletionListToVueServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`<script setup lang="ts">\nconst count = 1;\n</script>\n<style>\n.a { ${declaration} }\n</style>`,
		)).items.map(item => item.label).filter(label => ['count', 'inherit', 'red'].includes(label)).sort();
	assert.deepStrictEqual(await complete('color: |;'), ['inherit', 'red']);
	assert.deepStrictEqual(await complete('color: v-bind(count) |;'), ['inherit', 'red']);
	assert.deepStrictEqual(await complete('--color: v-bind(|)'), ['count']);
	assert.deepStrictEqual(await complete('color: v-bind(count.|)'), []);
});

// TypeScript completes the word there from the code around, so that names of the Vue server would be listed twice
test('no names at a word that starts where a name may be typed but is no name', async () => {
	for (const place of ['{{ co| => 1 }}', '{{ count as| any }}', '<p @click="if| (count) {}"></p>']) {
		const { items } = await requestCompletionListToVueServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`<script setup lang="ts">\nconst count = 1;\nconst counter = 2;\n</script>\n<template>${place}</template>`,
		);
		assert.deepStrictEqual(items.map(item => item.label).filter(label => ['counter', 'typeof'].includes(label)), []);
	}
});

// the places of a type, of a member, of a key of an object with a known type, and of a name that the code declares
for (
	const place of [
		'{{ count as | }}',
		'{{ count as co| }}',
		'{{ ((x: |) => x)(count) }}',
		'<p :title="count satisfies |"></p>',
		'<p v-for="x in count as |"></p>',
		'<p @click="let x: |"></p>',
		'{{ count.| }}',
		'{{ [count. |, 1] }}',
		'<Foo v-bind="{ | }" />',
		'<Foo v-bind="{ |size: count }" />',
		'<p :style="{ | }"></p>',
		'<p @click="const co| = count"></p>',
		'{{ ((co|) => count)(1) }}',
		'{{ (function co|() {})() }}',
	]
) {
	test(`no names of the template scope in ${place}`, async () => {
		const content = `<script setup lang="ts">
const count = 1;
const counter = 2;
function Foo(props: { size: number }) {}
</script>
<template>${place}</template>`;
		const typescript = (await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content))
			.map(item => item.label);
		const vue = (await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content)).items
			.map(item => item.label);
		assert.deepStrictEqual(
			[...typescript, ...vue].filter(name => ['$attrs', 'count', 'counter'].includes(name)),
			[],
		);
		assert.deepStrictEqual(vue.filter(name => typescript.includes(name)), []);
	});
}

// The Vue language server alone completes the key of an object literal: TypeScript lists what the generated code sees where the
// object has no type. Its names are those that a shorthand property can read, or else the keys of the type.
const objectScripts = {
	'TypeScript': `<script setup lang="ts">
import { ref } from 'vue';
defineProps<{ /** Whether it is open. */ open?: boolean }>();
const count = ref(1);
const counter = 2;
const list = [1];
</script>`,
	'JavaScript': `<script setup>
import { ref } from 'vue';
defineProps({ open: Boolean });
const count = ref(1);
const counter = 2;
const list = [1];
</script>`,
	'no script': '',
};
async function requestNames(content: string, fileName = 'tsconfigProject/fixture.vue') {
	return [
		...await requestCompletionListToTsServer(fileName, 'vue', content),
		...(await requestCompletionListToVueServer(fileName, 'vue', content)).items,
	]
		.filter(({ kind }) =>
			kind !== 14 satisfies typeof CompletionItemKind.Keyword
			// the words of the generated code in JavaScript
			&& kind !== 1 satisfies typeof CompletionItemKind.Text
		)
		.map(({ label }) => label)
		.sort();
}
for (const [kind, script] of Object.entries(objectScripts)) {
	for (
		const place of [
			'{{ { | } }}',
			'{{ {| } }}',
			'{{ {|} }}',
			'{{ { a: 1, | } }}',
			'{{ { a: 1,| } }}',
			'{{ { |a: 1 } }}',
			'{{ { a|: 1 } }}',
			'{{ { | a: 1 } }}',
			'{{ { ...$attrs, | } }}',
			'{{ { |...$attrs } }}',
			'{{ { a: { | } } }}',
			'{{ [{ | }] }}',
			'{{ { a() {}, | } }}',
			'{{ { /* a */ | } }}',
			'<p :foo="{ | }" />',
			'<p :foo="{ a: 1, | }" />',
			'<p :foo="{\n\t|\n}" />',
			'<p :class="{ | }" />',
			'<p :class="[{ a: true, | }]" />',
		]
	) {
		test(`the key of an object without a type completes the names of the template: ${JSON.stringify(place)} with ${kind}`, async () => {
			const names = await requestNames(`${script}\n<template>${place}</template>`);
			assert.ok(names.includes('$attrs'));
			assert.deepStrictEqual(names, await requestNames(`${script}\n<template>{{ | }}</template>`));
		});
	}
}

test('the key of an object completes the names that the code around it declares', async () => {
	for (
		const [place, ...expected] of [
			['{{ list.map(item => ({ | })) }}', 'item'],
			['{{ list.map(item => ({ a: 1, | })) }}', 'item'],
			['<p v-for="item in list" :foo="{ | }" />', 'item'],
			['<p v-for="item in list">{{ { a: item, | } }}</p>', 'item'],
			['<p @click="() => { const item = 1; counter({ | }); }" />', 'item'],
			['<p @click="counter({ | })" />', '$event'],
			['<Foo v-slot="{ item }">{{ { | } }}</Foo>', 'item'],
			['<Foo v-slot="{ a = { | } }" />'],
			// a variable that hides a prop
			['<p v-for="open in list">{{ { | } }}</p>'],
			['<p v-for="open in list">{{ open }}{{ { a: 1, | } }}</p>'],
		] as const
	) {
		const names = await requestNames(`${objectScripts.TypeScript}\n<template>${place}</template>`);
		assert.deepStrictEqual(
			names.filter(name => ['$event', 'item', 'count', 'open', 'window'].includes(name)),
			['count', 'open', ...expected].sort(),
			place,
		);
	}
});

const typedScript = `<script setup lang="ts">
interface Options {
	/** The first one. */
	alpha: number;
	beta?: string;
	'kebab-key'?: 1;
	nested?: { gamma: 1 };
	run(times: number): void;
}
type Union = [string, string[], { one: 1 }, { two?: 2 }][number];
declare const Child: new () => {
	$props: { options?: Options; union?: Union; any?: any; unknown?: unknown; record?: Record<string, 1>; empty?: {} };
};
declare const rest: { rest: 1 };
declare function withPrivate(value: Private): void;
declare function withKeywords(value: { class: string; default: 1 }): void;
declare function generic<T extends { alpha: number }>(value: T): void;
declare function identity<T>(value: T): void;
class Private { private a = 1; b = 2; }
</script>`;
for (
	const [place, ...expected] of [
		['<Child :options="{ | }" />', 'alpha', 'run', `'kebab-key'?`, 'beta?', 'nested?'],
		['<Child :options="{ |alpha: 1 }" />', 'alpha', 'run', `'kebab-key'?`, 'beta?', 'nested?'],
		['<Child :options="{ al|: 1 }" />', 'alpha', 'run', `'kebab-key'?`, 'beta?', 'nested?'],
		['<Child :options="{ alpha: 1, | }" />', 'run', `'kebab-key'?`, 'beta?', 'nested?'],
		['<Child :options="{ | alpha: 1 }" />', 'run', `'kebab-key'?`, 'beta?', 'nested?'],
		['<Child :options="{ ...rest, | }" />', 'alpha', 'run', `'kebab-key'?`, 'beta?', 'nested?'],
		['<Child :options="{ nested: { | } }" />', 'gamma'],
		['<Child :options="{ nested: { gamma: 1, | } }" />'],
		['<Child :union="{ | }" />', 'one', 'two?'],
		['{{ generic({ | }) }}', 'alpha'],
		['{{ withKeywords({ | }) }}', 'class', 'default'],
		['{{ withKeywords({ default: 1, | }) }}', 'class'],
	] as const
) {
	test(`the key of an object with a type completes the keys: ${place}`, async () => {
		const content = `${typedScript}\n<template>${place}</template>`;
		assert.deepStrictEqual(await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content), []);
		const { items } = await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content);
		assert.deepStrictEqual(
			items
				.sort((a, b) => a.sortText! < b.sortText! ? -1 : a.sortText! > b.sortText! ? 1 : a.label < b.label ? -1 : 1)
				.map(({ label }) => label),
			expected,
		);
	});
}

// a component whose props are a union has the props of all members, and with a prop that tells them apart, those of the
// members that take its value
const unionScript = `<script setup lang="ts">
type Component<P> = new () => { $props: P & { label?: string; onDone?: () => void } };
type Text = [{ type: 'text' }, { type: 'link'; href: string }][number];
declare const Text: Component<Text>;
declare const Flag: Component<[{ multiple: true; values: string[] }, { multiple?: false; value?: boolean }][number]>;
declare const Kinds: Component<[{ kind: 1; one: 1 }, { kind: 2; two: 1; both: 1 }, { kind: 3; three?: 1; both: 1 }][number]>;
declare const Nested: Component<[
	{ kind: 1; multiple: true; values: string[] },
	{ kind: 1; multiple?: false; value?: boolean },
	{ kind: 2; two: 1 },
][number]>;
declare const PassesOn: Component<[{ kind: 1; one: 1 }, { kind: 2; two: 1 }][number]> & {
	__VLS_ft: Component<{ one?: string; both?: string }>;
};
declare const Apart: Component<[{ a?: 1 }, { b?: 1; 'c-d': 2 }][number]>;
declare const One: Component<{ type: 'text'; href?: string }>;
declare const Generic: <T extends string>(props: { of: T } & Text) => any;
declare const either: ['text', 'link'][number];
const link = 'link';
</script>`;
for (
	const [place, ...expected] of [
		['<Text | />', 'href', 'label', 'type'],
		['<Text type="link" | />', 'href', 'label', 'type'],
		['<Text type="text" | />', 'label', 'type'],
		['<Text :type="link" | />', 'href', 'label'],
		['<Text :type="either" | />', 'href', 'label'],
		['<Text type="none" | />', 'href', 'label', 'type'],
		['<Text type="link" :hr|ef="1" />', 'href', 'label', 'type'],
		['<Text type="text" :hr|ef="1" />', 'label', 'type'],
		['<Text | type="text" />', 'label', 'type'],
		['<Text type="text" @done="link" v-bind="$attrs" |></Text>', 'label', 'type'],
		['<component :is="Text" type="text" | />', 'label', 'type'],
		['<Generic of="a" type="text" | />', 'of', 'type'],
		['<Generic of="a" type="link" | />', 'href', 'of', 'type'],
		['<Flag | />', 'label', 'multiple', 'value', 'values'],
		['<Flag multiple | />', 'label', 'multiple', 'values'],
		['<Flag :multiple="false" | />', 'label', 'value'],
		['<Kinds | />', 'both', 'kind', 'label', 'one', 'three', 'two'],
		['<Kinds :both="1" | />', 'kind', 'label', 'one', 'three', 'two'],
		['<Kinds :kind="3" | />', 'both', 'label', 'three'],
		// what tells the members apart and is not written yet leaves out none
		['<Nested :kind="1" | />', 'label', 'multiple', 'value', 'values'],
		['<Nested :kind="1" :multiple="true" | />', 'label', 'values'],
		['<Nested :kind="1" multiple | />', 'label', 'multiple', 'values'],
		// `one` is a prop of the component, and does not reach the one below
		['<PassesOn :kind="2" | />', 'both', 'label', 'two'],
		['<PassesOn :kind="1" | />', 'both', 'label', 'one'],
		['<Apart | />', 'a', 'b', 'c-d', 'label'],
		['<One type="text" | />', 'href', 'label', 'type'],
	] as const
) {
	test(`a component whose props are a union completes the props that fit: ${place}`, async () => {
		const { items } = await requestCompletionListToVueServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`${unionScript}\n<template>${place}</template>`,
		);
		const names = new Set(
			'type href label multiple value values kind one two three both a b c-d of'.split(' ').map(name => `:${name}`),
		);
		assert.deepStrictEqual(
			items.filter(({ label }) => names.has(label)).map(({ label }) => label.slice(1)).sort(),
			expected,
		);
	});
}

test('the props that some members of a union have keep their documentation, and a boolean one needs no value', async () => {
	const content = (tag: string) =>
		`<script setup lang="ts">
declare const Foo: new () => {
	$props: [{
		kind: 1;
		/** The size. */
		size: number;
	}, {
		kind: 2;
		/** Whether it is open. */
		open?: boolean;
		onDone?: () => void;
	}][number];
};
</script>
<template>${tag}</template>`;
	const { items } = await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content('<Foo o| />'));
	const show = (label: string) => {
		const { documentation, textEdit } = items.find(item => item.label === label)!;
		return [typeof documentation === 'object' ? documentation.value : documentation, textEdit?.newText];
	};
	assert.deepStrictEqual([show(':size'), show('open'), show(':open')], [
		['The size.', ':size="$1"'],
		['Whether it is open.', 'open'],
		['Whether it is open.', ':open="$1"'],
	]);
	assert.ok(items.some(({ label }) => label === '@done'));
	const narrowed = await requestCompletionListToVueServer(
		'tsconfigProject/fixture.vue',
		'vue',
		content('<Foo :kind="1" | />'),
	);
	assert.ok(!narrowed.items.some(({ label }) => label === '@done'));
});

// a word of a `class` attribute, or of a string in a `:class`, is a class name of the scoped styles: each is listed once,
// but for those that the attribute or the string has elsewhere
const classStyles = `<style>
.plain { color: red; }
</style>
<style module>
.mod { color: red; }
</style>
<style scoped>
.zebra { color: red; }
.zebra-crossing, .zebra:hover { color: red; }
:deep(.zoo) { color: red; }
</style>`;
const classNames = ['plain', 'mod', 'zebra', 'zebra-crossing', 'zoo'];
const classScripts = {
	'TypeScript': `<script setup lang="ts">\ndefineProps<{ open?: boolean }>();\n</script>\n`,
	'JavaScript': `<script setup>\ndefineProps({ open: Boolean });\n</script>\n`,
	'no script': '',
};
for (
	const [place, ...expected] of [
		['<p class="|" />', 'zebra', 'zebra-crossing', 'zoo'],
		['<p class="z|" />', 'zebra', 'zebra-crossing', 'zoo'],
		['<p class="ze|bra" />', 'zebra', 'zebra-crossing', 'zoo'],
		['<p class="zebra |" />', 'zebra-crossing', 'zoo'],
		['<p class="zebra z|" />', 'zebra-crossing', 'zoo'],
		['<p class="zebra | zoo" />', 'zebra-crossing'],
		['<p class="zebra\n\t|\n\tzoo" />', 'zebra-crossing'],
		[`<p :class="'|'" />`, 'zebra', 'zebra-crossing', 'zoo'],
		[`<p :class="'z|'" />`, 'zebra', 'zebra-crossing', 'zoo'],
		[`<p :class='"zebra |"' />`, 'zebra-crossing', 'zoo'],
		['<p :class="`|`" />', 'zebra', 'zebra-crossing', 'zoo'],
		[`<p :class="['|']" />`, 'zebra', 'zebra-crossing', 'zoo'],
		[`<p :class="['zebra z|', { zoo: open }]" />`, 'zebra-crossing', 'zoo'],
		[`<p :class="{ '|': open }" />`, 'zebra', 'zebra-crossing', 'zoo'],
		[`<p :class="[{ 'zebra z|': open }]" />`, 'zebra-crossing', 'zoo'],
		[`<p :class="{ zebra: open, '|': open }" />`, 'zebra-crossing', 'zoo'],
		[`<p :class="{ zoo, ['z|']: open }" />`, 'zebra', 'zebra-crossing'],
		[`<component :is="'p'" class="|" />`, 'zebra', 'zebra-crossing', 'zoo'],
		['<div v-for="i in 2"><b v-if="i"><i class="|" /></b></div>', 'zebra', 'zebra-crossing', 'zoo'],
		// a key without quotes
		['<p :class="{ | }" />', 'zebra', 'zebra-crossing', 'zoo'],
		['<p :class="{ z| }" />', 'zebra', 'zebra-crossing', 'zoo'],
		['<p :class="{ z|: open }" />', 'zebra', 'zebra-crossing', 'zoo'],
		['<p :class="{ |zebra: open }" />', 'zebra', 'zebra-crossing', 'zoo'],
		['<p :class="{ | zebra: open }" />', 'zebra-crossing', 'zoo'],
		['<p :class="{ zebra: open, | }" />', 'zebra-crossing', 'zoo'],
		['<p :class="{ zoo, z| }" />', 'zebra', 'zebra-crossing'],
		[`<p :class="['zoo', { 'zebra zoo': open, | }]" />`, 'zebra-crossing'],
		// no word of a class
		['<p id="|" />'],
		[`<p :id="'|'" />`],
		['<p class="zebra"| />'],
		['<p :class="[|]" />'],
		['<p :class="|" />'],
		['<p :class="{ zebra: | }" />'],
		['<p :class="{ zebra: { | } }" />'],
		['<p :id="{ | }" />'],
	] as const
) {
	for (const [kind, script] of Object.entries(classScripts)) {
		test(`class names in ${place.replace(/\s+/g, ' ')} with ${kind}`, async () => {
			const content = `${script}<template>${place}</template>\n${classStyles}`;
			const names = [
				...await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content),
				...(await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content)).items,
			]
				// TypeScript lists the words of a JavaScript file as text
				.filter(item => item.kind !== 1 satisfies typeof CompletionItemKind.Text)
				.map(item => item.label);
			assert.deepStrictEqual(names.filter(name => classNames.includes(name)).sort(), expected);
		});
	}
}

test('class names at the key of an object come first, with quotes where they need them, but for the names of variables', async () => {
	const script = `<script setup lang="ts">
defineProps<{ zebra?: boolean }>();
const zoo = 1;
declare const Child: new () => { $props: { class?: { small?: boolean; mod?: boolean; zebra?: boolean } } };
</script>`;
	const getContent = (place: string) => `${script}\n<template>${place}</template>\n${classStyles}`;
	for (
		const [place, ...expected] of [
			['<p :class="{ | }" />', 'zebra-crossing', 'zebra', 'zoo'],
			['<p :class="{ z| }" />', 'zebra-crossing', 'zebra', 'zoo'],
			['<p :class="{ z|: 1 }" />', 'zebra-crossing', 'zebra', 'zoo'],
			['<p v-for="zebra in 2" :class="{ z| }" />', 'zebra-crossing', 'zebra', 'zoo'],
			['<Child :class="{ | }" />', 'zebra-crossing', 'zoo', 'mod?', 'small?', 'zebra?'],
		] as const
	) {
		const names = [
			...await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', getContent(place)),
			...(await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', getContent(place))).items,
		]
			.sort((a, b) => a.sortText! < b.sortText! ? -1 : a.sortText! > b.sortText! ? 1 : a.label < b.label ? -1 : 1)
			.map(item => item.label);
		assert.deepStrictEqual(names.filter(name => classNames.includes(name) || name.endsWith('?')), expected, place);
	}
	for (
		const [place, result] of [
			['<p :class="{ | }" />', `<p :class="{ 'zebra-crossing' }" />`],
			['<p :class="{ z|: 1 }" />', `<p :class="{ 'zebra-crossing': 1 }" />`],
			[`<p :class='{ a: 1, z| }' />`, `<p :class='{ a: 1, "zebra-crossing" }' />`],
		] as const
	) {
		assert.strictEqual(
			await applyCompletionItem('tsconfigProject/fixture.vue', getContent(place), 'zebra-crossing'),
			getContent(result),
		);
	}
});

test('class names that a style writes with escapes are completed without them', async () => {
	const styles = `<style scoped>\n.md\\:flex { }\n.content-\\[\\'x\\'\\] { }\n</style>`;
	const getContent = (place: string) => `<template>${place}</template>\n${styles}`;
	for (
		const [place, name, result] of [
			['<p class="|" />', 'md:flex', '<p class="md:flex" />'],
			['<p class="md:f|" />', 'md:flex', '<p class="md:flex" />'],
			[`<p :class="{ '|': true }" />`, 'md:flex', `<p :class="{ 'md:flex': true }" />`],
			['<p :class="{ m| }" />', 'md:flex', `<p :class="{ 'md:flex' }" />`],
			['<p :class="{ c| }" />', "content-['x']", `<p :class="{ 'content-[\\'x\\']' }" />`],
		] as const
	) {
		assert.strictEqual(
			await applyCompletionItem('tsconfigProject/fixture.vue', getContent(place), name),
			getContent(result),
		);
	}
	// where it would end the string
	const { items } = await requestCompletionListToVueServer(
		'tsconfigProject/fixture.vue',
		'vue',
		getContent(`<p :class="['|']" />`),
	);
	assert.deepStrictEqual(items.map(item => item.label), ['md:flex']);
});

test('class names stand beside the values that a component has for its `class`', async () => {
	const content = `<script setup lang="ts">
declare const Child: new () => { $props: { class?: keyof { small: 1; big: 1 } } };
</script>
<template><Child class="|" /></template>
${classStyles}`;
	const names = [
		...await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content),
		...(await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content)).items,
	].map(item => item.label);
	assert.deepStrictEqual(names.sort(), ['big', 'small', 'zebra', 'zebra-crossing', 'zoo']);
});

for (
	const [option, styles, ...expected] of [
		['true', classStyles, 'mod', 'plain', 'zebra', 'zebra-crossing', 'zoo'],
		['"scoped"', classStyles, 'zebra', 'zebra-crossing', 'zoo'],
		['false', classStyles],
		['"scoped"', '<style>\n.plain { color: red; }\n</style>'],
		['"scoped"', ''],
	] as const
) {
	test(`a class attribute lists ${expected.length} names with \`resolveStyleClassNames ${option}\` and the styles ${JSON.stringify(styles)}`, async () => {
		const content = `<!-- @resolveStyleClassNames ${option} -->\n<template><p class="|" /></template>\n${styles}`;
		const names = [
			...await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content),
			...(await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content)).items,
		].map(item => item.label);
		assert.deepStrictEqual(names.sort(), expected);
	});
}

for (
	const place of ['p(class="|")', `p(:class="'|'")`, 'p(:class="{ z| }")', `p(:class="['zebra', { 'z|': true }]")`]
) {
	test(`class names in the Pug template ${place}`, async () => {
		const { items } = await requestCompletionListToVueServer(
			'tsconfigPug/fixture.vue',
			'vue',
			`<template lang="pug">\n${place}\n</template>\n${classStyles}`,
		);
		assert.deepStrictEqual(
			items.map(item => item.label).filter(name => classNames.includes(name)).sort(),
			['zebra', 'zebra-crossing', 'zoo'],
		);
	});
}

test('An accepted class name takes the place of the word up to the cursor', async () => {
	for (
		const [place, result] of [
			['<p class="a z|" />', '<p class="a zebra-crossing" />'],
			['<p class="a | b" />', '<p class="a zebra-crossing b" />'],
			['<p class="zebra-c|" />', '<p class="zebra-crossing" />'],
			[`<p :class="['a&amp;b zebra-|']" />`, `<p :class="['a&amp;b zebra-crossing']" />`],
		] as const
	) {
		assert.strictEqual(
			await applyCompletionItem(
				'tsconfigProject/fixture.vue',
				`<template>${place}</template>\n${classStyles}`,
				'zebra-crossing',
			),
			`<template>${result}</template>\n${classStyles}`,
		);
	}
});

test('A class name that is typed into the style is listed', async () => {
	const template = '<template><p class="|" /></template>\n<style scoped>\n.zebra { color: red; }\n';
	for (const [added, expected] of [['', ['zebra']], ['.zoo {}\n', ['zebra', 'zoo']], ['', ['zebra']]] as const) {
		const { items } = await requestCompletionListToVueServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`${template}${added}</style>`,
		);
		assert.deepStrictEqual(items.map(item => item.label), expected);
	}
});

test('an object whose type has no key that it can set completes the names of the template', async () => {
	for (
		const place of [
			'{{ withPrivate({ | }) }}',
			'{{ identity({ | }) }}',
			'<Child :any="{ | }" />',
			'<Child :unknown="{ | }" />',
			'<Child :record="{ | }" />',
			'<Child :empty="{ | }" />',
		]
	) {
		const names = await requestNames(`${typedScript}\n<template>${place}</template>`);
		assert.ok(names.includes('rest'), place);
		assert.ok(!names.includes('window') && !names.includes('b'), place);
	}
});

test('the key of an object is accepted with the quotes that it needs, and shows its type and documentation', async () => {
	for (
		const [place, label, result] of [
			['<Child :options="{ | }" />', `'kebab-key'?`, `<Child :options="{ 'kebab-key' }" />`],
			[`<Child :options='{ | }' />`, `'kebab-key'?`, `<Child :options='{ "kebab-key" }' />`],
			['<Child :options="{ k| }" />', `'kebab-key'?`, `<Child :options="{ 'kebab-key' }" />`],
			['<Child :options="{ be|: 1 }" />', 'beta?', '<Child :options="{ beta: 1 }" />'],
			['{{ { re| } }}', 'rest', '{{ { rest } }}'],
			['{{ { | } }}', 'rest', '{{ { rest } }}'],
		] as const
	) {
		assert.strictEqual(
			await applyCompletionItem('tsconfigProject/fixture.vue', `${typedScript}\n<template>${place}</template>`, label),
			`${typedScript}\n<template>${result}</template>`,
		);
	}
	const show = async (content: string, label: string) => {
		const { detail, documentation } = await requestCompletionItemToVueServer(
			'tsconfigProject/fixture.vue',
			'vue',
			content,
			label,
		);
		return [detail, typeof documentation === 'object' ? documentation.value : documentation];
	};
	for (const place of ['{ | }', '{ a| }', '{ al|: 1 }']) {
		const content = `${typedScript}\n<template><Child :options="${place}" /></template>`;
		assert.deepStrictEqual(await show(content, 'alpha'), ['(property) alpha: number', 'The first one.']);
	}
	const content = `${objectScripts.TypeScript}\n<template>{{ { | } }}</template>`;
	assert.deepStrictEqual(await show(content, 'open'), ['(property) open: boolean', undefined]);
	assert.deepStrictEqual(await show(content, 'count'), ['(property) count: number', undefined]);
});

// the scope that TypeScript lists at a place has the locals that this scope reads, not those of the same name that another
// one does; the body of a pug mixin is in the scope of each of its calls
for (
	const [name, template] of [
		['item', '<template><p v-for="item in list">{{ item }}</p>{{ list.map(item => it|) }}</template>'],
		['item', '<template><p v-for="item in list">{{ item }}</p><p v-for="item in list">{{ | }}</p></template>'],
		['item', '<template><p v-for="item in list"><b v-for="x in list">{{ item }}</b>{{ | }}</p></template>'],
		['item', '<template><p v-for="item in list">{{ item }}{{ | }}</p></template>'],
		['$event', '<template><p @click="$event"></p><p @click="$event => { | }"></p></template>'],
		[
			'item',
			`<template lang="pug">
mixin row
  b {{ i| }}
ul
  li(v-for="item in list") {{ item }}
    +row
+row
</template>`,
		],
	] as const
) {
	test(`the local ${name} is listed once in ${template.replaceAll('\n', ' ')}`, async () => {
		const fileName = template.includes('"pug"') ? 'tsconfigPug/fixture.vue' : 'tsconfigProject/fixture.vue';
		const content = `<script setup lang="ts">\nconst list = [1];\n</script>\n${template}`;
		const names = [
			...await requestCompletionListToTsServer(fileName, 'vue', content),
			...(await requestCompletionListToVueServer(fileName, 'vue', content)).items,
		].map(item => item.label);
		assert.deepStrictEqual(names.filter(other => other === name), [name]);
	});
}

// a variable hides the one of its name around it, and has nothing of its type: an intersection of the two has no members
// where one is a literal or a boolean and excludes the other, and TypeScript then lists nothing at all
for (
	const [setup, template] of [
		['const open = 1;', '{{ open }}<p v-for="open in list">{{ | }}</p>'],
		['const open = 1;', '{{ open }}<p v-for="open in list"><b v-for="x in list">{{ x }}{{ | }}</b></p>'],
		['defineProps<{ open: boolean }>();', '<p v-for="open in list">{{ open }}{{ | }}</p>'],
		['interface Props { open: boolean }\ndefineProps<Props>();', '<p v-for="open in list">{{ open }}{{ | }}</p>'],
		['defineProps({ open: Boolean });', '<Child v-slot="{ row: open }">{{ open }}{{ | }}</Child>'],
		["defineProps<{ open: boolean }>();\nconst open = ref('');", '{{ open }}{{ | }}'],
		// what only the types know
		['defineProps<Imported>();', '<p v-for="open in list">{{ open }}{{ | }}</p>'],
		["defineProps<Imported>();\nconst open = ref('');", '{{ open }}{{ | }}'],
		['defineProps<Imported>();', '<p v-for="open in list"><b @click="(e: number) => { open; | }"></b></p>'],
		["defineModel<boolean>('open');\nconst open = ref('');", '{{ open }}<p v-for="x in list">{{ x }}{{ | }}</p>'],
		[
			"defineProps<{ open: boolean }>();\nconst open = ref('');",
			'<p></p></template><style>p { color: v-bind(open); width: v-bind(|) }</style><template lang="html">',
		],
	] as const
) {
	test(`the scope of ${template} with ${setup.replaceAll('\n', ' ')}`, async () => {
		const content = `<script setup lang="ts">
import { ref } from 'vue';
import type { Imported } from './importedProps';
import Child from './slotRow.vue';
const list = [''];
void [ref, Child];
${setup}
</script>
<template>${template}</template>`;
		await prepareDocument(
			'tsconfigProject/slotRow.vue',
			'vue',
			`<script setup lang="ts">\ndefineSlots<{ default(props: { row: string }): any }>();\n</script>`,
		);
		await prepareDocument(
			'tsconfigProject/importedProps.ts',
			'typescript',
			`export interface Imported { open: boolean }`,
		);
		const names = [
			...await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content),
			...(await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content)).items,
		].map(item => item.label);
		assert.deepStrictEqual(names.filter(name => ['open', '$attrs'].includes(name)).sort(), ['$attrs', 'open']);
	});
}

// the members of an options component, which only its type knows
for (
	const [place, name, type] of [
		[`<p v-for="open in ['a']">{{ open }}{{ | }}</p>`, 'open', undefined],
		[`<p v-for="open in ['a']">{{ | }}</p>`, 'open', '"a"'],
		[`<p v-for="row in ['a']">{{ row }}{{ | }}</p>`, 'row', undefined],
		[`<p v-for="row in ['a']">{{ | }}</p>`, 'row', '"a"'],
	] as const
) {
	test(`${name} is listed once in ${place} of an options component`, async () => {
		const content = `<script lang="ts">
import { defineComponent } from 'vue';
export default defineComponent({ props: { open: Boolean }, data: () => ({ row: true }) });
</script>
<template>${place}</template>`;
		const typescript = await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content);
		const vue = await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content);
		const count = (items: readonly { label: string }[], name: string) =>
			items.filter(item => item.label === name).length;
		assert.deepStrictEqual([count(typescript, name), count(vue.items, name)], type ? [0, 1] : [1, 0]);
		assert.strictEqual(count(typescript, '$attrs'), 1);
		if (type) {
			const item = await requestCompletionItemToVueServer('tsconfigProject/fixture.vue', 'vue', content, name);
			assert.strictEqual(item.detail, `(property) ${name}: ${type}`);
		}
	});
}

// TypeScript resolves no member of an `Omit` of a type that depends on a type parameter, like the props with defaults
test('the props of a generic component show their types where no variable hides one', async () => {
	const content = `<script setup lang="ts" generic="T extends string">
withDefaults(defineProps<{ size: T; open?: boolean }>(), { open: true });
const other = 1;
</script>
<template>{{ other }}{{ | }}</template>`;
	const items = await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content);
	const { typescript } = await getLanguageServer();
	const { detail } = await typescript('completionItem/resolve', items.find(item => item.label === 'size'));
	assert.strictEqual(detail, '(property) size: T');
});

// Vue reads the variable, not the prop of its name; both servers have the name, the Vue server while no code reads it.
// `type`: what the entry of the Vue server shows
for (
	const [setup, template, type] of [
		['const { size } = defineProps<{ size: number }>();', '{{ | }}', 'number'],
		['const { size = 1 } = defineProps<{ size?: number }>();', '{{ | }}', 'number'],
		['const { size } = defineProps<Imported>();', '{{ | }}', 'number'],
		['const { size } = toRefs(defineProps<Imported>());', '{{ | }}', 'number'],
		['const props = defineProps<Imported>();\nconst { size } = toRefs(props);', '{{ | }}', 'number'],
		['const props = defineProps<Imported>();\nconst size = props.size;', '{{ | }}', 'number'],
		[
			'const props = defineProps<{ size: number }>();\nconst size = computed(() => `${props.size}`);',
			'{{ | }}',
			'string',
		],
		["const size = defineModel<string>('size');", '{{ | }}', 'string | undefined'],
		['const { size } = defineProps<{ size: number }>();', '{{ size }}{{ | }}', undefined],
		['defineProps<{ size: number }>();', `<p v-for="size in ['a']">{{ | }}</p>`, '"a"'],
		['defineProps<{ size: number }>();', `<p v-for="size in ['a']"><b v-for="x in 3">{{ x }}{{ | }}</b></p>`, '"a"'],
		['const size = 1;', `<p v-for="size in ['a']">{{ | }}</p>{{ size }}`, '"a"'],
		['defineProps<{ size: number }>();', '<p @click="(size: string) => { | }"></p>', 'string'],
		["defineProps<Imported>();\nconst size = ref('');", '{{ | }}', 'string'],
		['defineProps<Imported>();', `<p v-for="size in ['a']">{{ | }}</p>`, '"a"'],
		['defineProps<Imported>();', '<p @click="(size: string) => { | }"></p>', 'string'],
		['', '<p v-for="size in 3">{{ size }}{{ [1].map((size: string) => | ) }}</p>', 'string'],
		['defineProps<{ size: number }>();', '{{ | }}', undefined],
	] as const
) {
	test(`size is listed once in ${template} with ${setup.replaceAll('\n', ' ')}`, async () => {
		const content = `<script setup lang="ts">
import { computed, ref, toRefs } from 'vue';
import type { Imported } from './importedProps';
void [computed, ref, toRefs];
${setup}
</script>
<template>${template}</template>`;
		await prepareDocument(
			'tsconfigProject/importedProps.ts',
			'typescript',
			`export interface Imported { size: number }`,
		);
		const typescript = await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content);
		const vue = await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content);
		// TypeScript lists an optional property with a `?`
		const count = (items: readonly { label: string }[]) => items.filter(item => /^size\??$/.test(item.label)).length;
		assert.deepStrictEqual([count(typescript), count(vue.items)], type ? [0, 1] : [1, 0]);
		if (type) {
			const item = await requestCompletionItemToVueServer('tsconfigProject/fixture.vue', 'vue', content, 'size');
			assert.strictEqual(item.detail, `(property) size: ${type}`);
		}
	});
}

// what TypeScript shows of a name that the template reads already, with the documentation of the variable
for (
	const [place, expected] of [
		['{{ | }}', {
			count: ['number', 'the number'],
			injected: ['number | undefined', undefined],
			handler: ['(() => void) | undefined', undefined],
			kept: ['Ref<number, number>', undefined],
			fn: ['(a: string) => void', 'the function\n\n*@deprecated* — use another'],
			imported: ['number', 'the imported ref'],
		}],
		['<p v-for="(item, index) in list">{{ | }}</p>', {
			item: ['Ref<number, number>', undefined],
			index: ['number', undefined],
		}],
		['<p v-for="item in [1]">{{ list.map(item => | ) }}</p>', { item: ['Ref<number, number>', undefined] }],
		['<p @click="const count = \'\'; |"></p>', { count: ['""', undefined] }],
		['<p @click="((count: string) => count)(\'\'); |"></p>', { count: ['number', 'the number'] }],
		['<Child v-slot="{ row }"><p :title="ro|"></p></Child>', { row: ['string', undefined] }],
		['<p></p></template><style>p { color: v-bind(|) }</style><template lang="html">', {
			count: ['number', 'the number'],
		}],
	] as const
) {
	test(`the type and the documentation of the variables in ${place}`, async () => {
		const content = `<script setup lang="ts">
import { inject, ref, type Ref } from 'vue';
import { imported } from './imported';
/** the number */
const count = ref(1);
const injected = inject<Ref<number>>('injected');
const handler = inject<Ref<() => void>>('handler');
const { kept } = defineProps<{ kept: Ref<number> }>();
const list = [ref(1)];
/**
 * the function
 * @deprecated use another
 */
function fn(a: string) {}
declare const Child: new () => { $slots: { default(props: { row: string }): any } };
</script>
<template>${place}</template>`;
		await prepareDocument(
			'tsconfigProject/imported.ts',
			'typescript',
			`import { ref } from 'vue';\n/** the imported ref */\nexport const imported = ref(1);`,
		);
		const actual: Record<string, unknown> = {};
		for (const name of Object.keys(expected)) {
			const item = await requestCompletionItemToVueServer('tsconfigProject/fixture.vue', 'vue', content, name);
			const { documentation } = item;
			actual[name] = [
				item.detail?.replace(`(property) ${name}: `, ''),
				typeof documentation === 'object' ? documentation.value : documentation,
			];
		}
		assert.deepStrictEqual(actual, expected);
	});
}

// the `<` of an expression opens no tag, in it or after it
for (
	const [place, expected] of [
		['{{ list as Array<|> }}', []],
		['{{ count <| }}', []],
		['{{ count < | }}', []],
		["{{ '<|' }}", []],
		['{{ count <list.length }} text |', []],
		['{{ count <list.length }} <|', ['div']],
		['{{ count <list.length }} <p |></p>', ['v-if']],
	] as const
) {
	test(`the tags and attributes in ${place}`, async () => {
		const [before, after] = `<script setup lang="ts">
const count = 1;
const list = [1];
</script>
<template><b>${place}</b></template>`.split('|') as [string, string];
		const document = await prepareDocument('tsconfigProject/fixture.vue', 'vue', before + after);
		const { vueserver } = await getLanguageServer();
		const list = await vueserver.sendCompletionRequest(document.uri, document.positionAt(before.length));
		const labels = list?.items.map(item => item.label) ?? [];
		assert.deepStrictEqual(labels.filter(label => ['div', 'v-if'].includes(label)), expected);
	});
}

// a character reference is one character of the code and more of the attribute; a keyword may be the start of a name;
// what follows a value is not in the code that TypeScript has
for (
	const [place, expected] of [
		['<p :title="count &amp;&amp; c|"></p>', ['count', 'counter']],
		['<p :title="lit(&quot;x&quot;, |)"></p>', [`'y'`, 'count', 'counter']],
		['{{ new| }}', ['count', 'counter', 'newest']],
		['<p @click="do|"></p>', ['count', 'counter', 'double']],
		['{{ count inst| }}', ['instanceof']],
	] as const
) {
	test(`names in ${place}`, async () => {
		const content = `<script setup lang="ts">
const count = 1;
const counter = 2;
const newest = 3;
const double = 4;
function lit(a: 'x', b: 'y') {}
</script>
<template>${place}</template>`;
		const names = [
			...await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content),
			...(await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content)).items,
		].map(item => item.label);
		assert.deepStrictEqual(expected.map(name => names.filter(other => other === name).length), expected.map(() => 1));
	});
}

// `name` is also a global variable, which a template does not read
for (const place of ['{{ | }}', '{{ String(|) }}']) {
	test(`members of a component without <script setup> in ${place}`, async () => {
		const content = `<script lang="ts">
import { defineComponent } from 'vue';
export default defineComponent({ data: () => ({ name: 1, count: 1 }) });
</script>
<template>${place}</template>`;
		const items = (await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content))
			.filter(item => ['name', 'count'].includes(item.label))
			.sort((a, b) => a.label.localeCompare(b.label));
		const { typescript } = await getLanguageServer();
		assert.deepStrictEqual(
			await Promise.all(items.map(async item => (await typescript('completionItem/resolve', item)).detail)),
			['(property) count: number', '(property) name: number'],
		);
	});
}

for (const place of ['<div @click="() => { $e| }"></div>', '<div @click="$|, () => 1"></div>', '{{ $e| }}']) {
	test(`no $event of the Vue server in ${place}`, async () => {
		const content = `<template>${place}</template>`;
		const { items } = await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content);
		assert.ok(items.every(item => item.label !== '$event'));
	});
}

test('$event argument', async () => {
	await requestCompletionItemToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`<template><div @click="console.log($eve|)"></div></template>`,
		'$event',
	);
});

test('<script setup>', async () => {
	await requestCompletionItemToVueServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<template>{{ f| }}</template>

		<script lang="ts" setup>
		const foo = 1;
		</script>
	`,
		'foo',
	);
});

test('a name that is written with escapes', async () => {
	await requestCompletionItemToVueServer(
		'tsconfigProject/fixture.vue',
		'vue',
		String.raw`
		<template>{{ co\u006co| }}</template>

		<script lang="ts" setup>
		const color = 1;
		</script>
	`,
		'color',
	);
});

test('completion while typing into a new <script setup>', async () => {
	await requestCompletionItemToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<template>{{ message }}</template>

		<script lang="ts">
		const message = 'Hello';
		</script>
		<script setup lang="ts">
		mes|
		</script>
	`,
		'message',
	);
});

test('Template expression completion is limited to the template scope', async () => {
	const labels = (await requestCompletionListToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<template>
			<div v-for="item in list">
				{{ foo + item }}
				<div @click="console.log($eve|)"></div>
			</div>
		</template>

		<script lang="ts" setup>
		const foo = 1;
		const list = [1];
		</script>
	`,
	)).map(item => item.label);
	assert.ok(['$event', 'item', 'list', 'foo', 'Math', 'undefined', '$props'].every(item => labels.includes(item)));
	assert.ok(!labels.includes('window'));
	assert.deepStrictEqual(labels.filter(label => label.startsWith('__VLS_')), []);
});

// What is left is of the file itself: TypeScript lists each name of the scope of the user's code and each global name.
// It adds the words of the generated code in JavaScript that is not checked, which are no names (`CompletionItemKind.Text`).
test('Few names of the generated code complete where the code of the user has a value or a type', async () => {
	const options = `import { defineComponent } from 'vue';
export default defineComponent({ props: { msg: String }, setup() { |; return {}; } });`;
	const setup = `const props = defineProps({ msg: String });
|`;
	const template = `<template><div>{{ msg }}</div></template>`;
	for (
		const [fileName, languageId, content, expected] of [
			['fixture.ts', 'typescript', `export {};\n|`, []],
			['fixture.ts', 'typescript', `let t: |string;`, ['__VLS_PrettifyGlobal', '__VLS_helpers']],
			['fixture.vue', 'vue', `<script lang="ts">${options}</script>${template}`, ['__VLS_handle']],
			['fixture.vue', 'vue', `<script>${options}</script>${template}`, ['__VLS_handle', '__VLS_parts']],
			['fixture.vue', 'vue', `<script setup lang="ts">${setup}</script>${template}`, ['__VLS_handle']],
			['fixture.vue', 'vue', `<script setup>${setup}</script>${template}`, ['__VLS_handle', '__VLS_parts']],
			[
				'fixture.vue',
				'vue',
				`<script lang="ts">export const a = 1;</script><script setup lang="ts">${setup}</script>${template}`,
				['__VLS_handle'],
			],
		] as const
	) {
		const items = await requestCompletionListToTsServer(`tsconfigProject/${fileName}`, languageId, content);
		assert.ok(items.some(({ label }) => label === 'Array'), content);
		assert.deepStrictEqual(
			items.filter(({ label, kind }) =>
				label.startsWith('__VLS_') && kind !== 1 satisfies typeof CompletionItemKind.Text
			)
				.map(({ label }) => label).sort(),
			expected,
			content,
		);
	}
});

// TypeScript would complete the scope of the generated code there, from the code of the expression as it is written.
test('Template expression completion at the start of a name and in the blanks before it is the template scope', async () => {
	const script = `
<script setup lang="ts">
import { ref } from 'vue';
const count = ref(0);
const list = [1];
function fn(..._: unknown[]) {}
defineProps<{ msg: string }>();
</script>
`;
	for (
		const template of [
			// at the start of a name that follows other code
			`{{ count ? |msg : 1 }}`,
			`{{ fn(|count) }}`,
			`<i :title="count + |msg"></i>`,
			`<i v-if="count && |msg"></i>`,
			`<i :class="{ a: |count }"></i>`,
			`<i v-for="item in list">{{ |item }}</i>`,
			`<i @click="() => { return |fn() }"></i>`,
			// in the blanks before a name
			`{{ | msg }}`,
			`{{ fn(msg, | count) }}`,
			`<i @click="| fn()"></i>`,
			// right after the parameters of a slot, which are read as a function
			`<Comp v-slot="{ a }">{{| msg }}</Comp>`,
			// at a name that the expression declares
			`{{ list.map(par => |par) }}`,
			`{{ list.map(par => pa|r) }}`,
			`<i @click="() => { const loc = 1; fn(|loc) }"></i>`,
			// in the default of a slot parameter, a dynamic argument, and a \`v-bind()\` of a style
			`<div><Comp v-slot="{ a = |count }" /></div>`,
			`<Comp v-slot="{ a = |count }" />`,
			`<i :[|msg]="1"></i>`,
		]
	) {
		const labels = (await requestCompletionListToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`${script}<template>${template}</template>`,
		)).map(item => item.label);
		assert.deepStrictEqual(['msg', 'Math'].filter(name => !labels.includes(name)), [], template);
		assert.deepStrictEqual(labels.filter(label => label.startsWith('__VLS_') || label === 'window'), [], template);
	}
	const labels = (await requestCompletionListToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`${script}<template>{{ msg }}</template><style>.a { width: v-bind(count + |count) }</style>`,
	)).map(item => item.label);
	assert.deepStrictEqual(labels.filter(label => label.startsWith('__VLS_') || label === 'window'), []);
});

test('Template expression completion at the start of the key of a shorthand property has each key of the object once', async () => {
	for (const place of ['{ |color }', '{|color }', '{ c|olor }']) {
		const content =
			`<script setup lang="ts">\ndefineProps<{ color: string }>();\n</script>\n<template><i :style="${place}"></i></template>`;
		const labels = [
			...await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content),
			...(await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content)).items,
		].map(item => item.label);
		assert.deepStrictEqual(
			labels.filter(label => ['$props', 'backgroundColor?', 'color', 'color?', 'window'].includes(label)).sort(),
			['$props', 'backgroundColor?', 'color', 'color?'],
			place,
		);
	}
});

test('A name that a template expression declares is no name of the template', async () => {
	// the Vue language server lists it where the template scope completes
	for (
		const [template, name] of [
			[`{{ list.map(par => |par) }}`, 'par'],
			[`{{ list.map(par => | par) }}`, 'par'],
			[`<i @click="() => { const loc = 1; |loc }"></i>`, 'loc'],
		] as const
	) {
		const labels = (await requestCompletionListToVueServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`<script setup lang="ts">\nconst list = [1];\n</script>\n<template>${template}</template>`,
		)).items.map(item => item.label);
		assert.ok(labels.includes(name), template);
	}
	// a binding and the alias of a \`v-for\` of its name stay unused
	const document = await prepareDocument(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<template>
			<div v-for="item in list">{{ list.map(item => item) }}{{ list.map(par => par) }}</div>
		</template>

		<script lang="ts" setup>
		const par = 1;
		const list = [1];
		</script>
	`,
	);
	const server = await getLanguageServer();
	const report = await server.typescript('textDocument/diagnostic', { textDocument: { uri: document.uri } });
	assert.deepStrictEqual(
		(report.items as { code?: number; range: any }[])
			.filter(diagnostic => diagnostic.code === 6133)
			.map(diagnostic => document.getText(diagnostic.range))
			.sort(),
		['item', 'par'],
	);
});

test('Template expression completion keeps unused variables reported', async () => {
	const document = await prepareDocument(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<template>
			<div v-for="(item, index) in list">{{ item }}</div>
		</template>

		<script lang="ts" setup>
		const unused = 1;
		const list = [1];
		</script>
	`,
	);
	const server = await getLanguageServer();
	const report = await server.typescript('textDocument/diagnostic', { textDocument: { uri: document.uri } });
	assert.deepStrictEqual(
		(report.items as { code?: number; range: any }[])
			.filter(diagnostic => diagnostic.code === 6133)
			.map(diagnostic => document.getText(diagnostic.range)),
		['unused', 'index'],
	);
});

// The compiler merges text and interpolations side by side into one compound expression.
test('Template expression completion in an interpolation beside text', async () => {
	const script = `
<script setup lang="ts">
const used = 1;
const unused = 2;
</script>
`;
	for (
		const template of [
			`<template><p>Hello {{ ty| }}</p></template>`,
			`<template><p>{{ used }}{{ ty| }}</p></template>`,
			`<template><p>{{ ty| }} world</p></template>`,
		]
	) {
		const labels = (await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', script + template))
			.items.map(item => item.label);
		assert.ok(labels.includes('typeof') && labels.includes('unused'), template);
	}
	const labels = (await requestCompletionListToVueServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`${script}<template><p>Hello {{ ul>li| }}</p></template>`,
	)).items.map(item => item.label);
	assert.ok(!labels.includes('ul>li'));
});

// TypeScript answers a name being typed from the member of the template scope that it reads, which lists no name that
// the expression itself declares around it.
test('Names that a template expression declares complete in it', async () => {
	const script = `
<script setup lang="ts">
const list = [{ id: 1 }];
function handle(_: number) {}
</script>
`;
	for (
		const [template, names] of [
			[`<template>{{ list.map(item => it|) }}</template>`, ['item']],
			[`<template>{{ list.map(({ id }, index) => index + |) }}</template>`, ['id', 'index']],
			[`<template><i @click="() => { const xyz = 1; xy| }"></i></template>`, ['xyz']],
			[`<template><i @click="(ev) => { handle(e|) }"></i></template>`, ['ev']],
			[`<template><i @click="(ev) => { const f = (g) => g + |; }"></i></template>`, ['ev', 'f', 'g']],
		] as const
	) {
		const labels = (await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', script + template))
			.items.map(item => item.label);
		assert.deepStrictEqual(names.filter(name => labels.includes(name)), names, template);
	}
	// outside the function that declares it
	const labels = (await requestCompletionListToVueServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`${script}<template>{{ list.map(item => item) + it| }}</template>`,
	)).items.map(item => item.label);
	assert.ok(!labels.includes('item'));
});

// TypeScript answers a name being typed from the member of the template scope that it reads, which lists no keyword.
test('Statement keywords where a name starts a statement in template expressions', async () => {
	const script = `
<script setup lang="ts">
function handle(_?: number) {}
const list = [1];
</script>
`;
	for (
		const [template, expected] of [
			[`<i @click="i|"></i>`, ['if', 'const']],
			[`<i @click="handle(); |"></i>`, ['if', 'const']],
			[`<i @click="() => { re| }"></i>`, ['if', 'const', 'return', 'using']],
			[`<i @click="async () => { const a = 1; aw| }"></i>`, ['if', 'const', 'return', 'using', 'await']],
			[`{{ list.map(x => { if (x) re| }) }}`, ['if', 'const', 'return', 'using']],
			[`{{ i| }}`, []],
			[`<i :title="i|"></i>`, []],
			[`<i @click="handle(i|)"></i>`, []],
			[`<i @click="() => re|"></i>`, []],
		] as const
	) {
		const labels = (await requestCompletionListToVueServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`${script}<template>${template}</template>`,
		)).items
			.filter(item => item.kind === 14 satisfies typeof CompletionItemKind.Keyword)
			.map(item => item.label);
		assert.deepStrictEqual(
			['if', 'const', 'return', 'using', 'await'].filter(keyword => labels.includes(keyword)),
			expected,
			template,
		);
	}
});

test('Keywords at identifier starts in template expressions', async () => {
	for (
		const content of [
			`<template>{{ ty| }}</template>`,
			`<template>{{ foo + | }}</template>`,
			`<template><div :foo="a && t|"></div></template>`,
			`<template><div @click="list.map(x => |)"></div></template>`,
			`<template><div v-if="!|"></div></template>`,
			`<template><div v-for="item in l|"></div></template>`,
			`<template><div v-for="item in list">{{ item + | }}</div></template>`,
			`<template><div v-if="a"></div><div v-else-if="|"></div></template>`,
			`<template>{{ { ...| } }}</template>`,
			`<template>{{ /* a */| }}</template>`,
			`<template>{{ /* a */ty| }}</template>`,
			`<template>{{ // a\n| }}</template>`,
			`<template>{{ \`\${a}\` + | }}</template>`,
			`<template>{{ \`\${{ a: 1 }.a + |}\` }}</template>`,
		]
	) {
		const items = (await requestCompletionListToVueServer('fixture.vue', 'vue', content)).items
			.filter(item => item.kind === 14 satisfies typeof CompletionItemKind.Keyword);
		assert.deepStrictEqual(items.map(item => item.label), [
			'async',
			'delete',
			'false',
			'function',
			'in',
			'instanceof',
			'new',
			'null',
			'this',
			'true',
			'typeof',
			'void',
		], content);
	}
});

// While a key of an object literal is being typed, TypeScript answers from the template scope member that the
// shorthand property reads, without the keys; the Vue language server adds the keys that the contextual type offers
// and that the object does not set yet, with the unused bindings and without the keywords.
for (
	const [lang, script] of [
		[
			'ts',
			`<script setup lang="ts">
const used = 1;
const unused = 2;
function cfg(o: { alpha?: number; beta: number }) { return o; }
function nest(o: { inner: { alpha?: number; beta: number } }) { return o; }
function list(o: { alpha?: number; beta: number }[]) { return o; }
function rec(o: Record<string, number>) { return o; }
</script>`,
		],
		[
			'js',
			`<script setup>
const used = 1;
const unused = 2;
/** @param {{ alpha?: number, beta: number }} o */
function cfg(o) { return o; }
/** @param {{ inner: { alpha?: number, beta: number } }} o */
function nest(o) { return o; }
/** @param {{ alpha?: number, beta: number }[]} o */
function list(o) { return o; }
/** @param {Record<string, number>} o */
function rec(o) { return o; }
</script>`,
		],
	] as const
) {
	const head = '<i>{{ used }}{{ cfg }}{{ nest }}{{ list }}{{ rec }}</i>';
	for (
		const [template, expected] of [
			['{{ cfg({ al| }) }}', ['alpha?', 'beta', 'unused']],
			['<div @click="cfg({ al| })"></div>', ['alpha?', 'beta', 'unused']],
			['<div :title="cfg({ al|, beta: 1 })"></div>', ['alpha?', 'unused']],
			['{{ cfg({ beta: 1, al| }) }}', ['alpha?', 'unused']],
			['{{ nest({ inner: { al| } }) }}', ['alpha?', 'beta', 'unused']],
			['{{ list([{ al| }]) }}', ['alpha?', 'beta', 'unused']],
			['{{ rec({ al| }) }}', ['unused']],
		] as const
	) {
		test(`Object keys while typing a key in ${lang}: ${template}`, async () => {
			const content = `${script}\n<template>${head}${template}</template>\n`;
			const vueItems = (await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content)).items
				// the exports of the project's modules, which an import brings in
				.filter(item => !item.labelDetails?.description);
			assert.deepStrictEqual(vueItems.map(item => item.label), expected);
			const keys = vueItems.filter(item => item.kind === 5 satisfies typeof CompletionItemKind.Field);
			assert.deepStrictEqual(keys.map(item => item.textEdit?.newText), keys.map(item => item.label.replace('?', '')));
			const tsItems = await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content);
			assert.ok(tsItems.some(item => item.label === 'used'));
			// in a JavaScript component TypeScript also lists every word of the code it checks, `beta` among them, as text
			assert.deepStrictEqual(
				tsItems.filter(item =>
					item.kind !== 1 satisfies typeof CompletionItemKind.Text && /^(alpha|beta)\??$/.test(item.label)
				),
				[],
			);
		});
	}
}

test('Object keys of an attribute value while typing a key', async () => {
	for (
		const [content, key] of [
			[`<template><div :style="{ col| }"></div></template>`, 'color?'],
			[`<template><a v-bind="{ ti| }"></a></template>`, 'title?'],
		] as const
	) {
		const labels = (await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content)).items
			.map(item => item.label);
		assert.ok(labels.includes(key), content);
		assert.ok(!labels.includes('typeof'), content);
	}
});

test('Template expression completion in a pug template', async () => {
	const script = `
<script setup lang="ts">
const unused = 1;
const list = [{ id: 1 }];
function cfg(o: { alpha: number }) { return o; }
function lit(o: 'x') { return o; }
</script>
`;
	const complete = async (template: string) =>
		(await requestCompletionListToVueServer(
			'tsconfigPug/fixture.vue',
			'vue',
			`${script}<template lang="pug">\n${template}\n</template>`,
		)).items.map(item => item.label);
	for (
		const [template, expected] of [
			['p Hello {{ ty| }}', ['typeof', 'unused']],
			['p a #[b {{ ty| }}] c', ['typeof', 'unused']],
			['.foo\n  section\n    p {{ ty| }}', ['typeof', 'unused']],
			['p.\n  a {{\n    ty|\n  }}', ['typeof', 'unused']],
			['p(\n  id="a"\n  :title="ty|"\n)', ['typeof', 'unused']],
			[`p(:title='ty|')`, ['typeof', 'unused']],
			['p(:title=ty|)', ['typeof', 'unused']],
			['p(@click="th|")', ['this', 'throw', 'unused']],
			['p(@click="(evt) => ev|")', ['typeof', 'evt', 'unused']],
			['ul\n  li(v-for="(item, idx) in list")\n    b {{ i| }}', ['typeof', 'item', 'idx', 'unused']],
			['Child(v-slot="{ row }") {{ r| }}', ['typeof', 'row', 'unused']],
			['p {{ cfg({ al| }) }}', ['alpha', 'unused']],
			['p {{ lit(|) }}', [`'x'`, 'typeof', 'unused']],
			['p(:title=lit(|))', [`'x'`, 'typeof', 'unused']],
			['p(:style="{ col| }")', ['color?', 'unused']],
			// the body of a mixin is in the scope of its first call
			['mixin row\n  b {{ i| }}\nul\n  li(v-for="item in list")\n    +row\n+row', ['typeof', 'item', 'unused']],
		] as const
	) {
		const labels = await complete(template);
		assert.deepStrictEqual(expected.filter(label => !labels.includes(label)), [], template);
	}
	// the code of pug, which pug runs while it compiles the template, and what is no expression
	for (
		const template of [
			'p= ty|',
			'- ty|',
			'if ty|\n  p a',
			'p #{ty|}',
			'p ty|',
			'p(title="ty|")',
			`p {{ 'ty|' }}`,
			'p {{ list.ty| }}',
		]
	) {
		const labels = await complete(template);
		assert.deepStrictEqual(labels.filter(label => label === 'typeof' || label === 'unused'), [], template);
	}
	assert.strictEqual(
		await applyCompletionItem(
			'tsconfigPug/fixture.vue',
			`${script}<template lang="pug">\np(\n  :title="testF|"\n)\n</template>`,
			'testFn',
		),
		`${
			script.replace('"ts">\n', `"ts">\nimport { testFn } from './functions';\n\n`)
		}<template lang="pug">\np(\n  :title="testFn"\n)\n</template>`,
	);
});

test('Template expression completion where a statement is missing in a block', async () => {
	const script = `
<script setup lang="ts">
const lit = () => true;
</script>
`;
	const getTsLabels = async (content: string) =>
		(await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content)).map(item => item.label);
	for (
		const [template, locals, keyword] of [
			['<p @click="() => { | }"></p>', [], 'return'],
			['<p @click="(ev) => { const xyz = 1; | }"></p>', ['ev', 'xyz'], 'return'],
			['<p @click="async () => {\n\tlit();\n\t|\n}"></p>', [], 'await'],
			['<p @click="if (lit()) { | }"></p>', [], 'throw'],
			// after a statement that ends with a block, and in a case clause
			['<p @click="() => { if (lit()) {} | }"></p>', [], 'return'],
			['<p @click="if (lit()) {} |"></p>', [], 'throw'],
			['<p @click="() => { switch (1) { case 1: | } }"></p>', [], 'return'],
			// the block scopes of the handler and of the element around it have no other member
			['<p v-for="i in 2" @click="() => { | }"></p>', [], 'return'],
			['<Foo v-slot="{ row }"><p @click="() => { | }"></p></Foo>', ['row'], 'return'],
		] as const
	) {
		const content = `${script}<template>${template}</template>`;
		const tsLabels = await getTsLabels(content);
		const { items } = await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content);
		assert.ok(tsLabels.includes('$attrs') && !tsLabels.includes('window'), template);
		assert.deepStrictEqual(tsLabels.filter(label => label.startsWith('__VLS_')), [], template);
		const labels = [...tsLabels, ...items.map(item => item.label)];
		for (const label of [...locals, keyword, 'lit']) {
			assert.strictEqual(labels.filter(other => other === label).length, 1, `${template}: ${label}`);
		}
	}
	for (
		const template of [
			'<p @click="() => { /* | */ }"></p>',
			'<p @click="() => { // |\n }"></p>',
			'<p @click="lit(); /* | */"></p>',
		]
	) {
		assert.deepStrictEqual(await getTsLabels(`${script}<template>${template}</template>`), [], template);
	}
});

test('Template expression completion where a statement leaves out its value', async () => {
	const script = `
<script setup lang="ts">
const lit = () => true;
</script>
`;
	for (
		const [template, locals] of [
			['<p @click="() => { return | }"></p>', []],
			['<p @click="() => { return |; }"></p>', []],
			['<p :title="[1].map(function (x) { return | })"></p>', ['x']],
			['<p :title="(function* () { yield | })()"></p>', []],
			['<p @click="() => { for (;|;) {} }"></p>', []],
		] as const
	) {
		const content = `${script}<template>${template}</template>`;
		const tsLabels = (await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content))
			.map(item => item.label);
		const { items } = await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content);
		assert.ok(tsLabels.includes('$attrs') && !tsLabels.includes('window'), template);
		assert.deepStrictEqual(tsLabels.filter(label => label.startsWith('__VLS_')), [], template);
		const labels = [...tsLabels, ...items.map(item => item.label)];
		for (const label of [...locals, 'lit', 'true']) {
			assert.strictEqual(labels.filter(other => other === label).length, 1, `${template}: ${label}`);
		}
		// a value goes there, not a statement
		assert.ok(!labels.includes('return'), template);
	}
});

test('Values of the type complete where a property value is missing in a template expression', async () => {
	// after the template, whose `|` is the cursor
	const script = `
<script setup lang="ts">
enum Color { Red }
type U = 'x' | 'y';
const opts = (a: { p?: U; q?: Color; r?: 'it\\'s' | 'say "a"'; s?: string; t?: 1 | 10n }) => a;
</script>
`;
	for (
		const [template, expected] of [
			['{{ opts({ p: | }) }}', [`'x'`, `'y'`]],
			['<p @click="opts({ p:| })"></p>', [`'x'`, `'y'`]],
			[`<p :title='opts({ p: | })'></p>`, ['"x"', '"y"']],
			['{{ opts({ r: | }) }}', [`'it\\'s'`, `'say "a"'`]],
			['<p :title="opts({ r: | })"></p>', [`'it\\'s'`, `'say \\x22a\\x22'`]],
			['{{ opts({ s: | }) }}', []],
			['{{ opts({ t: | }) }}', ['1', '10n']],
			[`{{ opts({ p: x| }) }}`, []],
			['{{ opts + | }}', []],
		] as const
	) {
		const items = (await requestCompletionListToVueServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`<template>${template}</template>${script}`,
		)).items;
		assert.deepStrictEqual(
			items.filter(item => item.kind === 12 satisfies typeof CompletionItemKind.Value).map(item => item.label).sort(),
			[...expected].sort(),
			template,
		);
		assert.ok(items.some(item => item.label === 'true'), template);
	}
	const items = (await requestCompletionListToVueServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`<template>{{ opts({ q: | }) }}</template>${script}`,
	)).items;
	assert.deepStrictEqual(items.filter(item => item.preselect).map(item => item.label), ['Color']);
});

// TypeScript answers from the member of the template scope at an empty place, as where a name is being typed; the values
// that the type offers there come from the Vue language server.
for (
	const [lang, script, cases] of [
		[
			'ts',
			`
<script setup lang="ts">
enum Color { Red }
type U = 'x' | 'y';
const lit = (a?: U, b?: 1 | 2) => a;
const enm = (a: Color) => a;
const str = (a: string) => a;
const over = (() => {}) as { (a: 'o1'): void; (a: 'o2', b: 'p2'): void };
const gen = <T extends { k1: 1; k2: 2 }, K extends keyof T>(o: T, k: K) => o[k];
const rest = (...a: U[]) => a;
const three = (a: 'a', b: 'b', c: 'c') => a;
const arr = (a: U[] | 'all') => a;
const tup = (a: ['t1', ...('t2' | 't3')[]]) => a;
const iter = (a: Iterable<U> | U[]) => a;
class Cls { constructor(a: U) {} }
const two = ['a', 'b'] as ['a', 'b'];
const unused = 1;
const emit = defineEmits<{ (e: 'save', id: 'i1' | 'i2'): void; (e: 'close'): void }>();
</script>
`,
			[
				['{{ lit(|) }}', [`'x'`, `'y'`]],
				['{{ lit( \n\t| /* a */ ) }}', [`'x'`, `'y'`]],
				[`{{ lit('x', |) }}`, ['1', '2']],
				['{{ lit(|, 1) }}', [`'x'`, `'y'`]],
				[`<p :title='lit(|)'></p>`, ['"x"', '"y"']],
				['{{ enm(|) }}', []],
				['{{ str(|) }}', []],
				['{{ over(|) }}', [`'o1'`, `'o2'`]],
				[`{{ over('o2', |) }}`, [`'p2'`]],
				['{{ gen({ k1: 1, k2: 2 }, |) }}', [`'k1'`, `'k2'`]],
				[`{{ rest('x', |, 'y') }}`, [`'x'`, `'y'`]],
				['{{ three(...two, |) }}', [`'c'`]],
				['{{ new Cls(|) }}', [`'x'`, `'y'`]],
				['{{ arr(|) }}', [`'all'`]],
				['{{ arr([|]) }}', [`'x'`, `'y'`]],
				[`{{ arr([|, 'x']) }}`, [`'x'`, `'y'`]],
				['{{ tup([|]) }}', [`'t1'`]],
				[`{{ tup(['t1', 't2', |]) }}`, [`'t2'`, `'t3'`]],
				['{{ iter([|]) }}', [`'x'`, `'y'`]],
				['<p @click="$emit(|)"></p>', [`'close'`, `'save'`]],
				[`<p @click="() => emit('save', |)"></p>`, [`'i1'`, `'i2'`]],
				['<Comp @change="emit(|)" />', [`'close'`, `'save'`]],
				// the block scope of the `v-for` has no other member
				['<p v-for="i in 2" :class="[|]"></p>', []],
			],
		],
		[
			'js',
			`
<script setup>
/** @param {('x' | 'y')[]} a */
const arr = a => a;
const unused = 1;
const emit = defineEmits(['save', 'close']);
</script>
`,
			[
				['{{ arr([|]) }}', [`'x'`, `'y'`]],
				['<p @click="$emit(|)"></p>', [`'close'`, `'save'`]],
			],
		],
	] as const
) {
	for (const [template, values] of cases) {
		test(`Empty place of a list in a template expression in ${lang}: ${template}`, async () => {
			// the script is after the template, whose `|` is the cursor
			const content = `<template>${template}</template>${script}`;
			const tsLabels = (await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content))
				// in a JavaScript file, TypeScript also lists each word of the file as text
				.filter(item => item.kind !== 1 satisfies typeof CompletionItemKind.Text)
				.map(item => item.label);
			const { items } = await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content);
			assert.deepStrictEqual(
				items.filter(item => item.kind === 12 satisfies typeof CompletionItemKind.Value).map(item => item.label).sort(),
				values,
			);
			const labels = [...tsLabels, ...items.map(item => item.label)];
			assert.deepStrictEqual(
				labels.filter((label, i) => label.startsWith('__VLS_') || labels.indexOf(label) !== i),
				[],
			);
			assert.deepStrictEqual(
				['$attrs', 'unused', 'true', 'window'].filter(label => labels.includes(label)),
				['$attrs', 'unused', 'true'],
			);
		});
	}
}

test('No keywords outside identifier starts in template expressions', async () => {
	for (
		const content of [
			`<template>{{ foo.| }}</template>`,
			`<template>{{ foo?.t| }}</template>`,
			`<template>{{ 'ty|' }}</template>`,
			`<template>{{ \`ty|\` }}</template>`,
			`<template>{{ 1.| }}</template>`,
			`<template>{{ 1| }}</template>`,
			`<template>{{ foo. | }}</template>`,
			`<template>{{ foo./* a */t| }}</template>`,
			`<template>{{ /* t| */ foo }}</template>`,
			`<template>{{ // t|\nfoo }}</template>`,
			`<template>{{ \`\${{ a: 1 }.a} t|\` }}</template>`,
			`<template><div>ty|</div></template>`,
			`<template><div t|></div></template>`,
			`<template><div title="t|"></div></template>`,
			`<template><Comp #default="|"></Comp></template>`,
		]
	) {
		const items = (await requestCompletionListToVueServer('fixture.vue', 'vue', content)).items
			.filter(item => item.label === 'typeof');
		assert.deepStrictEqual(items, [], content);
	}
});

test('Slot name', async () => {
	const completion = await requestCompletionItemToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<template>
			<Foo>
				<template #|></template>
			</Foo>
		</template>

		<script lang="ts" setup>
		let Foo: new () => {
			$slots: {
				default: any;
			};
		};
		</script>
	`,
		'default',
	);
	const range = completion.textEdit && 'range' in completion.textEdit ? completion.textEdit.range : undefined;
	assert.notStrictEqual(range, undefined);
	assert.deepStrictEqual(range!.start, range!.end);
});

test('Slot name (v-slot:)', async () => {
	const completion = await requestCompletionItemToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<template>
			<Foo>
				<template v-slot:|></template>
			</Foo>
		</template>

		<script lang="ts" setup>
		let Foo: new () => {
			$slots: {
				default: any;
			};
		};
		</script>
		`,
		'default',
	);
	const range = completion.textEdit && 'range' in completion.textEdit ? completion.textEdit.range : undefined;
	assert.notStrictEqual(range, undefined);
	assert.deepStrictEqual(range!.start, range!.end);
});

test('Slot name with a character that no identifier has', async () => {
	for (const name of ['#my|', '#my-|', '#my-sl|', '#my-sl|ot="{ a }"', 'v-slot:my-sl|', '#it|']) {
		const content = `<template><Foo><template ${name}></template></Foo></template>
			<script lang="ts" setup>
			declare const Foo: new () => { $slots: { foo(): any; 'my-slot'(props: { a: 1 }): any; "it's"(): any } };
			</script>`;
		const items = await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content) ?? [];
		assert.deepStrictEqual(items.map(({ label }) => label).sort(), ['foo', `it's`, 'my-slot'], name);
		const { textEdit, insertText } = items.find(({ label }) => label === 'my-slot')!;
		assert.strictEqual(textEdit?.newText ?? insertText ?? 'my-slot', 'my-slot', name);
	}
});

test('Slot name (bare v-slot)', async () => {
	const content = `
	<template>
		<Foo v-slot|></Foo>
	</template>

	<script lang="ts" setup>
	let Foo: new () => {
		$slots: {
			default: any;
		};
	};
	</script>
	`;
	const completions = await requestCompletionListToTsServer('tsconfigProject/fixture.vue', 'vue', content);
	assert.strictEqual(completions?.find(item => item.label === 'default'), undefined);
});

test('Slot element name', async () => {
	for (const define of ['defineSlots', 'const slots = defineSlots']) {
		const items = (await requestCompletionListToVueServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<slot name="|" />
			</template>

			<script setup lang="ts">
			${define}<{ header(): any; footer(): any }>();
			</script>
			`,
		)).items;
		assert.ok(['header', 'footer'].every(item => items.map(item => item.label).includes(item)));
	}
});

test('#2454', async () => {
	await requestCompletionItemToVueServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<script setup lang="ts">
		let vLoading: any;
		</script>

		<template>
		<div v-load|="vLoading"></div>
		</template>
	`,
		'v-loading',
	);
});

test('Directives of the directives option', async () => {
	const content = `
		<script lang="ts">
		const myDir = {};
		export default {
			directives: { myDir, Focus: {}, 'kebab-dir': {} },
		};
		</script>

		<template>
		<div v-|></div>
		</template>
	`;
	for (const label of ['v-my-dir', 'v-focus', 'v-kebab-dir']) {
		await requestCompletionItemToVueServer('tsconfigProject/fixture.vue', 'vue', content, label);
	}
});

test.skip('#2511', async () => {
	await prepareDocument('tsconfigProject/component-for-auto-import.vue', 'vue', `<script setup lang="ts"></script>`);
	assert.deepStrictEqual(
		await requestCompletionItemToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script setup lang="ts">
			import componentFor|
			</script>
		`,
			'ComponentForAutoImport',
		),
		{
			newText: "import ComponentForAutoImport$1 from './component-for-auto-import.vue';",
			range: {
				end: {
					character: 23,
					line: 2,
				},
				start: {
					character: 4,
					line: 2,
				},
			},
		},
	);
});

test('#3658', async () => {
	await requestCompletionItemToVueServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<template>
			<Comp>
				<template #foo="foo">
					{{ fo| }}
				</template>
			</Comp>
		</template>
	`,
		'foo',
	);
});

test('#4639', async () => {
	await requestCompletionItemToVueServer(
		'fixture.vue',
		'vue',
		`
		<template>
			<div @click.| />
		</template>
	`,
		'capture',
	);
});

test('#6132', async () => {
	const item = await requestCompletionItemToVueServer(
		'fixture.vue',
		'vue',
		`
		<template>
			<div @click.|.stop />
		</template>
	`,
		'capture',
	);
	assert.deepStrictEqual(item.textEdit, {
		newText: 'capture',
		range: {
			end: {
				character: 15,
				line: 2,
			},
			start: {
				character: 15,
				line: 2,
			},
		},
	});
});

test('Alias path', async () => {
	await requestCompletionItemToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<script setup lang="ts">
		import Component from '@/|';
		</script>
	`,
		'empty.vue',
	);
});

test('Relative path', async () => {
	await requestCompletionItemToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<script setup lang="ts">
		import Component from './|';
		</script>
	`,
		'empty.vue',
	);
});

test.skip('Component auto import', async () => {
	assert.deepStrictEqual(
		await requestCompletionItemToTsServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<Emp| />
			</template>
		`,
			'Empty',
		),
		{
			additionalTextEdits: [
				{
					newText: dedent`

						import ComponentForAutoImport from './ComponentForAutoImport.vue';

					`,
					range: {
						end: {
							character: 28,
							line: 1,
						},
						start: {
							character: 28,
							line: 1,
						},
					},
				},
			],
			commitCharacters: [
				'.',
				',',
				';',
				'(',
			],
			detail: dedent`
				Add import from "./ComponentForAutoImport.vue"
				(property) default: DefineComponent<{}, {}, {}, {}, {}, ComponentOptionsMixin, ComponentOptionsMixin, {}, string, PublicProps, ToResolvedProps<{}, {}>, ... 8 more ..., any>
			`,
			documentation: {
				kind: 'markdown',
				value: '',
			},
			insertTextFormat: 1,
			kind: 5,
			label: 'ComponentForAutoImport',
			labelDetails: {
				description: './ComponentForAutoImport.vue',
			},
			sortText: '￿16',
			textEdit: {
				newText: 'ComponentForAutoImport',
				range: {
					end: {
						character: 19,
						line: 5,
					},
					start: {
						character: 6,
						line: 5,
					},
				},
			},
		},
	);
});

test('core#8811', async () => {
	await requestCompletionItemToVueServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<script setup lang="ts">
		declare const Foo: new () => {
			$props: {
				FooBar: string;
			};
		};
		</script>

		<template>
			<Foo :-| ></Foo>
		</template>
	`,
		':-foo-bar',
	);
});

test('#4796', async () => {
	assert.deepStrictEqual(
		await requestCompletionItemToVueServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<HelloWorld :msg| />
			</template>

			<script lang="ts" setup>
			import { defineComponent } from 'vue';

			const HelloWorld = defineComponent({
				props: {
					/**
					 * The message to display
					 */
					msg: String
				}
			})
			</script>
		`,
			':msg',
		),
		{
			documentation: {
				kind: 'plaintext',
				value: 'The message to display',
			},
			insertTextFormat: 1,
			kind: 5,
			label: ':msg',
			textEdit: {
				newText: ':msg="$1"',
				range: {
					end: {
						character: 20,
						line: 2,
					},
					start: {
						character: 16,
						line: 2,
					},
				},
			},
		},
	);
});

test('Auto insert defines', async () => {
	assert.deepStrictEqual(
		await requestCompletionItemToVueServer(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script lang="ts" setup>
			defineProps<{
				foo: string;
			}>();
			props|
			</script>
		`,
			'props',
		),
		{
			additionalTextEdits: [
				{
					newText: 'const props = ',
					range: {
						end: {
							character: 3,
							line: 2,
						},
						start: {
							character: 3,
							line: 2,
						},
					},
				},
			],
			commitCharacters: [
				'.',
				',',
				';',
			],
			kind: 6,
			label: 'props',
		},
	);
});

test('Auto insert defines only in script setup', async () => {
	const content = `
<script lang="ts" setup>
defineProps<{ foo: string }>();
</script>

<script lang="ts">
props
</script>

<template>
	<div>{{ props }}</div>
</template>
`;
	for (const textBefore of ['\nprops', '{{ props']) {
		const offset = content.indexOf(textBefore) + textBefore.length;
		const completions = await requestCompletionListToVueServer(
			'tsconfigProject/fixture.vue',
			'vue',
			content.slice(0, offset) + '|' + content.slice(offset),
		);
		assert.deepStrictEqual(completions.items.filter(item => item.label === 'props' && item.additionalTextEdits), []);
	}
});

// `testFn` is saved in `tsconfigProject/functions.ts`: TypeScript 7 can leave an export only an open document has
// out of its auto-import data, so whether it imported one would depend on the timing of the previous test's close.
test('#5847', async () => {
	const content = `
<script setup lang="ts"></script>

<template>{{ testFn| }}</template>
`;
	assert.partialDeepStrictEqual(
		await requestCompletionItemToVueServer('tsconfigProject/fixture.vue', 'vue', content, 'testFn'),
		{ kind: 3, labelDetails: { description: './functions' } },
	);
	assert.strictEqual(
		await applyCompletionItem('tsconfigProject/fixture.vue', content, 'testFn'),
		dedent`

			<script setup lang="ts">
			import { testFn } from './functions';
			</script>

			<template>{{ testFn }}</template>

		`,
	);
});

test('Not-imported exports skip setup bindings of the same name', async () => {
	const content = `
<script setup lang="ts">
const testFn = 1;
</script>

<template>{{ testF| }}</template>
`;
	const items = (await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content)).items;
	assert.deepStrictEqual(items.filter(item => item.label === 'testFn').map(item => item.kind), [6]);
	assert.strictEqual(
		(await requestCompletionItemToVueServer('tsconfigProject/fixture.vue', 'vue', content, 'testFn'))
			.additionalTextEdits,
		undefined,
	);
});

test('Setup bindings and template locals the template scope does not list complete in template expressions', async () => {
	const getItems = async (content: string) =>
		(await requestCompletionListToVueServer('tsconfigProject/fixture.vue', 'vue', content)).items;
	const script = `
<script setup lang="ts">
import { defineProps, ref } from 'vue';
const foo = ref(1);
let bar = 2;
function baz() {}
const used = 1;
const list = [1];
</script>
`;
	const content = `${script}<template>{{ used + | }}</template>`;
	assert.deepStrictEqual(
		(await getItems(content))
			.filter(item => item.kind === 6 satisfies typeof CompletionItemKind.Variable)
			.map(item => item.label),
		['ref', 'foo', 'bar', 'baz', 'list'],
	);
	assert.strictEqual(
		(await requestCompletionItemToVueServer('tsconfigProject/fixture.vue', 'vue', content, 'foo')).additionalTextEdits,
		undefined,
	);

	const localLabels = (await getItems(`${script}
<template>
	<div v-for="({ id }, index) in list">
		<Comp v-slot="{ row }">{{ index + | }}</Comp>
	</div>
</template>
`)).map(item => item.label);
	assert.ok(['id', 'row', 'foo'].every(item => localLabels.includes(item)));
	assert.ok(!localLabels.includes('index'));
	assert.ok(!localLabels.includes('list'));
	assert.ok(
		!(await getItems(`${script}<template><div v-for="item in |"></div></template>`)).map(item => item.label).includes(
			'item',
		),
	);

	for (
		const content of [
			`${script}<template>{{ foo.| }}</template>`,
			`${script}<template>{{ 'b|' }}</template>`,
			`${script}<template><div v-for="item in list">{{ item }}</div>{{ bar }}{{ i| }}</template>`,
		]
	) {
		const labels = (await getItems(content)).map(item => item.label);
		assert.deepStrictEqual(labels.filter(label => label === 'bar' || label === 'item'), [], content);
	}
});

test('Setup bindings complete in template expressions whatever their names', async () => {
	const labels = (await requestCompletionListToVueServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
<script setup lang="ts">
const __VLS_foo = 1;
const used = 1;
</script>
<template>{{ used + | }}</template>
`,
	)).items
		.filter(item => item.kind === 6 satisfies typeof CompletionItemKind.Variable)
		.map(item => item.label);
	assert.deepStrictEqual(labels, ['__VLS_foo']);
});

test('Setup bindings complete as components by type', async () => {
	const labels = (await requestCompletionListToVueServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<script setup lang="ts">
		import { defineComponent, ref } from 'vue';
		const DefinedComp = defineComponent({});
		const SetupComp = { setup() {} };
		const RenderComp = { render() {} };
		const TemplateComp = { template: '<div />' };
		function PlainFunction() {}
		const RefValue = ref(0);
		const PrimitiveValue = 1;
		</script>

		<template><| /></template>
	`,
	)).items.map(item => item.label);
	assert.ok(['DefinedComp', 'SetupComp', 'RenderComp', 'TemplateComp'].every(item => labels.includes(item)));
	assert.ok(!labels.includes('PlainFunction'));
	assert.ok(!labels.includes('RefValue'));
	assert.ok(!labels.includes('PrimitiveValue'));
});

test('#6110', async () => {
	await requestCompletionItemToVueServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<script setup lang="ts">
		import { Comp } from './comp';
		</script>

		<template>
			<C|
		</template>
	`,
		'Comp',
	);
});

test('#6259', async () => {
	const item = await requestCompletionItemToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<script setup lang="ts">
		const obj = { 'foo-bar': 1 };
		</script>

		<template>{{ obj.| }}</template>
	`,
		'foo-bar',
	);
	assert.deepStrictEqual(item.textEdit, {
		newText: "['foo-bar']",
		range: { start: { line: 5, character: 18 }, end: { line: 5, character: 19 } },
	});
});

test('#6259 (partially typed member)', async () => {
	const item = await requestCompletionItemToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<script setup lang="ts">
		const obj = { 'foo-bar': 1 };
		</script>

		<template>{{ obj.fo| }}</template>
	`,
		'foo-bar',
	);
	assert.deepStrictEqual(item.textEdit, {
		newText: "['foo-bar']",
		range: { start: { line: 5, character: 18 }, end: { line: 5, character: 21 } },
	});
});

test('#6259 (ref binding)', async () => {
	const item = await requestCompletionItemToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<script setup lang="ts">
		import { ref } from 'vue';
		const error = ref<Error>();
		</script>

		<template>{{ error.| ?? 'Unknown Error' }}</template>
	`,
		'message',
	);
	assert.deepStrictEqual(item.textEdit, {
		newText: '?.message',
		range: { start: { line: 6, character: 20 }, end: { line: 6, character: 21 } },
	});
});

// The `.` is the last character of the expression: no chunk after it starts at the cursor.
test('#6370', async () => {
	const completions = await requestCompletionListToTsServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<script setup lang="ts">
		const user = { name: 'user1', age: 24 };
		</script>

		<template><div v-if="user.|"></div></template>
	`,
	);
	// the items are in the order of the host, which is not the one an editor lists them in
	assert.deepStrictEqual(completions.map(item => item.label).sort(), ['age', 'name']);
});

// #6225: resolve can arrive after the completions of another file
test('Auto import items resolve against their own document', async () => {
	const older = await requestCompletionListToVueServer(
		'tsconfigProject/fixture.vue',
		'vue',
		`<script setup lang="ts">\nconst oldValue = 1;\n</script>\n\n<template>\n\t<C| />\n</template>\n`,
	);
	// the newer file has another layout
	await requestCompletionListToVueServer(
		'tsconfigProject/fixture2.vue',
		'vue',
		`<template>\n\t<C| />\n</template>\n\n<script setup lang="ts">\n\nconst newValue = 2;\n</script>\n`,
	);
	const server = await getLanguageServer();
	const item = older.items.find(item => item.label === 'Comp');
	assert.notStrictEqual(item, undefined);
	const resolved = await server.vueserver.sendCompletionResolveRequest(item!);
	assert.deepStrictEqual(resolved.additionalTextEdits, [{
		range: { start: { line: 0, character: 24 }, end: { line: 0, character: 24 } },
		newText: `\nimport { Comp } from './comp';\n`,
	}]);
});

const openedDocuments: TextDocument[] = [];

afterEach(async () => {
	const server = await getLanguageServer();
	for (const document of openedDocuments) {
		await server.close(document.uri);
	}
	openedDocuments.length = 0;
});

test('the first completion in a file is that of the text it was asked for, when an edit comes behind it', async () => {
	const text = '<template>\n\t<div v-sh></div>\n</template>\n';
	const { uri } = await prepareDocument('fixture.vue', 'vue', text);
	const { editDuring, vueserver } = await getLanguageServer();
	const completions = await editDuring(
		uri,
		`<script setup lang="ts"></script>\n${text}`,
		() => vueserver.sendCompletionRequest(uri, { line: 1, character: 10 }),
	);
	const item = completions?.items.find(({ label }) => label === 'v-show');
	assert.deepStrictEqual(item?.textEdit && 'range' in item.textEdit && item.textEdit.range, {
		start: { line: 1, character: 6 },
		end: { line: 1, character: 10 },
	});
});

async function requestCompletionItemToVueServer(
	fileName: string,
	languageId: string,
	content: string,
	itemLabel: string,
) {
	const completions = await requestCompletionListToVueServer(fileName, languageId, content, itemLabel);
	let completion = completions.items.find(item => item.label === itemLabel);
	assert.notStrictEqual(completion, undefined);
	if (completion!.data) {
		const server = await getLanguageServer();
		completion = await server.vueserver.sendCompletionResolveRequest(completion!);
		assert.notStrictEqual(completion, undefined);
	}
	return completion!;
}

/** The Vue file's text after applying the resolved completion item `itemLabel`. */
async function applyCompletionItem(fileName: string, content: string, itemLabel: string) {
	if (/<\|/.test(content)) {
		const { items, isIncomplete } = await requestCompletionListToVueServer(fileName, 'vue', content);
		if (isIncomplete && !items.some(item => item.label === itemLabel)) {
			// an editor asks again at the next key
			content = content.replace('|', `${itemLabel[0]}|`);
		}
	}
	const item = await requestCompletionItemToVueServer(fileName, 'vue', content, itemLabel);
	const document = await prepareDocument(fileName, 'vue', content.replace('|', ''));
	const edits = [item.textEdit!, ...item.additionalTextEdits ?? []]
		.map(edit => 'range' in edit ? edit : { range: edit.replace, newText: edit.newText })
		.sort((a, b) => document.offsetAt(b.range.start) - document.offsetAt(a.range.start));
	// The TypeScript language server may generate CRLF on Windows
	return applyEdits(document, edits).replace(/\r\n/g, '\n');
}

/** The text of `document` after `edits`, which are in the order from its end to its start. */
function applyEdits(document: TextDocument, edits: readonly TextEdit[]) {
	let text = document.getText();
	for (const edit of edits) {
		text = text.slice(0, document.offsetAt(edit.range.start)) + edit.newText
			+ text.slice(document.offsetAt(edit.range.end));
	}
	return text;
}

/** The list with `itemLabel`, or else all that there is for the tag that has begun. */
async function requestCompletionListToVueServer(
	fileName: string,
	languageId: string,
	content: string,
	itemLabel?: string,
) {
	const offset = content.indexOf('|');
	assert.ok(offset >= 0);
	content = content.slice(0, offset) + content.slice(offset + 1);

	const server = await getLanguageServer();
	let document = await prepareDocument(fileName, languageId, content);

	const position = document.positionAt(offset);
	let completions = await server.vueserver.sendCompletionRequest(document.uri, position);
	// the Vue files of the project come first, and what else can be imported for a tag when TypeScript has listed it
	const isMissing = () => !completions?.items.some(item => item.label === itemLabel);
	for (
		let i = 0;
		i < 100 && completions?.isIncomplete && isMissing() && /<[\w-]+$/.test(content.slice(0, offset));
		i++
	) {
		await new Promise(resolve => setTimeout(resolve, 100));
		completions = await server.vueserver.sendCompletionRequest(document.uri, position);
	}
	assert.notStrictEqual(completions, undefined);

	return completions!;
}

async function requestCompletionItemToTsServer(
	fileName: string,
	languageId: string,
	content: string,
	itemLabel: string,
) {
	const completions = await requestCompletionListToTsServer(fileName, languageId, content);
	const completion = completions.find(item => item.label === itemLabel);
	assert.notStrictEqual(completion, undefined);
	delete completion!.data;
	return completion!;
}

async function requestCompletionListToTsServer(fileName: string, languageId: string, content: string) {
	const offset = content.indexOf('|');
	assert.ok(offset >= 0);
	content = content.slice(0, offset) + content.slice(offset + 1);

	const server = await getLanguageServer();
	const document = await prepareDocument(fileName, languageId, content);
	const completions = await server.typescript('textDocument/completion', {
		textDocument: { uri: document.uri },
		position: document.positionAt(offset),
	});
	return (Array.isArray(completions) ? completions : completions?.items ?? []) as CompletionItem[];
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
