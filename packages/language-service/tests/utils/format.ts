import * as kit from '@volar/kit';
import { createVueLanguagePlugin, getDefaultCompilerOptions } from '@vue/language-core';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as ts from 'typescript';
import type { URI } from 'vscode-uri';
import { createVueLanguageServicePlugins } from '../../index.js';

const vueCompilerOptions = getDefaultCompilerOptions();
vueCompilerOptions.environment = 'languageservice';
const vueLanguagePlugin = createVueLanguagePlugin<URI>(
	ts,
	{},
	vueCompilerOptions,
	() => '',
);
const vueServicePLugins = createVueLanguageServicePlugins(ts);
const formatter = kit.createFormatter([vueLanguagePlugin], vueServicePLugins);

export function defineFormatTest(options: {
	title: string;
	input: string;
	output?: string;
	languageId: string;
	settings?: any;
}) {
	describe(`format: ${options.title}`, () => {
		it(`format`, async () => {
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
