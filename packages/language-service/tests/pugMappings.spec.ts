import { createLanguage, forEachEmbeddedCode } from '@volar/language-service';
import { stringToSnapshot } from '@volar/language-service/lib/utils/common.js';
import { resolveMapperOptions } from '@vue/content-mapper/lib/mapper/mapperOptions.js';
import { readFileIfExists } from '@vue/content-mapper/lib/options/readFileIfExists.js';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import * as path from 'node:path';
import { describe, mock, test } from 'node:test';
import { createVueLanguagePlugin } from '../lib/languagePlugin.js';

const directory = path.resolve(import.meta.dirname, '../../../test-workspace/content-mapper-pug');
const fileName = path.join(directory, 'Values.vue');
const { vueOptions } = resolveMapperOptions(readFileIfExists, path.join(directory, 'tsconfig.json'), {
	plugins: ['../../packages/language-plugin-pug'],
});

/** The generated codes for `template`, and the text of the file that each of their mappings covers. */
function getCodes(template: string) {
	const content = `<template lang="pug">\n${template}\n</template>\n`;
	const scripts = new Map();
	const language = createLanguage<string>(
		[createVueLanguagePlugin<string>(loadTypeScript(), vueOptions, id => id)],
		scripts,
		() => {},
	);
	// a code whose generation fails is only logged, and missing
	const log = mock.method(console, 'error', () => {});
	const script = language.scripts.set(fileName, stringToSnapshot(content), 'vue')!;
	const codes = [...forEachEmbeddedCode(script.generated!.root)];
	log.mock.restore();
	assert.deepStrictEqual(log.mock.calls.map(call => call.arguments), []);
	return codes.map(code => ({
		id: code.id,
		text: code.snapshot.getText(0, code.snapshot.getLength()),
		// throws for an invalid mapping, like one of a text to another text
		covered: language.maps.get(code).segments
			.map(({ originalStart, originalEnd }) => content.slice(originalStart, originalEnd)),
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
