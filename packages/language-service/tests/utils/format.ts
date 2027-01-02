import {
	createLanguageService,
	type FormattingOptions,
	type LanguageServiceHost,
	type LanguageServicePlugin,
} from '@volar/language-service';
import type { VueCompilerOptions } from '@vue/content-mapper';
import { resolveMapperOptions } from '@vue/content-mapper/lib/mapper/mapperOptions.js';
import { readFileIfExists } from '@vue/content-mapper/lib/options/readFileIfExists.js';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { URI } from 'vscode-uri';
import { createVueLanguagePlugin, createVueLanguageServicePlugins } from '../../index.js';
import { createTestEnvironment } from './environment.ts';
import { applyEdits, createTestHost } from './host.ts';
import { scriptFormatter } from './scriptFormatter.ts';

function createFormatter(
	getLanguagePlugin: LanguageServiceHost['getLanguagePlugin'],
	services: LanguageServicePlugin[],
) {
	let settings = {};

	const fakeUri = URI.parse('file:///dummy.txt');
	const env = createTestEnvironment(() => settings);
	const host = createTestHost(getLanguagePlugin);
	const languageService = createLanguageService(host, services, env);

	return {
		format,
		get settings() {
			return settings;
		},
		set settings(v) {
			settings = v;
		},
	};

	async function format(content: string, languageId: string, options: FormattingOptions): Promise<string> {
		const document = host.set(fakeUri, content, languageId);
		const edits = await languageService.getDocumentFormattingEdits(fakeUri, options, undefined, undefined);
		return applyEdits(document, edits ?? []);
	}
}

const { vueOptions } = resolveMapperOptions(
	readFileIfExists,
	path.resolve(import.meta.dirname, '../../../../test-workspace/content-mapper-pug/tsconfig.json'),
	{ plugins: ['../../packages/language-plugin-pug'] },
);

function createPlugin(format: VueCompilerOptions['format']) {
	return createVueLanguagePlugin(loadTypeScript(), { ...vueOptions, format });
}
const languagePlugins: Record<string, ReturnType<typeof createPlugin>> = {
	vue: createPlugin('sfc'),
	markdown: createPlugin('vitepress'),
	html: createPlugin('petite-vue'),
};
const vueServicePLugins = createVueLanguageServicePlugins(undefined, scriptFormatter);
const formatter = createFormatter(({ languageId }) => languagePlugins[languageId], vueServicePLugins);

export function defineFormatTest(options: {
	title: string;
	input: string;
	output?: string;
	languageId: string;
	settings?: any;
}) {
	describe(`format: ${options.title}`, () => {
		it('format', async () => {
			formatter.settings = options.settings ?? {};

			const formatted = await formatter.format(
				options.input,
				options.languageId,
				{ insertSpaces: false, tabSize: 4 },
			);

			assert.strictEqual(formatted.replace(/\r\n/g, '\n'), (options.output ?? options.input).replace(/\r\n/g, '\n'));
		});
	});
}
