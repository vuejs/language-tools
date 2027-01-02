import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getCommentOptionWarnings } from '../index.js';
import { createSource } from './utils.ts';

const block = '<template><div /></template>\n';

function warningsOf(comment: string) {
	const source = block + comment + '\n' + block;
	const { ir } = createSource('/Comp.vue', source);
	return getCommentOptionWarnings(ir.comments)
		.map(({ start, end, message }) => ({ place: source.slice(start, end), message }));
}

for (
	const [comment, place, message] of [
		// a value that the option does not take
		['<!-- @vapor "yes" -->', '@vapor "yes"', `Option 'vapor' requires a boolean.`],
		['<!--@dataAttributes ["data-*", 1]-->', '@dataAttributes ["data-*", 1]', 'entries require a glob pattern'],
		['<!--\n  @macros { "defineProp": [] }\n-->', '@macros { "defineProp": [] }', `'defineProp' is not a macro.`],
		// a value that is no JSON
		['<!-- @vapor yes -->', '@vapor yes', 'requires a value in JSON, on one line: `yes` is not.'],
		['<!-- @resolveStyleClassNames scoped -->', '@resolveStyleClassNames scoped', '`scoped` is not.'],
		['<!-- @vModelPropName {\n  "a": "b"\n} -->', '@vModelPropName {', '`{` is not.'],
		// an option that a comment does not set
		['<!-- @target 3.3 -->', '@target 3.3', `A comment does not set the option 'target'.`],
		['<!-- @plugins ["a"] -->', '@plugins ["a"]', `A comment does not set the option 'plugins'.`],
		['<!-- @languageFeatures false -->', '@languageFeatures false', `does not set the option 'languageFeatures'.`],
		// a misspelled option
		['<!-- @strictCsModules true -->', '@strictCsModules true', `Did you mean 'strictCssModules'?`],
		['<!-- @strict-css-modules true -->', '@strict-css-modules true', `Did you mean 'strictCssModules'?`],
		['<!-- @Vapor true -->', '@Vapor true', `Did you mean 'vapor'?`],
		// an option of v3
		['<!-- @strictTemplates true -->', '@strictTemplates true', `Option 'strictTemplates' was removed in v4.`],
		[
			'<!-- @experimentalModelPropName { "": { "a": true }, "value": { "b": true } } -->',
			'@experimentalModelPropName { "": { "a": true }, "value": { "b": true } }',
			'{"a":false,"b":"value"}.',
		],
	] as const
) {
	test(`warns about ${JSON.stringify(comment)}`, () => {
		const warnings = warningsOf(comment);
		assert.deepStrictEqual(warnings.map(warning => warning.place), [place]);
		assert.ok(warnings[0]!.message.includes(message), warnings[0]!.message);
		assert.ok(!warnings[0]!.message.includes('TypeScript 7 drops'), warnings[0]!.message);
	});
}

// comments of public repositories, and of tools that read them
for (
	const comment of [
		'<!-- @vapor true -->',
		'<!-- @resolveStyleClassNames "scoped" -->',
		'<!-- @format -->',
		'<!--\n  @format\n  Copyright\n-->',
		'<!-- @prettier-ignore -->',
		'<!-- @ts-nocheck @ts-ignore -->',
		'<!-- @ts-ignore -->',
		'<!-- @vue-ignore @click is not a property of DialogOverlay -->',
		'<!-- @vue-expect-error 2 -->',
		'<!-- @vue-generic {string} -->',
		'<!-- @slot default -->',
		'<!-- @license MIT, https://opensource.org/license/mit -->',
		'<!-- @author sjlei -->',
		'<!-- @version 3 -->',
		'<!-- @version 1.5.0 -->',
		'<!-- @since 3.4 -->',
		'<!-- @deprecated true -->',
		'<!-- @description a checkbox control bound with `v-model`. -->',
		'<!-- @target the native element -->',
		'<!-- mail@lib.dev 1 -->',
	]
) {
	test(`says nothing about ${JSON.stringify(comment)}`, () => {
		assert.deepStrictEqual(warningsOf(comment), []);
	});
}
