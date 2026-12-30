import { createLanguageService } from '@volar/language-service';
import { resolveMapperOptions } from '@vue/content-mapper/lib/mapper/mapperOptions.js';
import { readFileIfExists } from '@vue/content-mapper/lib/options/readFileIfExists.js';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import * as path from 'node:path';
import { describe, mock, test } from 'node:test';
import { URI } from 'vscode-uri';
import { createVueLanguagePlugin } from '../lib/languagePlugin.js';
import { createTestEnvironment } from './utils/environment.ts';
import { createTestHost } from './utils/host.ts';

const directory = path.resolve(import.meta.dirname, '../../../test-workspace/content-mapper-pug');
const fileName = path.join(directory, 'Values.vue');
const { vueOptions } = resolveMapperOptions(readFileIfExists, path.join(directory, 'tsconfig.json'), {
	plugins: ['../../packages/language-plugin-pug'],
});
const plugin = createVueLanguagePlugin(loadTypeScript(), vueOptions);

/** The generated codes for `template`, and the text of the file that each of their mappings covers. */
function getCodes(template: string) {
	const content = `<template lang="pug">\n${template}\n</template>\n`;
	const uri = URI.file(fileName);
	const host = createTestHost(() => plugin);
	const { context } = createLanguageService(host, [], createTestEnvironment(() => ({})));
	host.set(uri, content);
	// a code whose generation fails is only logged, and missing
	const log = mock.method(console, 'error', () => {});
	const { documents } = context.getScript(uri)!;
	log.mock.restore();
	assert.deepStrictEqual(log.mock.calls.map(call => call.arguments), []);
	return [...documents.values()].filter(({ code }) => code).map(({ code, map }) => ({
		id: code!.id,
		text: code!.text,
		// throws for an invalid mapping, like one of a text to another text
		covered: map.segments.map(({ originalStart, originalEnd }) => content.slice(originalStart, originalEnd)),
	}));
}

// what pug, its lines or HTML write otherwise than the code that is read there
const parts = ['', ' ', 'b', `'`, '"', `\\'`, '&amp;', '\n', '\\\n', '\\\r\n'];
const values = parts.flatMap(first => parts.map(second => `a ${first}${second} c`));

describe('the mappings of the generated codes are valid for any value', () => {
	for (const name of [':a', ':a!', '@click', 'v-for', 'v-slot', 'style']) {
		for (const quote of ['"', `'`, '`']) {
			test(`${name}=${quote}…${quote}`, () => {
				const prefix = name === 'v-for' ? '(x, y) in ' : '';
				getCodes(values.map(value => `div(${name}=${quote}${prefix}${value}${quote})`).join('\n'));
			});
		}
	}
	// a line of text is not in the HTML with its indentation or its `| `
	for (const indent of ['  ', '  | ']) {
		test(`text after ${JSON.stringify(indent)}`, () => {
			const tag = indent.includes('|') ? 'p' : 'p.';
			getCodes(
				values.map(value => `${tag}\n${indent}x {{ ${value.replaceAll(/\r?\n/g, `$&${indent}`)} }} y`).join('\n'),
			);
		});
	}
});

test('a value over several lines maps the text around what pug reads otherwise', () => {
	const codes = getCodes([
		`div(:class="[ \\`,
		`  'a', \\`,
		`]" style="color: red; \\`,
		`  width: 1px")`,
	].join('\n'));
	const find = (id: string) => codes.find(code => code.id === id)!;
	assert.deepStrictEqual(find('template_inline_ts_0').covered, ['[ ', '\\', `\n  'a', `, '\\', '\n]']);
	assert.deepStrictEqual(find('template_inline_css').covered, ['color: red; ', '\\', '\n  width: 1px']);
});

test('an interpolation over several lines of text maps each line', () => {
	const lines = ['p.', '  {{ a', '  + b }}', 'p', '  | {{ a', '  |   + b', '  | }}'];
	const codes = getCodes(lines.join('\n')).filter(code => code.id.startsWith('template_inline_ts_'));
	assert.deepStrictEqual(codes.map(code => code.covered), [[' a\n', '+ b '], [' a\n', '  + b\n  ']]);
});
