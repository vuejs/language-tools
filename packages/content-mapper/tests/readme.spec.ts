import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { test } from 'node:test';
import { dedent } from '../../../tests/dedent.ts';
import { loadCodegenPlugins, type VueCodegenPlugin } from '../lib/codegen/plugin.js';
import { generate, normalizeCompilerOutput, repositoryRoot, runTsc } from './utils.ts';

// the examples load `@vue/content-mapper` by its name, as a package that depends on it does: here the language server
// (pnpm's command shims made the name resolve from anywhere through NODE_PATH, which `node --test` does not have)
const exampleRequire = createRequire(path.join(repositoryRoot, 'packages/language-server/package.json'));

/** The plugin modules of the README's examples, by the file name that their first line gives. */
const examples = new Map(
	[
		...fs.readFileSync(path.join(import.meta.dirname, '../README.md'), 'utf8').replace(/\r\n/g, '\n').matchAll(
			/^```js\n(\/\/ ([\w-]+\.js)\b.*?)^```$/gms,
		),
	]
		.map(([, source, fileName]) => [fileName!, source!]),
);

function generateWith(example: string, fileName: string, content: string) {
	const source = examples.get(example);
	assert.strictEqual(typeof source, 'string');
	const module: { exports: { codegen?: VueCodegenPlugin } } = { exports: {} };
	new Function('exports', 'require', source!)(module.exports, exampleRequire);
	const { plugins } = loadCodegenPlugins(
		{ plugins: [{ name: example, config: {}, module: module.exports }] } as never,
		process.cwd(),
	);
	return generate(fileName, content, undefined, plugins);
}

/** The diagnostics of a project of `files` whose mapper loads the plugin of `example`. */
function check(example: string, files: Record<string, string>) {
	const workspace = fs.mkdtempSync(path.join(repositoryRoot, 'test-workspace', '.readme-'));
	try {
		fs.mkdirSync(path.join(workspace, 'node_modules/@vue'), { recursive: true });
		fs.symlinkSync(
			path.join(repositoryRoot, 'packages/content-mapper'),
			path.join(workspace, 'node_modules/@vue/content-mapper'),
			'junction',
		);
		fs.writeFileSync(path.join(workspace, example), examples.get(example)!);
		fs.writeFileSync(
			path.join(workspace, 'tsconfig.json'),
			JSON.stringify({
				extends: '../tsconfig.base.json',
				compilerOptions: { strict: true },
				contentMappers: [{
					package: '@vue/content-mapper',
					extensions: ['.vue'],
					options: { languageFeatures: false, plugins: [`./${example}`] },
				}],
				include: ['*.vue'],
			}),
		);
		for (const [fileName, content] of Object.entries(files)) {
			fs.writeFileSync(path.join(workspace, fileName), content);
		}
		const output = normalizeCompilerOutput(
			runTsc(['-p', path.join(workspace, 'tsconfig.json'), '--runExternalCode', '--pretty', 'false']),
		);
		return output.replaceAll(path.relative(repositoryRoot, workspace).replaceAll('\\', '/'), '<workspace>');
	}
	finally {
		fs.rmSync(workspace, { recursive: true, force: true });
	}
}

test('route-plugin.js types the route of the page in its script and template', () => {
	const { text } = generateWith(
		'route-plugin.js',
		'/Page.vue',
		`<script setup lang="ts">\nimport { useRoute } from 'vue-router';\nconst route = useRoute();\n</script>\n`
			+ `<template>{{ $route.path }}</template>\n`,
	);
	assert.ok(text.includes(`const route = useRoute<"/Page">();`));
	assert.ok(text.includes(`type __VLS_Route = import('vue-router').RouteLocationNormalizedLoaded<"/Page">;`));
	assert.ok(text.includes('{ $route: __VLS_Route }'));
});

test('define-prop.js moves the type argument of the macro into a prop, which the template reads', () => {
	const content = `<script setup lang="ts">\ndefineProp<number>('count');\n</script>\n`
		+ `<template>{{ count.toFixed() }}</template>\n`;
	const { text, mappings } = generateWith('define-prop.js', '/Comp.vue', content);
	assert.ok(!text.includes('defineProp'));
	const type = text.indexOf('{ "count": number }') + '{ "count": '.length;
	assert.ok(type >= '{ "count": '.length);
	assert.strictEqual(text.split('number').length, 2);
	assert.strictEqual(
		mappings.some(({ virtualStart, originalStart }) =>
			virtualStart === type && originalStart === content.indexOf('number')
		),
		true,
	);
	assert.strictEqual(
		check('define-prop.js', {
			'Comp.vue': content.replace('count.toFixed()', 'count.toFixed() + count.length'),
			'Parent.vue': `<script setup lang="ts">\nimport Comp from './Comp.vue';\n</script>\n`
				+ `<template><Comp :count="1" /><Comp count="1" /></template>\n`,
		}),
		dedent`
			<workspace>/Comp.vue(4,38): error TS2339: Property 'length' does not exist on type 'number'.
			<workspace>/Parent.vue(4,36): error TS2322: Type 'string' is not assignable to type 'number'.
		`,
	);
});
