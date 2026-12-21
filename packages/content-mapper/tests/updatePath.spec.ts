import * as CompilerDOM from '@vue/compiler-dom';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import { createContentMapper } from '../lib/mapper/contentMapper.js';
import { htmlTemplateCompiler } from '../lib/template/htmlTemplateCompiler.js';
import type { SourceSnapshot } from '../lib/types.js';
import { createSource, generateFromSource, repositoryRoot } from './utils.ts';

// The in-place update paths (`sfcParser.update`, `htmlTemplateCompiler.update`) against a fresh parse: for each edit, a
// source that took the edit through its change range has the IR and the generated code of a source made from the new
// text. The full run over the test workspace is a script outside the repository; this is a subset that runs in seconds.

interface Edit {
	start: number;
	end: number;
	newText: string;
}

function snapshot(text: string, change?: Edit): SourceSnapshot {
	return {
		getText: (start, end) => text.slice(start, end),
		getLength: () => text.length,
		getChangeRange: () =>
			change && { span: { start: change.start, length: change.end - change.start }, newLength: change.newText.length },
	};
}

/** Every field of `value`, keys sorted, functions left out. */
function canonical(value: unknown, ancestors: unknown[] = []): unknown {
	if (typeof value === 'symbol') {
		return String(value);
	}
	if (typeof value !== 'object' || value === null) {
		return typeof value === 'function' ? undefined : value;
	}
	if (ancestors.includes(value)) {
		return '[cycle]';
	}
	ancestors.push(value);
	let out: unknown;
	if (value instanceof Set) {
		out = [...value].map(item => String(canonical(item, ancestors))).sort();
	}
	else if (Array.isArray(value)) {
		out = value.map(item => canonical(item, ancestors));
	}
	else {
		const object: Record<string, unknown> = {};
		for (const key of Object.keys(value).sort()) {
			const field = canonical((value as Record<string, unknown>)[key], ancestors);
			if (field !== undefined) {
				object[key] = field;
			}
		}
		out = object;
	}
	ancestors.pop();
	return out;
}

function errors(list: readonly CompilerDOM.CompilerError[] | undefined) {
	return (list ?? []).map(error => ({ code: error.code, loc: canonical(error.loc) }));
}

function read(source: ReturnType<typeof createSource>) {
	const { ir } = source;
	const block = (value: object | undefined) => value && canonical({ ...value, ast: undefined });
	let generated;
	try {
		generated = generateFromSource(source);
	}
	catch (error) {
		generated = String(error);
	}
	return {
		comments: canonical(ir.comments),
		errors: errors(ir.errors),
		template: ir.template && {
			block: block({ ...ir.template, errors: undefined, warnings: undefined }),
			ast: canonical(ir.template.ast),
			errors: errors(ir.template.errors),
			warnings: errors(ir.template.warnings),
		},
		script: block(ir.script),
		scriptSetup: block(ir.scriptSetup),
		styles: ir.styles.map(block),
		customBlocks: ir.customBlocks.map(block),
		generated,
	};
}

/** Applies `edits` in turn with their change ranges, and compares the source after each with a fresh one. */
function assertSameAsFresh(base: string, edits: Edit[]) {
	const source = createSource('/Comp.vue', base);
	read(source);
	let text = base;
	for (const edit of edits) {
		text = text.slice(0, edit.start) + edit.newText + text.slice(edit.end);
		source.update(snapshot(text, edit));
		const fresh = createSource('/Comp.vue', text);
		assert.deepStrictEqual(read(source), read(fresh), JSON.stringify(text));
	}
}

function at(base: string, find: string, offset = 0) {
	const index = base.indexOf(find);
	assert.ok(index >= 0, find);
	return index + offset;
}

function counting<T>(run: () => T) {
	const update = htmlTemplateCompiler.update!;
	let hits = 0;
	htmlTemplateCompiler.update = (...args) => {
		const result = update(...args);
		if (result) {
			hits++;
		}
		return result;
	};
	try {
		run();
	}
	finally {
		htmlTemplateCompiler.update = update;
	}
	return hits;
}

const script =
	`<script setup lang="ts">\nconst a = 1, b = [1], c = { d: 1 };\nconst f = (x: number) => x;\n</script>\n`;

const sites = `<template>
	<div :class="a" @click="f(a)" v-show="a">{{ c.d }}</div>
	<p v-if="a > 0" :key="a">x</p>
	<p v-else-if="b.length" :key="b">y</p>
	<li v-for="(item, index) in b" :key="index" :title="item">{{ item + index }}</li>
	<input v-model="c.d" :[a]="b">
	<Comp v-slot="{ x }" v-focus="a">{{ x }}</Comp>
	<textarea>{{ a }}</textarea>
	<b>text {{ a }} more</b>
</template>
` + script;

/** Edits at the middle of each `find`: insertions that keep or end its token, a deletion, and edits of the whole. */
for (
	const find of [
		'c.d }}',
		'f(a)',
		'"a">{{',
		'a > 0',
		'b.length',
		':key="a"',
		':key="b"',
		'(item, index) in b',
		'index" :title',
		'item"',
		'item + index',
		'c.d"',
		'[a]',
		'{ x }',
		'v-focus="a"',
		'{{ a }}</t',
		'{{ a }} more',
	]
) {
	test(`takes an edit of \`${find}\` as a fresh parse does`, () => {
		const start = at(sites, find);
		const middle = start + Math.floor(find.length / 2);
		for (const newText of ['x', ' ', '\n', '"', '}}', '&amp;']) {
			assertSameAsFresh(sites, [{ start: middle, end: middle, newText }]);
		}
		assertSameAsFresh(sites, [{ start: middle, end: middle + 1, newText: '' }]);
		assertSameAsFresh(sites, [{ start, end: start + find.length, newText: '' }]);
		assertSameAsFresh(sites, [{ start: start + find.length, end: start + find.length, newText: 'x' }]);
	});
}

/** Types `typed` at `offset`, a character at a time, and deletes it again. */
function typing(offset: number, typed: string) {
	const edits: Edit[] = [];
	for (let i = 0; i < typed.length; i++) {
		edits.push({ start: offset + i, end: offset + i, newText: typed[i]! });
	}
	for (let i = typed.length - 1; i >= 0; i--) {
		edits.push({ start: offset + i, end: offset + i + 1, newText: '' });
	}
	return edits;
}

test('takes typing in an interpolation and in a directive value in place, as a fresh parse does', () => {
	const hits = counting(() => {
		assertSameAsFresh(sites, typing(at(sites, 'c.d }}', 3), '.toFixed()\n'));
		assertSameAsFresh(sites, typing(at(sites, 'f(a)', 4), ' + 1'));
		assertSameAsFresh(sites, typing(at(sites, 'item + index', 12), ' * 2'));
	});
	assert.strictEqual(hits, 2 * ('.toFixed()\n'.length + ' + 1'.length + ' * 2'.length));
});

test('takes a v-for in the template as no reason to parse an edit elsewhere again', () => {
	const base = `<template>\n<div v-for="Array in Array(3)">{{ Array }}</div>\n<p>{{ a }}</p>\n</template>\n` + script;
	const hits = counting(() =>
		assertSameAsFresh(base, [{ start: at(base, 'a }}', 1), end: at(base, 'a }}', 1), newText: 'b' }])
	);
	assert.strictEqual(hits, 1);
});

test('takes typing of a tag at the end of the template as a fresh parse does', () => {
	const base = `<template>\n<div>{{ a }}</div>\n</template>\n` + script;
	const offset = at(base, '</template>');
	const edits: Edit[] = [...'<span>x'].map((char, i) => ({ start: offset + i, end: offset + i, newText: char }));
	assertSameAsFresh(base, edits);
});

test('takes typing the end tag of a nested template as a fresh parse does', () => {
	const base = '<template>\n<template v-if="a">x</template>\n<div/>\n</template>\n<script setup>const a = 1</script>\n';
	const offset = at(base, '<div/>');
	assertSameAsFresh(base, [{ start: offset, end: offset, newText: '</template>' }]);
	assertSameAsFresh(base, [{ start: offset, end: offset, newText: '<!--' }]);
	assertSameAsFresh(base, [{ start: offset, end: offset, newText: '{{' }]);
});

test('takes an edit in an expression with an entity as a fresh parse does', () => {
	const base = '<template><div @click="a &amp;&amp; b()"></div></template>\n';
	const offset = at(base, 'b()');
	assertSameAsFresh(base, [{ start: offset, end: offset + 1, newText: 'c' }]);
});

test('takes an edit of a script, a style and a custom block as a fresh parse does', () => {
	const base = `<!-- @vapor true --><template><div/></template>\n${script}<!-- a --><style>\n.a {}\n</style>\n`
		+ `<i18n>{}</i18n><!-- b -->\n`;
	for (
		const [find, newText] of [['const a', '</script>'], ['const a', '</script'], ['.a {}', '</style >'], [
			'{}',
			'</i18n>',
		]]
	) {
		const offset = at(base, find!);
		assertSameAsFresh(base, [{ start: offset, end: offset, newText: newText! }]);
		assertSameAsFresh(base, [{ start: offset, end: offset, newText: 'x' }]);
	}
});

test('takes an edit of only the language of the template as a fresh parse does', () => {
	const base = `<template>{{ a }}</template>\n${script}`;
	const offset = at(base, '>{{ a');
	assertSameAsFresh(base, [
		{ start: offset, end: offset, newText: ' lang="unknown"' },
		{ start: offset, end: offset + ' lang="unknown"'.length, newText: '' },
	]);
});

test('keeps the options of a file when an edit moves the comment that sets them', () => {
	const base = `<template>{{ a }}</template>\n<!-- @jsxSlots true -->\n${script}`;
	const source = createSource('/Comp.vue', base);
	const options = source.analysis.getResolvedOptions();
	assert.strictEqual(options.jsxSlots, true);
	const start = at(base, '{{ a', 4);
	source.update(snapshot(base.slice(0, start) + 'b' + base.slice(start), { start, end: start, newText: 'b' }));
	assert.strictEqual(source.analysis.getResolvedOptions(), options);
});

test('moves an element with both `v-for` and a `v-if` or `v-else` once for an edit before it', () => {
	const base = `<template>\n<p>{{ a }}</p>\n<div v-if="b" v-for="c in d">{{ c }}</div>\n`
		+ `<Comp v-else v-for="e in f" :e="e" />\n</template>\n` + script;
	assert.strictEqual(counting(() => assertSameAsFresh(base, typing(at(base, '{{ a', 4), 'bc'))), 4);
});

test('takes typing in the samples of the test workspace as a fresh parse does', () => {
	const base = fs.readFileSync(path.join(repositoryRoot, 'test-workspace/tsc/#4699/HelloWorld.vue'), 'utf8');
	const offset = at(base, '{{ msg', 6);
	const edits: Edit[] = [...'.length'].map((char, i) => ({ start: offset + i, end: offset + i, newText: char }));
	assertSameAsFresh(base, edits);
});

test('takes typing through the content mapper in place, with the output of a fresh project', () => {
	const mapper = createContentMapper({ name: 'test' });
	const fileName = path.join(repositoryRoot, 'test-workspace/tsc/#4699/HelloWorld.vue');
	const base = fs.readFileSync(fileName, 'utf8');
	const offset = at(base, '{{ msg', 6);
	let fresh = 0;
	const transform = (projectHandle: string, content: string) =>
		JSON.stringify(mapper.transform({ projectHandle, fileName, content }));
	mapper.openProject({ projectHandle: 'typing', configFileName: '', compilerOptions: {} });
	transform('typing', base);
	let text = base;
	const hits = counting(() => {
		for (const [i, char] of [...'.length'].entries()) {
			text = text.slice(0, offset + i) + char + text.slice(offset + i);
			const typed = transform('typing', text);
			const projectHandle = `fresh${fresh++}`;
			mapper.openProject({ projectHandle, configFileName: '', compilerOptions: {} });
			assert.strictEqual(typed, transform(projectHandle, text));
			mapper.closeProject(projectHandle);
		}
	});
	assert.strictEqual(hits, '.length'.length);
});

test('the content mapper keeps the state of the 16 files that it transformed last, of all projects', () => {
	const mapper = createContentMapper({ name: 'test' });
	const transform = (i: number, text: string) =>
		mapper.transform({
			projectHandle: i % 2 ? 'odd' : 'even',
			fileName: `/${i}.vue`,
			content: `<template>{{ ${text} }}</template>`,
		});
	for (const projectHandle of ['odd', 'even']) {
		mapper.openProject({ projectHandle, configFileName: '', compilerOptions: {} });
	}
	for (let i = 0; i < 17; i++) {
		transform(i, 'a');
	}
	// a file without state is parsed, not updated in place, and then takes the place of the next one
	assert.strictEqual(counting(() => transform(0, 'ab')), 0);
	assert.strictEqual(counting(() => transform(0, 'abc')), 1);
	for (let i = 2; i < 17; i++) {
		assert.strictEqual(counting(() => transform(i, 'ab')), 1);
	}
	assert.strictEqual(counting(() => transform(1, 'ab')), 0);
});
