import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import { createSourceScript, createVueLanguagePlugin, getDefaultCompilerOptions, tsCodegen } from '../index.js';

/** The class names that `attribute` refers to, and where it writes them. */
function getClassReferences(attribute: string) {
	const start = '<template><div ';
	const root = createSourceScript([createVueLanguagePlugin(ts, {}, getDefaultCompilerOptions())], {
		id: '/Comp.vue',
		fileName: '/Comp.vue',
		snapshot: ts.ScriptSnapshot.fromString(`${start}${attribute}></div></template>`),
	})!.generated!.root;
	const { scopedClassReferences } = tsCodegen.get((root as any).ir)!.getGeneratedTemplate()!;
	// the offsets of the references are those in the content of the template
	return scopedClassReferences.map(([name, offset]) => [name, offset - '<div '.length]);
}

test('the class names of a `class` are what HTML whitespace separates', () => {
	for (const whitespace of [' ', '\t', '\n', '\f', '\r', '\r\n', '\n\t ']) {
		for (const [before, after] of [['class="', '"'], [':class="`', '`"']] as const) {
			assert.deepStrictEqual(
				getClassReferences(`${before}one${whitespace}two${after}`),
				[['one', before.length], ['two', before.length + 'one'.length + whitespace.length]],
			);
		}
	}
	assert.deepStrictEqual(getClassReferences('class="a\u00A0b"'), [['a\u00A0b', 'class="'.length]]);
});

test('a class name in a literal is where it is written after an escape', () => {
	const attribute = `:class="['a b-[\\'c\\'] d']"`;
	assert.deepStrictEqual(getClassReferences(attribute), [
		['a', attribute.indexOf('a b')],
		[`b-[\\'c\\']`, attribute.indexOf('b-')],
		['d', attribute.indexOf(' d') + 1],
	]);
});

test('a class name in a binding is where it is written after a character reference', () => {
	const attribute = `:class="{ a: 1 &gt; 0, foo, bar: true, 'baz': true }"`;
	assert.deepStrictEqual(
		getClassReferences(attribute).sort(([a], [b]) => String(a).localeCompare(String(b))),
		['a', 'bar', 'baz', 'foo'].map(name => [name, attribute.indexOf(name, attribute.indexOf('{'))]),
	);
});
