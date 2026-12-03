import type * as CompilerDOM from '@vue/compiler-dom';
import * as core from '@vue/language-core';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import pug from '../index.js';

function compile(source: string, options: CompilerDOM.CompilerOptions = {}) {
	const plugin = pug(
		{ modules: { '@vue/language-core': core } } as unknown as Parameters<typeof pug>[0],
	) as core.VueLanguagePluginReturn;
	const errors: CompilerDOM.CompilerError[] = [];
	const warnings: CompilerDOM.CompilerError[] = [];
	const result = plugin.compileSFCTemplate!('pug', source, {
		...options,
		onError: error => errors.push(error),
		onWarn: warning => warnings.push(warning),
	});
	return { ast: result!.ast as CompilerDOM.RootNode, errors, warnings };
}

describe('pug template compiler', () => {
	// #1767: the value of a class literal is `.foo`, its `.` in place of the opening quote
	it('gives a class literal the range of its name', () => {
		const source = `.foo\ndiv.bar`;
		const ranges = compile(source).ast.children.map(child => {
			const { loc } = ((child as CompilerDOM.ElementNode).props[0] as CompilerDOM.AttributeNode).value!;
			return [loc.start.offset, loc.end.offset];
		});
		assert.deepStrictEqual(ranges, [[0, 4], [8, 12]]);
	});

	it('gives warnings at the offsets of the pug source', () => {
		// the compiler only warns of deprecations in compat mode
		const warned = `div\n  em(v-if="a" v-for="n in b")`;
		const { warnings } = compile(warned, { compatConfig: { MODE: 2 } });
		assert.deepStrictEqual(warnings.map(warning => [warning.loc?.start.offset, warning.loc?.end.offset]), [
			[warned.indexOf('em'), warned.length],
		]);
	});

	// #118 with CRLF line ends
	it('keeps the name of a multiline attribute with CRLF line ends', () => {
		const source = ['div(', `  :class="[ \\`, `    'a', \\`, `  ]"`, ') Foo'].join('\r\n');
		const div = compile(source).ast.children[0] as CompilerDOM.ElementNode;
		assert.deepStrictEqual(div.props.map(prop => prop.name), ['bind']);
	});
});
