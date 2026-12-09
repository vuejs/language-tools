import * as CompilerDOM from '@vue/compiler-dom';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { petiteVueParser } from '../lib/formats/petiteVue.js';
import { sfcParser } from '../lib/formats/sfc.js';
import { vitePressParser } from '../lib/formats/vitepress.js';
import type { VueFormatBlock } from '../lib/types.js';

function tags(content: string, block: VueFormatBlock | undefined) {
	assert.strictEqual(content.slice(block!.offset, block!.offset + block!.content.length), block!.content);
	return [
		content.slice(block!.element!.start, block!.offset),
		block!.content,
		content.slice(block!.offset + block!.content.length, block!.element!.end),
	];
}

test('reads the blocks of an SFC at the offsets of the file', () => {
	const content = `<!-- @vue-ignore -->\n<script lang="ts" src="./a.ts"></script>\n`
		+ `<script setup lang="ts" generic="T">const a = 1;</script>\n`
		+ `<template><div/></template>\n<style module="m" scoped>.a {}</style>\n<i18n>{}</i18n>\n`;
	const sfc = sfcParser.parse('/a.vue', content)!;

	assert.deepStrictEqual(sfc.comments, [' @vue-ignore ']);
	assert.deepStrictEqual(tags(content, sfc.template), ['<template>', '<div/>', '</template>']);
	assert.deepStrictEqual(tags(content, sfc.script), ['<script lang="ts" src="./a.ts">', '', '</script>']);
	assert.deepStrictEqual(tags(content, sfc.scriptSetup), [
		'<script setup lang="ts" generic="T">',
		'const a = 1;',
		'</script>',
	]);
	assert.deepStrictEqual(tags(content, sfc.styles[0]), ['<style module="m" scoped>', '.a {}', '</style>']);
	assert.deepStrictEqual(tags(content, sfc.customBlocks[0]), ['<i18n>', '{}', '</i18n>']);
	assert.deepStrictEqual(sfc.script!.src, { text: './a.ts', offset: content.indexOf('./a.ts') });
	assert.deepStrictEqual(sfc.scriptSetup!.generic, { text: 'T', offset: content.indexOf('T">') });
	assert.partialDeepStrictEqual(sfc.styles[0], { module: { text: 'm', offset: content.indexOf('m"') }, scoped: true });
	assert.strictEqual(sfc.customBlocks[0]!.type, 'i18n');
	assert.strictEqual(sfc.vapor, false);
});

test('reads an empty block at the end of its start tag, whatever its attributes hold', () => {
	const content = `<script setup lang="ts" data-x="</"></script>`;
	const sfc = sfcParser.parse('/a.vue', content)!;

	assert.deepStrictEqual(tags(content, sfc.scriptSetup), ['<script setup lang="ts" data-x="</">', '', '</script>']);
});

test('reads the content of a block that the file ends in up to the end of the file', () => {
	const content = `<template>\n<div>{{ a }}</div>\n`;
	const sfc = sfcParser.parse('/a.vue', content)!;

	assert.deepStrictEqual(tags(content, sfc.template), ['<template>', '\n<div>{{ a }}</div>\n', '']);
});

for (
	const [content, vapor] of [
		['<script setup vapor></script>', true],
		['<script vapor></script>', true],
		['<template vapor></template>', true],
		['<script vapor></script><script setup></script>', true],
		['<script setup></script><script setup vapor></script>', false],
		['<script vapor="false"></script>', true],
		['<style vapor></style><i18n vapor></i18n>', false],
	] as const
) {
	test(`reads whether the SFC ${content} is a Vapor component`, () => {
		assert.strictEqual(sfcParser.parse('/a.vue', content)!.vapor, vapor);
	});
}

test('reads no Vapor component in a petite-vue page', () => {
	assert.strictEqual(petiteVueParser.parse('/a.html', '<script vapor></script>')!.vapor, undefined);
});

test('updates the blocks that an edit changes and keeps the others', () => {
	const content = `<template><div/></template>\n<script setup generic="T">const a = 1;</script>\n`
		+ `<style src="./a.css"></style>\n`;
	const sfc = sfcParser.parse('/a.vue', content)!;
	const snapshot = structuredClone(sfc);
	const start = content.indexOf('1;');
	const updated = sfcParser.update!(sfc, { start, end: start + 1, newText: '123' })!;
	const newContent = content.slice(0, start) + '123' + content.slice(start + 1);

	assert.deepStrictEqual(updated, sfcParser.parse('/a.vue', newContent));
	assert.deepStrictEqual(sfc, snapshot);
	assert.strictEqual(updated.template, sfc.template);
	assert.notStrictEqual(updated.scriptSetup, sfc.scriptSetup);
	assert.notStrictEqual(updated.styles[0], sfc.styles[0]);
	assert.strictEqual(sfcParser.update!(sfc, { start, end: start + 1, newText: '1' }), sfc);
});

test('leaves the errors in the content of the template of an SFC to the template compiler', () => {
	const content = `<template><div></template>\n<style>`;
	const errors = sfcParser.parse('/a.vue', content)!.errors;

	assert.deepStrictEqual(errors.map(error => [error.code, error.loc!.start.offset]), [
		[CompilerDOM.ErrorCodes.X_MISSING_END_TAG, content.indexOf('<style>')],
	]);
});

test('parses an SFC again on the edit after a parse with errors, those in the template included', () => {
	const content = `<template><div></template>\n<script setup>const a = 1;</script>\n`;
	const sfc = sfcParser.parse('/a.vue', content)!;
	const start = content.indexOf('1;');

	assert.deepStrictEqual(sfc.errors, []);
	assert.strictEqual(sfcParser.update!(sfc, { start, end: start + 1, newText: '2' }), undefined);
});

test('reads a VitePress file as a template over the file and its blocks at the offsets of the file', () => {
	const content =
		`# {{ title }}\n\n<script setup lang="ts">\nconst title = 1;\n</script>\n\n<style scoped>a {}</style>\n`;
	const sfc = vitePressParser.parse('/a.md', content)!;

	assert.partialDeepStrictEqual(sfc.template, { offset: 0 });
	assert.strictEqual(sfc.template!.element, undefined);
	assert.strictEqual(sfc.template!.content.length, content.length);
	assert.strictEqual(sfc.template!.content.slice(0, 13), '# {{ title }}');
	assert.ok(!sfc.template!.content.includes('const title'));
	assert.deepStrictEqual(tags(content, sfc.scriptSetup), [
		'<script setup lang="ts">',
		'\nconst title = 1;\n',
		'</script>',
	]);
	assert.deepStrictEqual(tags(content, sfc.styles[0]), ['<style scoped>', 'a {}', '</style>']);
	assert.strictEqual(sfc.styles[0]!.scoped, true);
});

test('reads a petite-vue page as a template over the file and its blocks at the offsets of the file', () => {
	const content = `<div v-scope>{{ a }}</div>\n<script type="module">const a = 1;</script>\n<style></style>\n`;
	const sfc = petiteVueParser.parse('/a.html', content)!;

	assert.partialDeepStrictEqual(sfc.template, { offset: 0 });
	assert.strictEqual(sfc.template!.element, undefined);
	assert.strictEqual(sfc.template!.content.length, content.length);
	assert.deepStrictEqual(tags(content, sfc.scriptSetup), ['<script type="module">', 'const a = 1;', '</script>']);
	assert.deepStrictEqual(tags(content, sfc.styles[0]), ['<style>', '', '</style>']);
});

test('reads the blocks of a petite-vue page as the parser reads its elements', () => {
	const parse = (content: string) => petiteVueParser.parse('/a.html', content)!;

	assert.strictEqual(parse(`<script data-x="a>b">const x = 1</script>`).script?.content, 'const x = 1');
	assert.strictEqual(parse(`<script data-src="cdn">const x = 1</script>`).script?.content, 'const x = 1');
	assert.strictEqual(parse(`<!-- <script>const x = 1</script> -->`).script, undefined);
	assert.strictEqual(parse(`<script data-lang="coffee" type="module">const x = 1</script>`).scriptSetup?.lang, 'js');
	assert.strictEqual(parse(`<style data-lang="scss">a {}</style>`).styles[0]?.lang, 'css');
});
