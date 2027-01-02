import type { VirtualCode } from '@volar/language-service';
import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createVueLanguagePlugin } from '../lib/languagePlugin.js';

const fileName = '/project/src/Comp.vue';

function getEmbeddedCodes(content: string) {
	const plugin = createVueLanguagePlugin(loadTypeScript(), getDefaultCompilerOptions());
	return plugin.createVirtualCode(fileName, content).embeddedCodes;
}

function findCode(codes: readonly VirtualCode[] | undefined, id: string): VirtualCode | undefined {
	for (const code of codes ?? []) {
		if (code.id === id) {
			return code;
		}
		const found = findCode(code.embeddedCodes, id);
		if (found) {
			return found;
		}
	}
}

test('a pug template has a template document without any plugin', () => {
	const template = findCode(getEmbeddedCodes('<template lang="pug">\ndiv\n  span\n</template>\n'), 'template');
	assert.strictEqual(template?.languageId, 'jade');
	assert.strictEqual(template?.text, '\ndiv\n  span\n');
});

test('an indented pug template document is the template as written', () => {
	const startTag = '<template lang="pug">';
	const content = '\n  div\n    span\n';
	const template = findCode(getEmbeddedCodes(`${startTag}${content}</template>\n`), 'template');
	assert.strictEqual(template?.languageId, 'jade');
	assert.strictEqual(template?.text, content);
	// one mapping, with these properties among its own
	assert.strictEqual(template?.mappings.length, 1);
	assert.partialDeepStrictEqual(template!.mappings[0], {
		virtualStart: 0,
		virtualEnd: content.length,
		originalStart: startTag.length,
		originalEnd: startTag.length + content.length,
	});
});

test('an inline style is its value with the character references decoded', () => {
	const source = '<template><p style="font-family: &quot;Arial&quot;; color: red" /></template>\n';
	const css = findCode(getEmbeddedCodes(source), 'template_inline_css');
	assert.strictEqual(css?.text, 'x { font-family: "Arial"; color: red }\n');
	assert.deepStrictEqual(
		css!.mappings.map(({ originalStart, originalEnd }) => source.slice(originalStart, originalEnd)),
		['font-family: ', '&quot;', 'Arial', '&quot;', '; color: red'],
	);
});

test('an empty inline style is mapped, for the completion in it', () => {
	const source = '<template><p style="" /></template>\n';
	const css = findCode(getEmbeddedCodes(source), 'template_inline_css');
	const offset = source.indexOf('""') + 1;
	assert.deepStrictEqual(
		css!.mappings.map(({ originalStart, originalEnd }) => [originalStart, originalEnd]),
		[[offset, offset]],
	);
});
