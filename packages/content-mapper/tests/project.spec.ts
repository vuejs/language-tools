import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { missingTypeScriptCode } from '../lib/mapper/optionDiagnostics.js';
import { closeProject, openProject, transformVue } from '../lib/mapper/vueContentMapper.js';
import { DiagnosticDirectivePolicy, SpanMapFeature } from '../lib/protocol.js';
import { getUnusedExpectErrorMessage } from '../lib/result/unusedExpectErrorMessages.js';
import { linkTypeScript, repositoryRoot } from './utils.ts';

// Inferred projects resolve TS 7.1 from the working directory. A suite, so that the working directory changes for
// the tests of this file only: every spec file of a run shares one process.
describe('content mapper projects', () => {
	const runnerCwd = process.cwd();
	before(() => process.chdir(path.join(repositoryRoot, 'test-workspace')));
	after(() => process.chdir(runnerCwd));

	test('generates a Vue service script with source mappings', () => {
		const projectHandle = 'test-project';
		const configFileName = path.resolve(import.meta.dirname, '../../../test-workspace/content-mapper/tsconfig.json');
		const opened = openProject({
			configFileName,
			projectHandle,
			compilerOptions: { strict: true },
		});

		assert.strictEqual(opened.configIdentity.length, 64);
		assert.ok(!opened.watchedFiles!.includes(configFileName));
		assert.ok(
			!opened.watchedFiles!.includes(path.resolve(import.meta.dirname, '../../../test-workspace/tsconfig.base.json')),
		);

		const result = transformVue({
			projectHandle,
			fileName: path.resolve(import.meta.dirname, 'App.vue'),
			content: `<script setup lang="ts">
const count: number = 'wrong';
</script>

<template>{{ count.toFixed() }}</template>
`,
		});
		closeProject(projectHandle);

		assert.ok(result.text.includes('count'));
		assert.ok(result.text.includes('toFixed'));
		assert.strictEqual(result.extension, '.ts');
		assert.ok(result.mappings.length > 0);
		for (let index = 1; index < result.mappings.length; index++) {
			const previous = result.mappings[index - 1]!;
			const current = result.mappings[index]!;
			assert.ok((previous[0] + previous[1]) <= current[0]);
		}
	});

	test('uses stable mapper options for inferred projects', () => {
		const projectHandle = 'inferred-project';
		openProject({
			configFileName: '',
			projectHandle,
			compilerOptions: { strict: true },
			options: {
				lib: 'custom-vue',
				target: 99,
			},
		});

		const result = transformVue({
			projectHandle,
			fileName: path.resolve(import.meta.dirname, '../../../test-workspace/content-mapper/App.vue'),
			content: `<script setup lang="ts">const value = 1;</script>
<template>{{ templateValue }}</template>`,
		});
		closeProject(projectHandle);

		assert.ok(result.text.includes(`'custom-vue'`));
	});

	test('generates the template code although the removed skipTemplateCodegen option is set', () => {
		const projectHandle = 'skip-template-codegen-project';
		const opened = openProject({
			configFileName: '',
			projectHandle,
			compilerOptions: {},
			options: { skipTemplateCodegen: true },
		});
		const result = transformVue({
			projectHandle,
			fileName: path.resolve(import.meta.dirname, 'SkipTemplateCodegen.vue'),
			content: `<script setup lang="ts">const value = 1;</script>\n<template>{{ templateValue }}</template>\n`,
		});
		closeProject(projectHandle);

		assert.ok(result.text.includes('templateValue'));
		assert.deepStrictEqual(opened.optionDiagnostics!.map(({ path }) => path), [['skipTemplateCodegen']]);
	});

	test('infers fallthrough attributes in every file, and reports the removed option of the project', () => {
		const fileName = path.resolve(import.meta.dirname, 'Fallthrough.vue');
		const content = `<script setup lang="ts"></script>\n<template><input /></template>\n`;
		// the comment that turned them on is read as any comment of an option that is none: it changes nothing
		const commented = `<!-- @fallthroughAttributes false -->\n${content}`;
		const transform = (options: Record<string, unknown>) => {
			const projectHandle = 'fallthrough-project';
			const opened = openProject({ configFileName: '', projectHandle, compilerOptions: {}, options });
			const plain = transformVue({ projectHandle, fileName, content }).text;
			const withComment = transformVue({ projectHandle, fileName, content: commented }).text;
			closeProject(projectHandle);
			return { opened, plain, withComment };
		};

		const unset = transform({ target: 99 });
		const projectWide = transform({ target: 99, fallthroughAttributes: false });

		// the component names what its attributes fall through to
		assert.ok(unset.plain.includes('__VLS_ft'));
		assert.ok(unset.withComment.includes('__VLS_ft'));
		assert.strictEqual(projectWide.plain, unset.plain);
		assert.strictEqual(projectWide.withComment, unset.withComment);
		assert.deepStrictEqual(unset.opened.optionDiagnostics, []);
		assert.deepStrictEqual(projectWide.opened.optionDiagnostics!.map(({ path }) => path), [['fallthroughAttributes']]);
		assert.ok(
			projectWide.opened.optionDiagnostics![0]!.messageText.startsWith(
				`Option 'fallthroughAttributes' was removed in v4.`,
			),
		);
	});

	test('applies mapper options on top of the tsconfig options', () => {
		const configFileName = path.resolve(import.meta.dirname, '../../../test-workspace/content-mapper/tsconfig.json');
		const fileName = path.resolve(import.meta.dirname, '../../../test-workspace/content-mapper/App.vue');
		const content = `<template><div /></template>`;

		openProject({ configFileName, projectHandle: 'baseline-project', compilerOptions: {}, options: {} });
		const baseline = transformVue({ projectHandle: 'baseline-project', fileName, content }).text;
		closeProject('baseline-project');

		const opened = openProject({
			configFileName,
			projectHandle: 'configured-project',
			compilerOptions: {},
			options: { lib: 'custom-vue' },
		});
		const result = transformVue({ projectHandle: 'configured-project', fileName, content }).text;
		closeProject('configured-project');

		assert.ok(!baseline.includes(`'custom-vue'`));
		assert.ok(result.includes(`'custom-vue'`));
		assert.deepStrictEqual(opened.optionDiagnostics, []);
	});

	test('reports invalid mapper options', () => {
		const opened = openProject({
			configFileName: path.resolve(import.meta.dirname, '../../../test-workspace/content-mapper/tsconfig.json'),
			projectHandle: 'invalid-options-project',
			compilerOptions: {},
			options: { strictTemplates: true, typo: 1 },
		});
		closeProject('invalid-options-project');

		assert.deepStrictEqual(opened.optionDiagnostics!.map(({ path }) => path), [['strictTemplates'], ['typo']]);
	});

	test('opens a project with options that have no effect, reports them, and applies the others', () => {
		const projectHandle = 'wrong-options-project';
		const content = `<script lang="ts">export default { name: 'Foo' }</script>\n<template><div /></template>\n`;
		const fileName = path.resolve(import.meta.dirname, 'WrongOptions.vue');
		const transform = (options: Record<string, unknown>, content: string) => {
			const { optionDiagnostics } = openProject({ configFileName: '', projectHandle, compilerOptions: {}, options });
			const { text, diagnostics } = transformVue({ projectHandle, fileName, content });
			closeProject(projectHandle);
			return { paths: optionDiagnostics!.map(({ path }) => path.join('.')), text, diagnostics };
		};
		const valid = transform({ lib: 'custom-vue', target: 99 }, content);
		assert.ok(valid.text.includes(`'custom-vue'`));

		const wrong = transform({
			lib: 'custom-vue',
			target: 99,
			typesRoot: 1,
			plugins: 5,
			dataAttributes: 'data-*',
			fallthroughComponentNames: [1],
			optionsWrapper: ['('],
			macros: { defineProps: 'x' },
			format: 1,
		}, content);
		assert.deepStrictEqual(wrong.paths, [
			'typesRoot',
			'plugins',
			'dataAttributes',
			'fallthroughComponentNames.0',
			'optionsWrapper',
			'macros.defineProps',
			'format',
		]);
		assert.strictEqual(wrong.text, valid.text);

		// a comment of the file has no other values than the entry
		const commented = transform(
			{ lib: 'custom-vue', target: 99 },
			`<!-- @fallthroughComponentNames [1] -->\n<!-- @optionsWrapper ["("] -->\n<!-- @lib 1 -->\n${content}`,
		);
		assert.strictEqual(commented.text, valid.text);
		assert.deepStrictEqual(commented.diagnostics, valid.diagnostics);
	});

	test('returns a parser-compatible service script extension', () => {
		const projectHandle = 'service-script-project';
		openProject({
			configFileName: path.resolve(import.meta.dirname, '../../../test-workspace/content-mapper/tsconfig.json'),
			projectHandle,
			compilerOptions: {},
		});
		for (
			const [lang, extension] of [
				['js', '.js'],
				['jsx', '.jsx'],
				['ts', '.ts'],
				['tsx', '.tsx'],
			] as const
		) {
			const result = transformVue({
				projectHandle,
				fileName: path.resolve(import.meta.dirname, `ServiceScript.${lang}.vue`),
				content: `<script lang="${lang}">export default {};</script>`,
			});
			assert.strictEqual(result.extension, extension);
		}
		closeProject(projectHandle);
	});

	test('rejects a transform outside an open project', () => {
		assert.throws(() =>
			transformVue({
				projectHandle: 'unknown-project',
				fileName: path.resolve(import.meta.dirname, 'App.vue'),
				content: '',
			}), (error: Error) => error.message.includes('Unknown Vue content mapper project handle: unknown-project'));
	});

	test('parses a file by its entry format, not by its extension', () => {
		const projectHandle = 'format-project';
		openProject({
			configFileName: path.resolve(import.meta.dirname, '../../../test-workspace/content-mapper/tsconfig.json'),
			projectHandle,
			options: { format: 'vitepress' },
			compilerOptions: {},
		});
		const content = '# {{ title }}\n\n<script setup lang="ts">\nconst title = 1;\n</script>\n';
		const result = transformVue({ projectHandle, fileName: path.resolve(import.meta.dirname, 'Page.vue'), content });
		closeProject(projectHandle);

		// The interpolation in the markdown body is template only to the VitePress parser.
		const interpolationStart = content.indexOf('title');
		assert.strictEqual(result.mappings.some(([, , originalStart]) => originalStart === interpolationStart), true);
	});

	test('maps the synthetic default export to the top of the SFC', () => {
		const projectHandle = 'export-anchor-project';
		openProject({
			configFileName: '',
			projectHandle,
			compilerOptions: {},
		});

		const result = transformVue({
			projectHandle,
			fileName: path.resolve(import.meta.dirname, 'Anchor.vue'),
			content: `<script setup lang="ts">const msg = 'hi';</script>\n<template>{{ msg }}</template>\n`,
		});
		closeProject(projectHandle);

		const exportStart = result.text.indexOf('export default');
		assert.ok(exportStart >= 0);
		const exportEnd = result.text.indexOf(';', exportStart) + 1;
		const anchor = result.mappings.find(mapping => mapping[0] === exportStart);
		assert.notStrictEqual(anchor, undefined);
		assert.strictEqual(anchor![1], exportEnd - exportStart);
		assert.strictEqual(anchor![2], 0);
		assert.strictEqual(anchor![3], 0);
		assert.ok(anchor![5] & SpanMapFeature.Definition);
		assert.ok(!(anchor![5] & SpanMapFeature.Rename));
	});

	test('maps document highlights on tag names like any other reference', () => {
		const projectHandle = 'tag-highlight-project';
		openProject({
			configFileName: '',
			projectHandle,
			compilerOptions: {},
		});

		const content = `<script setup lang="ts">import Comp from './Comp.vue';\nconst msg = 'hi';</script>\n`
			+ `<template><div><Comp /></div><Comp></Comp><my-el></my-el>{{ msg }}</template>\n`;
		const result = transformVue({
			projectHandle,
			fileName: path.resolve(import.meta.dirname, 'TagHighlight.vue'),
			content,
		});
		closeProject(projectHandle);

		const highlightable = (offset: number) =>
			result.mappings.some(([, , originalStart, originalLength, , features]) =>
				offset >= originalStart && offset < originalStart + originalLength
				&& (features & SpanMapFeature.DocumentHighlights) !== 0
			);
		for (const tag of ['<div', '</div', '<Comp', '</Comp', '<my-el', '</my-el']) {
			let offset = content.indexOf(tag);
			while (offset !== -1) {
				assert.strictEqual(highlightable(offset + tag.indexOf('<') + (tag[1] === '/' ? 2 : 1)), true, tag);
				offset = content.indexOf(tag, offset + 1);
			}
		}
		assert.strictEqual(highlightable(content.lastIndexOf('msg')), true);
	});

	test('maps Vue diagnostic directives to virtual regions', () => {
		const projectHandle = 'directive-project';
		const configFileName = path.resolve(
			import.meta.dirname,
			'../../../test-workspace/tsc/_failed_directives/tsconfig.json',
		);
		const fileName = path.resolve(
			import.meta.dirname,
			'../../../test-workspace/tsc/_failed_directives/main.vue',
		);
		const content = fs.readFileSync(fileName, 'utf8');
		openProject({
			configFileName,
			projectHandle,
			compilerOptions: { strict: true },
		});

		const result = transformVue({
			projectHandle,
			fileName,
			content,
		});
		closeProject(projectHandle);

		const diagnosticDirectives = result.diagnosticDirectives!;
		assert.deepStrictEqual(diagnosticDirectives.unusedExpectDirectiveDiagnostics, [{
			code: 2578,
			messageText: getUnusedExpectErrorMessage(),
		}]);
		assert.strictEqual(
			diagnosticDirectives.directives.filter(directive => directive[4] === DiagnosticDirectivePolicy.Expect).length,
			2,
		);
		assert.ok(
			diagnosticDirectives.directives.filter(directive => directive[4] === DiagnosticDirectivePolicy.Ignore).length > 2,
		);
		for (const directive of diagnosticDirectives.directives) {
			assert.ok((directive[3] - directive[2]) > 0);
			if (directive[4] === DiagnosticDirectivePolicy.Expect) {
				assert.ok(
					content.slice(
						directive[0],
						directive[0] + directive[1],
					).includes('@vue-expect-error'),
				);
			}
		}
	});

	/**
	 * Creates a throwaway workspace with an installed Vue version and a Vue language plugin, so that
	 * `target: 'auto'` and `plugins` resolution have something to resolve from the project root.
	 */
	function createWorkspace() {
		const workspace = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vue-content-mapper-')));
		const pluginDir = path.join(workspace, 'node_modules/vue-test-plugin');
		fs.mkdirSync(path.join(workspace, 'node_modules/vue'), { recursive: true });
		fs.mkdirSync(pluginDir, { recursive: true });
		fs.writeFileSync(
			path.join(workspace, 'node_modules/vue/package.json'),
			JSON.stringify({ name: 'vue', version: '3.5.0' }),
		);
		fs.writeFileSync(
			path.join(pluginDir, 'package.json'),
			JSON.stringify({ name: 'vue-test-plugin', version: '1.0.0', main: 'index.js' }),
		);
		fs.writeFileSync(pluginEntry(workspace), `exports.ir = {};\n`);
		linkTypeScript(workspace);
		return workspace;
	}

	function pluginEntry(workspace: string) {
		return path.join(workspace, 'node_modules/vue-test-plugin/index.js');
	}

	test('tracks dynamic configuration for inferred projects', () => {
		const workspace = createWorkspace();
		const configFileName = '';
		const options = { target: 'auto', plugins: ['vue-test-plugin'] };
		const previousCwd = process.cwd();
		try {
			process.chdir(workspace);
			const openInferredProject = (projectHandle: string) =>
				openProject({ configFileName, projectHandle, compilerOptions: {}, options });

			const first = openInferredProject('inferred-project');
			closeProject('inferred-project');
			const vueManifest = path.join(workspace, 'node_modules/vue/package.json');
			assert.ok(first.watchedFiles!.includes(vueManifest));
			assert.ok(first.watchedFiles!.includes(pluginEntry(workspace)));

			fs.writeFileSync(vueManifest, JSON.stringify({ name: 'vue', version: '3.6.0' }));
			const withNewerVue = openInferredProject('inferred-project');
			closeProject('inferred-project');
			assert.notStrictEqual(withNewerVue.configIdentity, first.configIdentity);

			fs.writeFileSync(
				pluginEntry(workspace),
				`exports.ir = { templateCompilers: {} };\n`,
			);
			const withNewerPlugin = openInferredProject('inferred-project');
			closeProject('inferred-project');
			assert.notStrictEqual(withNewerPlugin.configIdentity, withNewerVue.configIdentity);
		}
		finally {
			process.chdir(previousCwd);
			fs.rmSync(workspace, { recursive: true, force: true });
		}
	});

	test('opens a project from which TS 7.1 does not resolve, and reports it in each of its files', () => {
		const workspace = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vue-content-mapper-')));
		try {
			openProject({
				configFileName: path.join(workspace, 'tsconfig.json'),
				projectHandle: 'no-typescript-project',
				compilerOptions: {},
			});
			const result = transformVue({
				projectHandle: 'no-typescript-project',
				fileName: path.join(workspace, 'App.vue'),
				content: '<template><div /></template>\n',
			});

			assert.deepStrictEqual(
				{ text: result.text, mappings: result.mappings, codes: result.diagnostics?.map(({ code }) => code) },
				{ text: '', mappings: [], codes: [missingTypeScriptCode] },
			);
		}
		finally {
			closeProject('no-typescript-project');
			fs.rmSync(workspace, { recursive: true, force: true });
		}
	});

	test('tells a project that got TS 7.1 after the mapper looked for it to restart, not to install it', () => {
		const workspace = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vue-content-mapper-')));
		const open = () => {
			openProject({
				configFileName: path.join(workspace, 'tsconfig.json'),
				projectHandle: 'later-typescript-project',
				compilerOptions: {},
			});
			return transformVue({
				projectHandle: 'later-typescript-project',
				fileName: path.join(workspace, 'App.vue'),
				content: '<template><div /></template>\n',
			}).diagnostics?.map(({ messageText }) => messageText) ?? [];
		};
		try {
			// the folder exists, as the mapper is installed in it: Node.js looks for `typescript` there
			fs.mkdirSync(path.join(workspace, 'node_modules'));
			assert.equal(open().length, 1);
			closeProject('later-typescript-project');
			linkTypeScript(workspace);

			// a Node.js that keeps the manifest it did not find serves the project from the next process only
			const messages = open();
			assert.ok(
				messages.length === 0 || messages[0]!.includes('installed after the Vue content mapper started'),
				messages.join('\n'),
			);
		}
		finally {
			closeProject('later-typescript-project');
			fs.rmSync(workspace, { recursive: true, force: true });
		}
	});

	test('ignores the top-level vueCompilerOptions of the tsconfig', () => {
		const workspace = createWorkspace();
		const configFileName = path.join(workspace, 'tsconfig.json');
		fs.writeFileSync(
			configFileName,
			JSON.stringify({
				compilerOptions: { strict: true },
				vueCompilerOptions: { plugins: ['vue-test-plugin'] },
			}),
		);
		try {
			const opened = openProject({
				configFileName,
				projectHandle: 'tsconfig-plugin-project',
				compilerOptions: {},
				options: {},
			});
			closeProject('tsconfig-plugin-project');
			assert.ok(!opened.watchedFiles!.includes(pluginEntry(workspace)));
		}
		finally {
			fs.rmSync(workspace, { recursive: true, force: true });
		}
	});

	test('watches plugins declared in the mapper entry options', () => {
		const workspace = createWorkspace();
		const configFileName = path.join(workspace, 'tsconfig.json');
		fs.writeFileSync(configFileName, JSON.stringify({ compilerOptions: { strict: true } }));
		try {
			const opened = openProject({
				configFileName,
				projectHandle: 'mapper-plugin-project',
				compilerOptions: {},
				options: { plugins: ['vue-test-plugin'] },
			});
			closeProject('mapper-plugin-project');
			assert.ok(opened.watchedFiles!.includes(pluginEntry(workspace)));
		}
		finally {
			fs.rmSync(workspace, { recursive: true, force: true });
		}
	});

	test('generates the service script without the embedded code hooks of plugins', () => {
		const workspace = createWorkspace();
		const configFileName = path.join(workspace, 'tsconfig.json');
		fs.writeFileSync(configFileName, JSON.stringify({ compilerOptions: { strict: true } }));
		fs.writeFileSync(
			pluginEntry(workspace),
			`module.exports = {
	ir: {},
	getEmbeddedCodes: () => [{ id: 'script_ts', lang: 'ts' }],
	resolveEmbeddedCode(_fileName, _ir, embeddedFile) {
		embeddedFile.content.push('/* from vue-test-plugin */');
	},
};\n`,
		);
		try {
			openProject({
				configFileName,
				projectHandle: 'embedded-code-plugin-project',
				compilerOptions: {},
				options: { plugins: ['vue-test-plugin'] },
			});
			const result = transformVue({
				projectHandle: 'embedded-code-plugin-project',
				fileName: path.join(workspace, 'App.vue'),
				content: `<script setup lang="ts">const msg = '';</script>\n<template>{{ msg }}</template>\n`,
			});
			closeProject('embedded-code-plugin-project');
			assert.ok(result.text.includes('msg'));
			assert.ok(!result.text.includes('vue-test-plugin'));
		}
		finally {
			fs.rmSync(workspace, { recursive: true, force: true });
		}
	});

	test('reports an exception thrown by the codegen at the start of the file, with no other code', () => {
		const projectHandle = 'codegen-exception-project';
		openProject({
			configFileName: path.resolve(import.meta.dirname, '../../../test-workspace/tsc/_failed_#6456/tsconfig.json'),
			projectHandle,
			compilerOptions: {},
			// appends an element that the template does not write, so the codegen throws on not finding its tag
			options: { plugins: ['./plugin.cjs'] },
		});
		try {
			const result = transformVue({
				projectHandle,
				fileName: path.resolve(import.meta.dirname, 'CodegenException.vue'),
				content: `<template><div /></template>\n`,
			});
			assert.match(result.text, /^\n"\[Vue\] Failed to generate the virtual code: [^"]+" satisfies never;\n$/);
		}
		finally {
			closeProject(projectHandle);
		}
	});

	test('a codegen plugin whose hook throws contributes nothing, and the failure is reported at the start of the file', () => {
		const workspace = createWorkspace();
		const configFileName = path.join(workspace, 'tsconfig.json');
		fs.writeFileSync(configFileName, JSON.stringify({ compilerOptions: { strict: true } }));
		fs.writeFileSync(
			pluginEntry(workspace),
			`exports.codegen = () => ({ declarations() { throw new Error('declarations failed'); } });\n`,
		);
		try {
			openProject({
				configFileName,
				projectHandle: 'hook-exception-project',
				compilerOptions: {},
				options: { plugins: ['vue-test-plugin'] },
			});
			// again after a change that the sections of the code that threw do not read
			for (
				const content of [
					`<script setup lang="ts">const msg = '';</script>\n`,
					`<script setup lang="ts">const msg = '';</script>\n\n`,
				]
			) {
				const result = transformVue({
					projectHandle: 'hook-exception-project',
					fileName: path.join(workspace, 'App.vue'),
					content,
				});
				assert.ok(result.text.includes(`const msg = '';`));
				assert.ok(
					result.text.endsWith(`\n"[Vue] Failed to generate the virtual code: declarations failed" satisfies never;\n`),
				);
			}
		}
		finally {
			closeProject('hook-exception-project');
			fs.rmSync(workspace, { recursive: true, force: true });
		}
	});

	test('reports a failure in a JavaScript file, whose type errors may not show, as an error of the mapper', () => {
		const workspace = createWorkspace();
		const configFileName = path.join(workspace, 'tsconfig.json');
		fs.writeFileSync(configFileName, '{}');
		fs.writeFileSync(
			pluginEntry(workspace),
			`exports.codegen = () => ({ declarations() { throw new Error('declarations failed'); } });\n`,
		);
		try {
			openProject({
				configFileName,
				projectHandle: 'js-exception-project',
				compilerOptions: {},
				options: { plugins: ['vue-test-plugin'] },
			});
			const result = transformVue({
				projectHandle: 'js-exception-project',
				fileName: path.join(workspace, 'App.vue'),
				content: `<script setup>const msg = '';</script>\n`,
			});
			assert.strictEqual(result.extension, '.js');
			assert.ok(result.text.includes(`const msg = '';`));
			assert.ok(!result.text.includes('Failed to generate'));
			assert.deepStrictEqual(result.diagnostics, [{
				messageText: 'Failed to generate the virtual code: declarations failed',
				start: 0,
				length: 0,
				code: 6,
			}]);
		}
		finally {
			closeProject('js-exception-project');
			fs.rmSync(workspace, { recursive: true, force: true });
		}
	});

	test('gives codegen plugins the directory that the options of the project resolve from', () => {
		const workspace = createWorkspace();
		const app = path.join(workspace, 'app');
		fs.mkdirSync(app);
		fs.writeFileSync(path.join(app, 'tsconfig.json'), '{}');
		fs.writeFileSync(
			pluginEntry(workspace),
			`exports.codegen = (file, { projectDirectory }) => ({ declarations: () => [\`type ProjectDirectory = \${JSON.stringify(projectDirectory)};\`] });\n`,
		);
		const readDirectory = (projectHandle: string, configFileName: string) => {
			try {
				openProject({ configFileName, projectHandle, compilerOptions: {}, options: { plugins: ['vue-test-plugin'] } });
				const { text } = transformVue({
					projectHandle,
					fileName: path.join(app, 'App.vue'),
					content: `<script setup lang="ts"></script>\n`,
				});
				return JSON.parse(text.match(/type ProjectDirectory = (.*);/)![1]!);
			}
			finally {
				closeProject(projectHandle);
			}
		};
		const previousCwd = process.cwd();
		try {
			// the directory of the tsconfig, whatever the working directory is
			assert.strictEqual(readDirectory('project-directory', path.join(app, 'tsconfig.json')), app);
			// without a tsconfig, the working directory, which the plugins of the entry resolve from too
			process.chdir(workspace);
			assert.strictEqual(readDirectory('inferred-project-directory', ''), workspace);
		}
		finally {
			process.chdir(previousCwd);
			fs.rmSync(workspace, { recursive: true, force: true });
		}
	});

	test('reuses the transform result of a file whose content did not change', () => {
		const fileName = path.resolve(import.meta.dirname, 'Unchanged.vue');
		const content = `<script setup lang="ts">const msg = '';</script>\n<template>{{ msg }}</template>\n`;
		openProject({ configFileName: '', projectHandle: 'unchanged-project', compilerOptions: {} });
		const first = transformVue({ projectHandle: 'unchanged-project', fileName, content });
		const second = transformVue({ projectHandle: 'unchanged-project', fileName, content });
		const changed = transformVue({ projectHandle: 'unchanged-project', fileName, content: content + '\n' });
		closeProject('unchanged-project');
		assert.strictEqual(second, first);
		assert.notStrictEqual(changed, first);
	});

	test('transforms a changed file of an open project as a newly opened project does', () => {
		const fileName = path.resolve(import.meta.dirname, 'Changed.vue');
		const before = `<script setup lang="ts">const before = 1;</script>\n<template>{{ before }}</template>\n`;
		const after = `<script setup lang="ts">const after = '';</script>\n<template><div :title="after" /></template>\n`;

		openProject({ configFileName: '', projectHandle: 'changed-project', compilerOptions: {} });
		transformVue({ projectHandle: 'changed-project', fileName, content: before });
		const changed = transformVue({ projectHandle: 'changed-project', fileName, content: after });
		closeProject('changed-project');

		openProject({ configFileName: '', projectHandle: 'fresh-project', compilerOptions: {} });
		const fresh = transformVue({ projectHandle: 'fresh-project', fileName, content: after });
		closeProject('fresh-project');

		assert.ok(!changed.text.includes('before'));
		assert.deepStrictEqual(changed, fresh);
	});
});
