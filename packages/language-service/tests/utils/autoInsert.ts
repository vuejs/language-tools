import { createLanguageService, type LanguageServiceHost, type LanguageServicePlugin } from '@volar/language-service';
import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { URI } from 'vscode-uri';
import { createVueLanguagePlugin, createVueLanguageServicePlugins } from '../../index.js';
import { createTestEnvironment } from './environment.ts';
import { createTestHost } from './host.ts';

export function createAutoInserter(
	getLanguagePlugin: LanguageServiceHost['getLanguagePlugin'],
	services: LanguageServicePlugin[],
) {
	let settings = {};

	const fakeUri = URI.parse('file:///dummy.txt');
	const env = createTestEnvironment(() => settings);
	const host = createTestHost(getLanguagePlugin);
	const languageService = createLanguageService(host, services, env);

	return {
		env,
		autoInsert,
		get settings() {
			return settings;
		},
		set settings(v) {
			settings = v;
		},
	};

	async function autoInsert(textWithCursor: string, insertedText: string, languageId: string, cursor = '|') {
		const cursorIndex = textWithCursor.indexOf(cursor);
		if (cursorIndex === -1) {
			throw new Error('Cursor marker not found in input text.');
		}
		const content = textWithCursor.slice(0, cursorIndex) + insertedText
			+ textWithCursor.slice(cursorIndex + cursor.length);
		host.set(fakeUri, content, languageId);
		const { document } = languageService.context.getScript(fakeUri)!;
		return await languageService.getAutoInsertSnippet(
			fakeUri,
			document.positionAt(cursorIndex + insertedText.length),
			{
				rangeOffset: cursorIndex,
				rangeLength: 0,
				text: insertedText,
			},
		);
	}
}

// util

const vuePlugin = createVueLanguagePlugin(loadTypeScript(), getDefaultCompilerOptions());
const vueServicePLugins = createVueLanguageServicePlugins();
const autoInserter = createAutoInserter(
	({ languageId }) => languageId === 'vue' ? vuePlugin : undefined,
	vueServicePLugins,
);

export function defineAutoInsertTest(options: {
	title: string;
	input: string;
	insertedText: string;
	output: string | undefined;
	languageId: string;
	cursor?: string;
}) {
	describe(`auto insert: ${options.title}`, () => {
		it(`auto insert`, async () => {
			const snippet = await autoInserter.autoInsert(
				options.input,
				options.insertedText,
				options.languageId,
				options.cursor,
			);
			assert.strictEqual(snippet, options.output);
		});
	});
}
