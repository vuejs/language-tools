import assert from 'node:assert/strict';
import { it } from 'node:test';
import { names } from '../lib/codegen/names.js';
import { getDefaultCompilerOptions } from '../lib/options/compilerOptions.js';
import type { VueCompilerOptions } from '../lib/types.js';
import { generate } from './utils.ts';

function generateScript(fileName: string, format: VueCompilerOptions['format'], content: string) {
	const vueCompilerOptions = getDefaultCompilerOptions();
	vueCompilerOptions.format = format;
	return generate(fileName, content, vueCompilerOptions).text;
}

for (
	const [fileName, isSelf] of [
		['/project/src/page.md', true],
		['/project/src/page.vue.md', false],
	] as const
) {
	it(`derives the self component name of ${fileName} from its last extension`, () => {
		const generated = generateScript(fileName, 'vitepress', '<script setup lang="ts"></script>\n\n<Page />\n');
		// the tag is the root: the component as the file exports it, marked as itself, which is no root of its own
		assert.ok(
			generated.includes(
				`<'Page', typeof ${names.LocalComponents}, typeof ${names.LocalComponentNames}, typeof ${names.GlobalComponents}, ${
					isSelf ? 'typeof import("./page.md").default' : 'never'
				}`,
			),
		);
	});
}

it('refers a tag to the setup binding of its name, whatever it is imported from', () => {
	const generated = generateScript(
		'/project/src/App.vue',
		'sfc',
		`<script setup lang="ts">\nimport Foo from './Foo.tsx';\nimport { Bar } from './bar';\n</script>\n\n<template><Foo /><bar /></template>\n`,
	);
	assert.ok(generated.includes(`=  ${names.unwrap}(Foo, `));
	assert.ok(generated.includes(`=  ${names.unwrap}(Bar, `));
	assert.ok(!generated.includes(`${names.WithComponent}<'Foo'`));
	assert.ok(!generated.includes(`${names.WithComponent}<'bar'`));
});
