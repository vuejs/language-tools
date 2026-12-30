import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import { createVueLanguagePlugin, getDefaultCompilerOptions } from '../index.js';

const options = getDefaultCompilerOptions();
options.vitePressExtensions = ['.md'];
const plugin = createVueLanguagePlugin(ts, {}, options);

/** The interpolations of the template of a page, and its script. */
function readPage(lines: string[]) {
	const snapshot = ts.ScriptSnapshot.fromString(lines.join('\n'));
	const { ir } = plugin.createVirtualCode!('/page.md', 'markdown', snapshot, {} as never) as any;
	return {
		interpolations: ir.template.content.match(/(?<=\{\{ ).*?(?= \}\})/g) ?? [],
		script: ir.scriptSetup.content.trim(),
	};
}

for (
	const [name, lines, interpolations, script = ''] of [
		['a fence of `~`', ['~~~html', '{{ code }}', '~~~', '{{ text }}'], ['text']],
		['a fence in a longer fence', ['````md', '```', '{{ code }}', '```', '{{ code }}', '````', '{{ text }}'], ['text']],
		['a fence that holds the other kind', ['```', '~~~', '```', '{{ text }}', '~~~', '{{ code }}'], ['text']],
		['a line that starts with a code span', ['```{{ code }}``` a', '{{ text }}'], ['text']],
		['a fence that is still open', ['{{ text }}', '```', '{{ code }}'], ['text']],
		['a fence in an item', ['10. a', '', '    ```', '    {{ code }}', '    ```', '    {{ text }}'], ['text']],
		['an open fence in an item', ['- a', '  ```', '  {{ code }}', '- {{ text }}'], ['text']],
		['an open fence in a quote', ['> ```', '> {{ code }}', '', '{{ text }}'], ['text']],
		['code without a fence', ['a', '', '    ```', '', '{{ text }}', '', '    ```'], ['text']],
		['`$$` in a text', ['a $$ {{ text }} $$', '', 'b $$', '', '{{ text2 }}', '', 'c $$'], ['text', 'text2']],
		['math', ['$$', '\\frac{{ code }}{b}', '$$', '$$ {{ code }} $$', '{{ text }}'], ['text']],
		['a container `v-pre`', [':::: v-pre', '::: tip', '{{ code }}', ':::', '::::', '{{ text }}'], ['text']],
		[
			'a script in a fence',
			['~~~vue', '<script setup>', 'code', '</script>', '~~~', '<script setup>', 'page', '</script>'],
			[],
			'page',
		],
		[
			'a script that the text names before it',
			['The `<script>` of a page:', '', '<script setup>', 'page', '</script>', '{{ text }}'],
			['text'],
			'page',
		],
		[
			'a script in a comment',
			['<!--', '<script setup>', 'comment', '</script>', '', '```', '-->', '{{ text }}'],
			['text'],
		],
		[
			'a script that holds a fence',
			['<script setup>', 'const page = `', '```', '`', '```', '`', '</script>', '{{ text }}'],
			['text'],
			'const page = `\n```\n`\n```\n`',
		],
	] as [string, string[], string[], string?][]
) {
	test(`the template and the script of a VitePress page: ${name}`, () => {
		assert.deepStrictEqual(readPage(lines), { interpolations, script });
	});
}

test('the template of a VitePress page: autolinks, and text with a colon', () => {
	const snapshot = ts.ScriptSnapshot.fromString('<p><https://example.com> <ann@example.com></p> <b>{{h}}:{{m}}</b>');
	const { ir } = plugin.createVirtualCode!('/page.md', 'markdown', snapshot, {} as never) as any;
	assert.deepStrictEqual(ir.template.content.split(/ +/), ['<p>', '</p>', '<b>{{h}}:{{m}}</b>']);
});

test('the template of a VitePress page: a comment is not an autolink', () => {
	const page = '<!--@vue-ignore--><b :a="1" />';
	const { ir } = plugin.createVirtualCode!(
		'/page.md',
		'markdown',
		ts.ScriptSnapshot.fromString(page),
		{} as never,
	) as any;
	assert.strictEqual(ir.template.content, page);
});
