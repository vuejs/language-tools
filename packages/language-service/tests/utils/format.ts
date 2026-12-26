import {
	createLanguage,
	createLanguageService,
	createUriMap,
	type FormattingOptions,
	type LanguagePlugin,
	type LanguageServicePlugin,
} from '@volar/language-service';
import { stringToSnapshot } from '@volar/language-service/lib/utils/common.js';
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
import { scriptFormatter } from './scriptFormatter.ts';

function createFormatter(
	languages: LanguagePlugin<URI>[],
	services: LanguageServicePlugin[],
) {
	let settings = {};

	const fakeUri = URI.parse('file:///dummy.txt');
	const env = createTestEnvironment(() => settings);
	const language = createLanguage(languages, createUriMap(false), () => {});
	const languageService = createLanguageService(language, services, env);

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
		const snapshot = stringToSnapshot(content);
		language.scripts.set(fakeUri, snapshot, languageId);
		const document = languageService.context.documents.get(fakeUri, languageId, snapshot);
		const edits = await languageService.getDocumentFormattingEdits(fakeUri, options, undefined, undefined);
		if (!edits?.length) {
			return content;
		}
		const text = document.getText();
		const sorted = edits
			.map(edit => ({ start: document.offsetAt(edit.range.start), end: document.offsetAt(edit.range.end), edit }))
			.sort((a, b) => a.start - b.start);
		let result = '';
		let lastOffset = 0;
		for (const { start, end, edit } of sorted) {
			result += text.slice(lastOffset, start) + edit.newText;
			lastOffset = end;
		}
		return result + text.slice(lastOffset);
	}
}

const { vueOptions } = resolveMapperOptions(
	readFileIfExists,
	path.resolve(import.meta.dirname, '../../../../test-workspace/content-mapper-pug/tsconfig.json'),
	{ plugins: ['../../packages/language-plugin-pug'] },
);

/** The plugin for the files of `languageId`, which a server chooses by the name of the file. */
function createPlugin(languageId: string, format: VueCompilerOptions['format']): LanguagePlugin<URI> {
	const plugin = createVueLanguagePlugin<URI>(
		loadTypeScript(),
		{ ...vueOptions, format },
		() => '',
	);
	return {
		...plugin,
		createVirtualCode: (uri, id, ...rest) =>
			id === languageId ? plugin.createVirtualCode!(uri, id, ...rest) : undefined,
	};
}
const languagePlugins = [
	createPlugin('vue', 'sfc'),
	createPlugin('markdown', 'vitepress'),
	createPlugin('html', 'petite-vue'),
];
const vueServicePLugins = createVueLanguageServicePlugins(undefined, scriptFormatter);
const formatter = createFormatter(languagePlugins, vueServicePLugins);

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
