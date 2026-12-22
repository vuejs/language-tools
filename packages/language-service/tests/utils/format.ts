import {
	createLanguageService,
	type FormattingOptions,
	type LanguageServiceHost,
	type LanguageServicePlugin,
} from '@volar/language-service';
import { getDefaultCompilerOptions, type VueCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { URI } from 'vscode-uri';
import { createVueLanguagePlugin, createVueLanguageServicePlugins } from '../../index.js';
import { createTestEnvironment } from './environment.ts';
import { createTestHost } from './host.ts';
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
		host.set(fakeUri, content, languageId);
		const { document } = languageService.context.getScript(fakeUri)!;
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

function createPlugin(format: VueCompilerOptions['format']) {
	return createVueLanguagePlugin(loadTypeScript(), { ...getDefaultCompilerOptions(), format });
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
