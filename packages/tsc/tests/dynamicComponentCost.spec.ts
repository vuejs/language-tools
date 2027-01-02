import { proxyCreateProgram } from '@volar/typescript';
import * as core from '@vue/language-core';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { test } from 'node:test';
import type * as TS from 'typescript';

// the count is of one version of TypeScript, and that of the `typescript` of this repository is TypeScript 7
const ts: typeof TS = createRequire(import.meta.url)('typescript-6');

// not on the disk: in the workspace that has `vue`
const dir = path.resolve(import.meta.dirname, '../../../test-workspace/dynamic-component-cost').replace(/\\/g, '/');

/** The number of types that TypeScript makes for a `<component :is>` that is one of `count` components of five events. */
function countTypes(count: number, event: string) {
	const names = Array.from({ length: count }, (_, i) => `C${i}`);
	const files = new Map(names.map((name, i) => [
		`${dir}/${name}.vue`,
		`<script setup lang="ts">
defineEmits<{ pick: [v: number]; only${i}: [v: number]; 'update:x': [v: string]; close: []; change: [v: ${i}] }>();
</script>`,
	]));
	const main = `${dir}/main.vue`;
	files.set(
		main,
		`<script setup lang="ts">
${names.map(name => `import ${name} from './${name}.vue';`).join('\n')}
const map = { ${names.join(', ')} };
defineProps<{ name: keyof typeof map }>();
</script>

<template>
	<component :is="map[name]" @${event}="(v: string) => {}" />
</template>`,
	);

	const options: TS.CompilerOptions = {
		strict: true,
		target: ts.ScriptTarget.ESNext,
		module: ts.ModuleKind.ESNext,
		moduleResolution: ts.ModuleResolutionKind.Bundler,
		allowNonTsExtensions: true,
		skipLibCheck: true,
		types: [],
	};
	const host = ts.createCompilerHost(options);
	const { fileExists, readFile, getSourceFile } = host;
	host.fileExists = fileName => files.has(fileName) || fileExists(fileName);
	host.readFile = fileName => files.get(fileName) ?? readFile(fileName);
	// where the host cannot tell whether a folder exists, TypeScript asks for the files in it
	host.directoryExists = undefined;
	host.getSourceFile = (fileName, languageVersion, ...rest) =>
		files.has(fileName)
			? ts.createSourceFile(fileName, files.get(fileName)!, languageVersion)
			: getSourceFile(fileName, languageVersion, ...rest);
	const program = proxyCreateProgram(ts, ts.createProgram, (ts, { options }) => [
		core.createVueLanguagePlugin(ts, options, core.getDefaultCompilerOptions()),
	])({ host, rootNames: [main], options });

	// the handler is checked: it takes a string, and the event gives a number
	assert.deepEqual(program.getSemanticDiagnostics(program.getSourceFile(main)).map(({ code }) => code), [2322]);
	return program.getTypeCount();
}

// `pick` is in the props of each component, and `only0` has to be read from what the components emit
for (const event of ['pick', 'only0']) {
	test(`the types of @${event} on one of several components grow with their number, not with its square`, () => {
		const [five, ten, fifteen] = [5, 10, 15].map(count => countTypes(count, event)) as [number, number, number];
		const growth = (fifteen - ten) / (ten - five);
		assert.ok(growth < 1.05, `${five}, ${ten} and ${fifteen} types for 5, 10 and 15 components`);
	});
}
