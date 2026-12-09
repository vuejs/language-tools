import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { linkTypeScript, repositoryRoot, runTsc } from './utils.ts';

const packageRoot = path.resolve(import.meta.dirname, '..');
/** The Vue of the test workspace, whose declarations the Vue of a test project may re-export. */
const vueRoot = fs.realpathSync(path.join(repositoryRoot, 'test-workspace/node_modules/vue'));

test('content mapper --build', () => {
	const result = runTsc([
		'-b',
		path.join(repositoryRoot, 'test-workspace/tscBuild'),
		'--runExternalCode',
		'--pretty',
		'false',
	]);
	assert.strictEqual(result.status, 0, result.stdout + result.stderr);
});

test('type checks ordinary script default exports through the content mapper', () => {
	const workspace = fs.mkdtempSync(path.join(repositoryRoot, 'test-workspace', '.default-export-'));
	try {
		fs.writeFileSync(
			path.join(workspace, 'tsconfig.json'),
			JSON.stringify({
				compilerOptions: { module: 'esnext', moduleResolution: 'bundler', strict: true, noEmit: true },
				contentMappers: [{ package: '@vue/content-mapper', extensions: ['.vue'] }],
				include: ['*.vue'],
			}),
		);
		fs.writeFileSync(
			path.join(workspace, 'Empty.vue'),
			'<script lang="ts">\nexport default {};\n</script>\n',
		);
		fs.writeFileSync(
			path.join(workspace, 'WithProps.vue'),
			`<script lang="ts">
import { defineComponent } from 'vue';
export default defineComponent({
	props: { label: { type: String, required: true } },
});
</script>
<template>{{ label.toUpperCase() }}</template>
`,
		);
		const result = runTsc(['-p', path.join(workspace, 'tsconfig.json'), '--runExternalCode', '--pretty', 'false']);
		assert.strictEqual(result.status, 0, result.stdout + result.stderr);
	}
	finally {
		fs.rmSync(workspace, { recursive: true, force: true });
	}
});

const nativeElementApp =
	'<script setup lang="ts">\nconst obj = { a: 1 };\n</script>\n\n<template>\n\t<img :src="obj" />\n</template>\n';

/**
 * Runs `tsc` on a project of one `App.vue`, by default with a native element, in `workspace`, which has the content
 * mapper and TS 7.1 installed and the Vue that `installVue` installs, if any.
 */
function checkNativeElementProject(
	installVue: (workspace: string) => void,
	options?: Record<string, unknown>,
	app = nativeElementApp,
) {
	const workspace = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vue-native-elements-')));
	try {
		linkTypeScript(workspace);
		fs.mkdirSync(path.join(workspace, 'node_modules/@vue'));
		fs.symlinkSync(packageRoot, path.join(workspace, 'node_modules/@vue/content-mapper'), 'junction');
		installVue(workspace);
		fs.writeFileSync(
			path.join(workspace, 'tsconfig.json'),
			JSON.stringify({
				compilerOptions: { module: 'esnext', moduleResolution: 'bundler', strict: true, checkJs: true, noEmit: true },
				contentMappers: [{ package: '@vue/content-mapper', extensions: ['.vue'], options }],
				include: ['*.vue'],
			}),
		);
		fs.writeFileSync(path.join(workspace, 'types.ts'), 'export interface Item { id: number }\n');
		fs.writeFileSync(path.join(workspace, 'App.vue'), app);
		const result = runTsc(['-p', path.join(workspace, 'tsconfig.json'), '--runExternalCode', '--pretty', 'false']);
		return {
			status: result.status,
			// the path of the file is relative to the working directory, or absolute on another drive
			lines: (result.stdout + result.stderr).split(/\r?\n/).filter(Boolean)
				.map(line => line.replace(/^\S*App\.vue\(/, 'App.vue(')),
		};
	}
	finally {
		fs.rmSync(workspace, { recursive: true, force: true });
	}
}

const missingJsxRuntime =
	`App.vue(5,1): error TS2307: Cannot find module 'vue/jsx-runtime' or its corresponding type declarations.`;

test('reports a Vue without the JSX types of native elements, whatever `target` says', () => {
	// Vue before 3.3: the exports of Vue, and no `jsx-runtime` entry
	const result = checkNativeElementProject(workspace => {
		const vue = path.join(workspace, 'node_modules/vue');
		fs.mkdirSync(vue);
		fs.writeFileSync(
			path.join(vue, 'package.json'),
			JSON.stringify({ name: 'vue', version: '3.2.47', types: 'index.d.ts' }),
		);
		fs.writeFileSync(
			path.join(vue, 'index.d.ts'),
			`export * from '${path.join(vueRoot, 'dist/vue').replaceAll('\\', '/')}';\n`,
		);
	}, { target: 3.5 });
	assert.deepStrictEqual(result.lines, [missingJsxRuntime]);
	assert.notStrictEqual(result.status, 0);
});

test('reports a project from which Vue does not resolve', () => {
	const result = checkNativeElementProject(() => {});
	assert.ok(result.lines.includes(missingJsxRuntime), result.lines.join('\n'));
	assert.notStrictEqual(result.status, 0);
});

test('checks the template of a JS SFC with both script blocks against the JSDoc types of its setup', () => {
	const result = checkNativeElementProject(
		workspace => fs.symlinkSync(vueRoot, path.join(workspace, 'node_modules/vue'), 'junction'),
		undefined,
		`<script>
export default {};
</script>

<script setup>
const obj = { a: 1 };
/** @type {import('./types').Item} */
const item = { id: 'x' };
</script>

<template>
	<img :src="obj" :alt="item.id" />
</template>
`,
	);
	assert.deepStrictEqual(result.lines, [
		`App.vue(8,16): error TS2322: Type 'string' is not assignable to type 'number'.`,
		`App.vue(12,8): error TS2322: Type '{ a: number; }' is not assignable to type 'string'.`,
		`App.vue(12,19): error TS2322: Type 'number' is not assignable to type 'string'.`,
	]);
});
