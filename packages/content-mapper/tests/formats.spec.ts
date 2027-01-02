import * as CompilerDOM from '@vue/compiler-dom';
import { parse as parseSFC } from '@vue/compiler-sfc';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { petiteVueParser } from '../lib/formats/petiteVue.js';
import { sfcParser } from '../lib/formats/sfc.js';
import { vitePressParser } from '../lib/formats/vitepress.js';
import type { VueFormatBlock } from '../lib/types.js';

function tags(content: string, block: VueFormatBlock | undefined) {
	assert.strictEqual(content.slice(block!.offset, block!.offset + block!.content.length), block!.content);
	return [
		content.slice(block!.element!.start, block!.offset),
		block!.content,
		content.slice(block!.offset + block!.content.length, block!.element!.end),
	];
}

/** The template of a page is the text of the file, but for its blanks: in order, apart, and blank. */
function assertBlanks(source: string, { content, blanks }: VueFormatBlock) {
	let expected = '';
	for (const { start, end } of blanks!) {
		assert.ok(expected.length <= start && start < end);
		expected += source.slice(expected.length, start) + ' '.repeat(end - start);
	}
	assert.strictEqual(content, expected + source.slice(expected.length));
}

test('reads the blocks of an SFC at the offsets of the file', () => {
	const content = `<!-- @vue-ignore -->\n<script lang="ts">export {};</script>\n`
		+ `<script setup lang="ts" generic="T">const a = 1;</script>\n`
		+ `<template><div/></template>\n<style module="m" scoped>.a {}</style>\n<i18n>{}</i18n>\n`;
	const sfc = sfcParser.parse('/a.vue', content)!;

	assert.deepStrictEqual(sfc.comments, [{ content: ' @vue-ignore ', offset: '<!--'.length }]);
	assert.deepStrictEqual(tags(content, sfc.template), ['<template>', '<div/>', '</template>']);
	assert.deepStrictEqual(tags(content, sfc.script), ['<script lang="ts">', 'export {};', '</script>']);
	assert.deepStrictEqual(tags(content, sfc.scriptSetup), [
		'<script setup lang="ts" generic="T">',
		'const a = 1;',
		'</script>',
	]);
	assert.deepStrictEqual(tags(content, sfc.styles[0]), ['<style module="m" scoped>', '.a {}', '</style>']);
	assert.deepStrictEqual(tags(content, sfc.customBlocks[0]), ['<i18n>', '{}', '</i18n>']);
	assert.deepStrictEqual(sfc.scriptSetup!.generic, { text: 'T', offset: content.indexOf('T">') });
	assert.partialDeepStrictEqual(sfc.styles[0], { module: { text: 'm', offset: content.indexOf('m"') }, scoped: true });
	assert.strictEqual(sfc.customBlocks[0]!.type, 'i18n');
	assert.strictEqual(sfc.vapor, false);
});

test('reads the file that a script is in', () => {
	const content = `<script lang="ts" src="./a.ts"></script>\n<script setup></script>\n`;
	const sfc = sfcParser.parse('/a.vue', content)!;

	assert.deepStrictEqual(tags(content, sfc.script), ['<script lang="ts" src="./a.ts">', '', '</script>']);
	assert.deepStrictEqual(sfc.script!.src, { text: './a.ts', offset: content.indexOf('./a.ts') });
	assert.deepStrictEqual(sfc.errors, []);
});

test('reads no script from a file beside <script setup>, which Vue refuses, and reports the attribute', () => {
	for (
		const [content, script, ...reported] of [
			['<script src="./a.js"></script><script setup>a;</script>', undefined, 'src="./a.js"'],
			['<script setup vapor></script><script src=./a.js></script>', undefined, 'src=./a.js'],
			// the code is that of the `<script>` once the attribute is removed
			['<script src="./a.js">b;</script><script setup>a;</script>', 'b;', 'src="./a.js"'],
			['<script setup src="./a.js"></script>', undefined, 'src="./a.js"'],
			['<script setup src="./a.js"></script><script src="./b.js"></script>', undefined, 'src="./a.js"', 'src="./b.js"'],
			['<script src="">b;</script><script setup>a;</script>', 'b;'],
			['<script src></script><script setup src>a;</script>', ''],
		] as const
	) {
		const sfc = sfcParser.parse('/a.vue', content)!;
		assert.deepStrictEqual([sfc.script?.content, sfc.script?.src], [script, undefined], content);
		assert.ok(sfc.scriptSetup, content);
		assert.deepStrictEqual(
			sfc.errors.map(({ loc }) => content.slice(loc!.start.offset, loc!.end.offset)),
			reported,
			content,
		);
		if (!content.includes('vapor')) {
			assert.deepStrictEqual(
				sfc.errors.map(({ message }) => message),
				parseSFC(content, { sourceMap: false }).errors.map(({ message }) => message),
				content,
			);
		}
	}
});

test('reads an empty block at the end of its start tag, whatever its attributes hold', () => {
	const content = `<script setup lang="ts" data-x="</"></script>`;
	const sfc = sfcParser.parse('/a.vue', content)!;

	assert.deepStrictEqual(tags(content, sfc.scriptSetup), ['<script setup lang="ts" data-x="</">', '', '</script>']);
});

test('reads the content of a block that the file ends in up to the end of the file', () => {
	const content = `<template>\n<div>{{ a }}</div>\n`;
	const sfc = sfcParser.parse('/a.vue', content)!;

	assert.deepStrictEqual(tags(content, sfc.template), ['<template>', '\n<div>{{ a }}</div>\n', '']);
});

for (
	const [content, vapor] of [
		['<script setup vapor></script>', true],
		['<script vapor></script>', true],
		['<template vapor></template>', true],
		['<script vapor></script><script setup></script>', true],
		['<script setup></script><script setup vapor></script>', true],
		['<script vapor="false"></script>', true],
		// of these, Vue reads the attribute only of a block that it drops as it is empty
		['<style vapor></style>', true],
		['<style vapor>a {}</style><i18n vapor>{}</i18n>', false],
	] as const
) {
	test(`reads whether the SFC ${content} is a Vapor component`, () => {
		assert.strictEqual(sfcParser.parse('/a.vue', content)!.vapor, vapor);
	});
}

const a = '<script>const a = 1;</script>';
for (
	const content of [
		`${a}<script setup></script>`,
		`${a}<script setup/>`,
		`${a}<script setup> \n\t\r\n\u00a0\ufeff</script>`,
		`${a}<script setup>// comment</script>`,
		`${a}<script setup>/**/</script>`,
		`${a}<script setup><!-- --></script>`,
		`${a}<script setup generic="T"></script>`,
		`<script lang="ts"></script><script setup>a;</script>`,
		`<script> </script>${a}`,
		`<script setup> </script>${a}<script setup>a;</script>`,
		`<script src="./a.js"></script><script setup></script>`,
		`<script src></script><script setup></script>`,
		`<script src="./a.js"></script><script setup>a;</script>`,
		`<script src=""></script><script setup>a;</script>`,
		`<script src></script><script setup>a;</script>`,
	]
) {
	test(`reads the scripts of the SFC ${JSON.stringify(content)} that @vue/compiler-sfc does`, () => {
		const { script, scriptSetup } = parseSFC(content, { sourceMap: false }).descriptor;
		const sfc = sfcParser.parse('/a.vue', content)!;

		assert.ok(script || scriptSetup);
		assert.deepStrictEqual([sfc.script?.content, sfc.scriptSetup?.content], [script?.content, scriptSetup?.content]);
		// each script of the file is read or dropped
		assert.strictEqual(
			[sfc.script, sfc.scriptSetup, ...sfc.droppedScripts!].filter(block => block).length,
			content.match(/<script/g)!.length,
		);
	});
}

test('reads an empty script as the one of an SFC that has no other', () => {
	for (
		const [content, script, scriptSetup] of [
			['<script> </script>', ' ', undefined],
			['<script setup> </script>', undefined, ' '],
			['<script>\n</script><script setup> </script>', undefined, ' '],
			// a Vapor component has to have a `<script setup>` beside `<script>`: Vue 3.6 keeps the empty one
			['<script>a;</script><script setup vapor> </script>', 'a;', ' '],
			['<template vapor></template><script>a;</script><script setup> </script>', 'a;', ' '],
		] as const
	) {
		const sfc = sfcParser.parse('/a.vue', content)!;
		assert.deepStrictEqual([sfc.script?.content, sfc.scriptSetup?.content], [script, scriptSetup], content);
	}
});

test('parses an SFC again on an edit that fills or empties a block', () => {
	const content = `${a}<script setup>\n</script><style module>\n</style>`;
	const sfc = sfcParser.parse('/a.vue', content)!;
	const setup = content.indexOf('\n</script>');
	const style = content.indexOf('\n</style>');
	const code = content.indexOf('const');

	assert.strictEqual(sfcParser.update!(sfc, { start: setup, end: setup, newText: 'a' }), undefined);
	assert.strictEqual(sfcParser.update!(sfc, { start: style, end: style, newText: 'a{}' }), undefined);
	assert.strictEqual(
		sfcParser.update!(sfc, { start: code, end: code + 'const a = 1;'.length, newText: '' }),
		undefined,
	);
	// another edit moves the block that is dropped
	assert.deepStrictEqual(
		sfcParser.update!(sfc, { start: code, end: code, newText: '// b\n' }),
		sfcParser.parse('/a.vue', content.slice(0, code) + '// b\n' + content.slice(code)),
	);
});

test('reads no Vapor component in a petite-vue page', () => {
	assert.strictEqual(petiteVueParser.parse('/a.html', '<script vapor></script>')!.vapor, undefined);
});

test('updates the blocks that an edit changes and keeps the others', () => {
	const content = `<template><div/></template>\n<script setup generic="T">const a = 1;</script>\n`
		+ `<style src="./a.css"></style>\n`;
	const sfc = sfcParser.parse('/a.vue', content)!;
	const snapshot = structuredClone(sfc);
	const start = content.indexOf('1;');
	const updated = sfcParser.update!(sfc, { start, end: start + 1, newText: '123' })!;
	const newContent = content.slice(0, start) + '123' + content.slice(start + 1);

	assert.deepStrictEqual(updated, sfcParser.parse('/a.vue', newContent));
	assert.deepStrictEqual(sfc, snapshot);
	assert.strictEqual(updated.template, sfc.template);
	assert.notStrictEqual(updated.scriptSetup, sfc.scriptSetup);
	assert.notStrictEqual(updated.styles[0], sfc.styles[0]);
	assert.strictEqual(sfcParser.update!(sfc, { start, end: start + 1, newText: '1' }), sfc);
});

test('leaves the errors in the content of the template of an SFC to the template compiler', () => {
	const content = `<template><div></template>\n<style>`;
	const errors = sfcParser.parse('/a.vue', content)!.errors;

	assert.deepStrictEqual(errors.map(error => [error.code, error.loc!.start.offset]), [
		[CompilerDOM.ErrorCodes.X_MISSING_END_TAG, content.indexOf('<style>')],
	]);
});

// @vue/compiler-dom throws on some directive names (`v-.a`) instead of reporting an error
test('reads an exception of the parser as an error of the SFC', () => {
	const content = `<script setup lang="ts">\nconst a = 1;\n</script>\n<template><div v-.a="a" /></template>\n`;
	const sfc = sfcParser.parse('/a.vue', content)!;

	assert.ok(sfc.errors.length);
	assert.strictEqual(sfc.scriptSetup, undefined);
});

test('parses an SFC again on the edit after a parse with errors, those in the template included', () => {
	const content = `<template><div></template>\n<script setup>const a = 1;</script>\n`;
	const sfc = sfcParser.parse('/a.vue', content)!;
	const start = content.indexOf('1;');

	assert.deepStrictEqual(sfc.errors, []);
	assert.strictEqual(sfcParser.update!(sfc, { start, end: start + 1, newText: '2' }), undefined);
});

test('reads the first of repeated SFC blocks, as Vue does, and reports the others', () => {
	const content = [
		`<template>first</template>`,
		`<template lang="pug">second</template>`,
		`<script>export const a = 1;</script>`,
		`<script setup>const b = 1;</script>`,
		`<script setup> </script>`,
		`<script>export const c = 1;</script>`,
		`<script setup lang="ts">const d = 1;</script>`,
	].join('\n');
	const sfc = sfcParser.parse('/a.vue', content)!;

	assert.strictEqual(sfc.template?.content, 'first');
	assert.strictEqual(sfc.script?.content, 'export const a = 1;');
	assert.strictEqual(sfc.scriptSetup?.content, 'const b = 1;');
	assert.deepStrictEqual(
		sfc.errors.map(({ message, loc }) => [message, content.slice(loc!.start.offset, loc!.end.offset)]),
		[
			['Single file component can contain only one <template> element', '<template lang="pug">'],
			['Single file component can contain only one <script> element', '<script>'],
			['Single file component can contain only one <script setup> element', '<script setup lang="ts">'],
		],
	);
	assert.strictEqual(sfc.errors[1]!.loc!.start.offset, content.lastIndexOf('<script>'));
});

test('reads a VitePress file as a template over the file and its blocks at the offsets of the file', () => {
	const content =
		`# {{ title }}\n\n<script setup lang="ts">\nconst title = 1;\n</script>\n\n<style scoped>a {}</style>\n`;
	const sfc = vitePressParser.parse('/a.md', content)!;

	assert.partialDeepStrictEqual(sfc.template, { offset: 0 });
	assert.strictEqual(sfc.template!.element, undefined);
	assert.strictEqual(sfc.template!.content.length, content.length);
	assert.strictEqual(sfc.template!.content.slice(0, 13), '  {{ title }}');
	assert.ok(!sfc.template!.content.includes('const title'));
	assertBlanks(content, sfc.template!);
	assert.deepStrictEqual(tags(content, sfc.scriptSetup), [
		'<script setup lang="ts">',
		'\nconst title = 1;\n',
		'</script>',
	]);
	assert.deepStrictEqual(tags(content, sfc.styles[0]), ['<style scoped>', 'a {}', '</style>']);
	assert.strictEqual(sfc.styles[0]!.scoped, true);
});

test('says which parts of a VitePress page are blanks in its template', () => {
	const content = `---\ntitle: a\n---\n\`a\` and <a:b> <p>{{ $$b$$ }}</p>\n\`\`\`ts\nc\n\`\`\`\n<<< ./d.ts\n`
		+ `<script setup>\nconst e = \`e\` + "\`\`\`" + e + "\`\`\`";\n</script>\n<style></style>\n`;
	const template = vitePressParser.parse('/a.md', content)!.template!;

	assertBlanks(content, template);
	assert.strictEqual(template.content.replace(/\s+/g, ' '), ' `a` and a:b> <p>{{ $$b$$ }}</p> ');
});

/** The template of a page and its scripts, with each run of white space as one space. */
function readPage(content: string) {
	const sfc = vitePressParser.parse('/a.md', content)!;
	assertBlanks(content, sfc.template!);
	return [sfc.template, sfc.script, sfc.scriptSetup, ...sfc.styles]
		.filter(block => !!block)
		.map(block => block.content.replace(/\s+/g, ' ').trim());
}

test('reads the Markdown of a VitePress page as VitePress does', () => {
	const pages: Record<string, [page: string, ...blocks: string[]]> = {
		'a fence of tildes': ['~~~vue\n<script setup>\na\n</script>\n<p>{{ a }}</p>\n~~~\n{{ b }}\n', '{{ b }}'],
		'a fence that holds a shorter one': ['````md\n```\n{{ a }}\n```\n{{ b }}\n````\n{{ c }}\n', '{{ c }}'],
		'a fence that ends with the quote around it': ['> ```\n> {{ a }}\n\n{{ b }}\n', '{{ b }}'],
		'a fence that ends with the item around it': ['- a\n  ```\n  {{ b }}\n- {{ c }}\n', 'a {{ c }}'],
		'a fence in an item': ['10. a\n\n    ```\n    {{ b }}\n    ```\n    {{ c }}\n', 'a {{ c }}'],
		'a fence that holds the other kind': ['```\n~~~\n```\n{{ a }}\n~~~\n{{ b }}\n', '{{ a }}'],
		'a fence that is not closed': ['# {{ a }}\n\n```ts\n{{ b }}\n', '{{ a }}'],
		'a fence whose language ends in `-vue`': ['```js-vue{1}\n{{ a }} <b>\n```\n', '{{ a }} b>'],
		'a script in indented code': [
			'a\n\n    <script setup>\n    {{ b }}\n    </script>\n',
			'a script setup> {{ b }} /script>',
		],
		'a fence in indented code': ['a\n\n    ```\n\n{{ b }}\n\n    ```\n', 'a ``` {{ b }} ```'],
		'inline code': ['`<a>` ``{{ `b` }}`` <c :d="`e`" />\n', '` a>` ``{{ `b` }}`` <c :d="`e`" />'],
		'inline code at the start of a line that is no fence': ['```{{ a }}``` b\n{{ c }}\n', '```{{ a }}``` b {{ c }}'],
		'dollars in a text': ['costs $$ and {{ a }} and $$\n', 'costs $$ and {{ a }} and $$'],
		'dollars in several paragraphs': ['a $$\n\n{{ b }}\n\nc $$\n', 'a $$ {{ b }} c $$'],
		'a block of math': ['$$\n\\frac{{a}}{b}\n$$\n{{ c }}\n', '{{ c }}'],
		'math in one line': ['$$ {{ a }} $$\n{{ b }}\n', '{{ b }}'],
		'containers': [
			'::: tip {{ a }}\n{{ b }}\n:::\n:::: v-pre\n{{ c }}\n:::\n{{ d }}\n::::\n{{ e }}\n',
			'{{ a }} {{ b }} {{ e }}',
		],
		'links and images': ['[{{ a }}](./{{b}}) ![{{ c }}](d)\n\n[e]: {{f}}\n', '[{{ a }}'],
		'what looks like a tag': ['a <b and {{ c }} > d, \\<e>, Map<f, g>\n', 'a b and {{ c }} > d, \\ e>, Map f, g>'],
		'comparisons in an interpolation': ['{{ a <b && c> d }}\n', '{{ a <b && c> d }}'],
		'a tag in a quote': ['> <Foo\n>   :a="b" />\n', '<Foo :a="b" />'],
		'a table': ['| a |\n|---|\n| {{ b \\| c }} |\n', 'a {{ b | c }}'],
		'a comment that holds a fence and a script': [
			'<!--\n```\n<script setup>\n</script>\n-->\n{{ a }}\n\n```\n```\n',
			'<!-- ``` <script setup> </script> --> {{ a }}',
		],
		'a script and a style in a list': [
			'- a\n\n  <script setup>\n  const b = 1\n  </script>\n\n  <style>c {}</style>\n',
			'a',
			'const b = 1',
			'c {}',
		],
		'a script that the text names before it': [
			'The `<script>` of a page:\n\n<script setup>\na\n</script>\n{{ b }}\n',
			'The ` script>` of a page: {{ b }}',
			'a',
		],
		'a script that holds a fence': [
			'<script setup>\nconst a = `\n```\n`\n```\n`\n</script>\n{{ b }}\n',
			'{{ b }}',
			'const a = ` ``` ` ``` `',
		],
		'a script in an element': [
			'<div>\n<script setup>\na\n</script>\n</div>\n',
			'<div> <script setup> a </script> </div>',
		],
	};
	for (const name in pages) {
		const [page, ...blocks] = pages[name]!;
		assert.deepStrictEqual(readPage(page), blocks, name);
		assert.deepStrictEqual(readPage(page.replaceAll('\n', '\r\n')), blocks, `${name}, with CRLF`);
	}
});

// The editor completes in the tag, though it is text for Markdown until it is closed.
test('reads the tag that a text of a VitePress page ends in as HTML', () => {
	assert.deepStrictEqual(readPage('a <Foo :b="c"\n'), ['a <Foo :b="c"']);
	assert.deepStrictEqual(readPage('- a </Fo\n- <\n'), ['a </Fo <']);
});

test('reads the script of a VitePress page as written, with what is a code block of Markdown outside of it', () => {
	const script = '\nconst code = `\\`\\`\\`` + "```ts" + a + "```";\n';
	const content = `# Title\n<script setup lang="ts">${script}</script>\n`;

	assert.strictEqual(vitePressParser.parse('/a.md', content)!.scriptSetup!.content, script);
});

test('reads a petite-vue page as a template over the file and its blocks at the offsets of the file', () => {
	const content = `<div v-scope>{{ a }}</div>\n<script type="module">const a = 1;</script>\n<style></style>\n`;
	const sfc = petiteVueParser.parse('/a.html', content)!;

	assert.partialDeepStrictEqual(sfc.template, { offset: 0 });
	assert.strictEqual(sfc.template!.element, undefined);
	assert.strictEqual(sfc.template!.content.length, content.length);
	assertBlanks(content, sfc.template!);
	assert.deepStrictEqual(tags(content, sfc.scriptSetup), ['<script type="module">', 'const a = 1;', '</script>']);
	assert.deepStrictEqual(tags(content, sfc.styles[0]), ['<style>', '', '</style>']);
});

test('reads the blocks of a petite-vue page as the parser reads its elements', () => {
	const parse = (content: string) => petiteVueParser.parse('/a.html', content)!;

	assert.strictEqual(parse(`<script data-x="a>b">const x = 1</script>`).script?.content, 'const x = 1');
	assert.strictEqual(parse(`<script data-src="cdn">const x = 1</script>`).script?.content, 'const x = 1');
	assert.strictEqual(parse(`<!-- <script>const x = 1</script> -->`).script, undefined);
	assert.strictEqual(parse(`<script data-lang="coffee" type="module">const x = 1</script>`).scriptSetup?.lang, 'js');
	assert.strictEqual(parse(`<style data-lang="scss">a {}</style>`).styles[0]?.lang, 'css');
});
test('reads the scripts of a petite-vue page by their type, as a browser does', () => {
	const read = (content: string) => {
		const { script, scriptSetup, template, warnings } = petiteVueParser.parse('/a.html', content)!;
		assert.doesNotMatch(template!.content, /script/);
		return [script?.content, scriptSetup?.content, warnings!.length];
	};

	assert.deepStrictEqual(read('<script type=" Module ">a</script>'), [undefined, 'a', 0]);
	// the template reads the names of a classic script, which it does through a `<script setup>`
	for (const type of ['', ' type', ' type=""', ' type="text/javascript"', ' type=" Application/JavaScript "']) {
		assert.deepStrictEqual(read(`<script${type}>a</script>`), ['a', '', 0], type);
	}
	for (const type of ['application/json', 'importmap', 'text/x-template', 'text/javascript; charset=utf-8']) {
		assert.deepStrictEqual(
			read(`<script type="module">a</script><script type="${type}">{ b }</script>`),
			[undefined, 'a', 0],
			type,
		);
	}
	assert.deepStrictEqual(
		read('<script type="module">a</script><template><p><script>b</script></p></template>'),
		[undefined, 'a', 0],
	);
	assert.deepStrictEqual(read('<script>a</script><script type="module">b</script>'), ['a', 'b', 0]);
});
test('says which scripts of a petite-vue page are not checked', () => {
	const content = '<script> </script>\n<script>a</script>\n<script>b</script>\n<script type="module">c</script>\n';
	const { script, scriptSetup, warnings } = petiteVueParser.parse('/a.html', content)!;

	assert.deepStrictEqual([script!.content, scriptSetup!.content], ['b', 'c']);
	assert.deepStrictEqual(
		warnings!.map(({ code, loc }) => [code, content.slice(loc!.start.offset, loc!.end.offset + 1)]),
		[['unchecked-script', '<script>a']],
	);
});
