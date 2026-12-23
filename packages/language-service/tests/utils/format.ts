import * as kit from '@volar/kit';
import { createVueLanguagePlugin, getDefaultCompilerOptions } from '@vue/language-core';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as ts from 'typescript';
import { createVueLanguageServicePlugins } from '../../index.js';

const resolvedVueOptions = getDefaultCompilerOptions();
const vueLanguagePlugin = createVueLanguagePlugin(
	ts,
	{},
	resolvedVueOptions,
);
const vueServicePLugins = createVueLanguageServicePlugins(ts);
const formatter = kit.createFormatter([vueLanguagePlugin], vueServicePLugins);

export function defineFormatTest(options: {
	title: string;
	input: string;
	output?: string;
	languageId: string;
	settings?: any;
	insertFinalNewline?: boolean;
}) {
	describe(`format: ${options.title}`, () => {
		it(`format`, async () => {
			formatter.settings = options.settings ?? {};

			const formatted = await formatter.format(
				options.input,
				options.languageId,
				{ insertSpaces: false, tabSize: 4, insertFinalNewline: options.insertFinalNewline },
			);

			assert.strictEqual(formatted.replace(/\r\n/g, '\n'), (options.output ?? options.input).replace(/\r\n/g, '\n'));
		});
	});
}
