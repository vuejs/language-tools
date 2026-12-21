import * as CompilerDOM from '@vue/compiler-dom';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createIRPipeline } from '../lib/ir/irPipeline.js';
import { createVueSource } from '../lib/ir/vueSource.js';
import { getDefaultCompilerOptions } from '../lib/options/compilerOptions.js';
import type { VueCompilerOptions, VueFormatResult } from '../lib/types.js';
import { createSnapshot, ts } from './typescript.ts';

const legacyMessage =
	'VueLanguagePlugin functions are no longer supported; export `{ ir: … }` (see the @vue/content-mapper README)';

function withPlugins(modules: Record<string, unknown>, options: Partial<VueCompilerOptions> = {}): VueCompilerOptions {
	return {
		...getDefaultCompilerOptions(),
		...options,
		plugins: Object.entries(modules).map(([name, module]) => ({
			name,
			file: `/project/node_modules/${name}/index.js`,
			config: {},
			module,
		})),
	};
}

function emptyResult(): VueFormatResult {
	return {
		comments: [],
		errors: [],
		template: undefined,
		script: undefined,
		scriptSetup: undefined,
		styles: [],
		customBlocks: [],
	};
}

const toHTML = (tag: string) => ({ pieces: [`<${tag}/>`] });
const firstTag = (result: ReturnType<ReturnType<typeof createIRPipeline>['compileTemplate']>) =>
	(result?.result.ast.children[0] as { tag?: string } | undefined)?.tag;

describe('createIRPipeline', () => {
	for (
		const [_, module] of [
			['a function', () => ({ version: 4 })],
			['an array of functions', [() => ({ version: 4 })]],
			['an object with a version', { version: 4, compileSFCTemplate: () => toHTML('legacy') }],
		] as const
	) {
		it(`rejects a legacy export of ${_}`, () => {
			const pipeline = createIRPipeline(ts, withPlugins({ legacy: module }));
			assert.deepStrictEqual(pipeline.errors, [{ plugin: 'legacy', message: legacyMessage }]);
			assert.strictEqual(pipeline.compileTemplate('pug', 'div', {}), undefined);
		});
	}

	it('compiles a template language with the template compiler of a plugin', () => {
		const pipeline = createIRPipeline(
			ts,
			withPlugins({
				pug: {
					ir: {
						templateCompilers: {
							pug: (source: string) => toHTML(source),
						},
					},
				},
			}),
		);
		assert.deepStrictEqual(pipeline.errors, []);
		assert.strictEqual(firstTag(pipeline.compileTemplate('pug', 'div', {})), 'div');
	});

	it('gives the AST of the HTML of a template language the offsets of the template', () => {
		const errors: [number, number][] = [];
		const ignored: (number | string)[] = [];
		const pipeline = createIRPipeline(
			ts,
			withPlugins({
				lang: {
					ir: {
						templateCompilers: {
							lang: () => ({
								pieces: [
									{ start: 0, end: 5, text: '<div>' },
									{ start: 10, end: 11, text: 'x' },
									'</div><i></i>',
									{ start: 30, end: 42, text: '<p v-if></p>' },
								],
								ignoreError: (error: CompilerDOM.CompilerError) => {
									ignored.push(error.code);
									return false;
								},
							}),
						},
					},
				},
			}),
		);
		const ast = pipeline.compileTemplate('lang', '', {
			onError: error => errors.push([error.loc!.start.offset, error.loc!.end.offset]),
		})!.result.ast;
		const [div, i] = ast.children as [CompilerDOM.ElementNode, CompilerDOM.ElementNode];
		// an offset of several sources: the end of `<div>` and the start of `x`
		assert.deepStrictEqual([div.children[0]!.loc.start.offset, div.children[0]!.loc.end.offset], [10, 11]);
		// a location of which only the start has a source
		assert.deepStrictEqual([div.loc.start.offset, div.loc.end.offset], [-1, -1]);
		// a location of no source
		assert.deepStrictEqual([i.loc.start.offset, i.loc.end.offset], [-1, -1]);
		// an error at the offsets of the template
		assert.deepStrictEqual(ignored, [CompilerDOM.ErrorCodes.X_V_IF_NO_EXPRESSION]);
		assert.deepStrictEqual(errors, [[33, 37]]);
	});

	it('gives the locations of pieces that do not follow the order of the template', () => {
		const pipeline = createIRPipeline(
			ts,
			withPlugins({
				lang: {
					ir: {
						templateCompilers: {
							// as of a `b` that is defined at 10 and called at 43, between `a` and `i`
							lang: () => ({
								pieces: [
									{ start: 40, end: 43, text: '<a>' },
									{ start: 10, end: 13, text: '<b>' },
									{ start: 13, end: 17, text: '{{}}' },
									'</b>',
									{ start: 17, end: 17 },
									{ start: 45, end: 49, text: '<i/>' },
									'</a>',
									{ start: 49, end: 49 },
								],
							}),
						},
					},
				},
			}),
		);
		const ast = pipeline.compileTemplate('lang', '', {})!.result.ast;
		const range = ({ loc }: { loc: CompilerDOM.SourceLocation }) => [loc.start.offset, loc.end.offset];
		const [a] = ast.children as [CompilerDOM.ElementNode];
		const [b, i] = a.children as [CompilerDOM.ElementNode, CompilerDOM.ElementNode];
		const [interpolation] = b.children as [CompilerDOM.InterpolationNode];
		assert.deepStrictEqual([a, b, interpolation, interpolation.content, i].map(range), [
			[40, 49],
			[10, 17],
			[13, 17],
			[15, 15],
			[45, 49],
		]);
	});

	it('does not report an error that the template language ignores', () => {
		const errors: unknown[] = [];
		const pipeline = createIRPipeline(
			ts,
			withPlugins({
				lang: {
					ir: {
						templateCompilers: {
							lang: () => ({ pieces: ['<p v-if></p>'], ignoreError: () => true }),
						},
					},
				},
			}),
		);
		pipeline.compileTemplate('lang', '', { onError: error => errors.push(error) });
		assert.deepStrictEqual(errors, []);
	});

	it('rejects a template language or format that is built in', () => {
		const pipeline = createIRPipeline(
			ts,
			withPlugins({
				html: {
					ir: {
						templateCompilers: { html: () => toHTML('html') },
						formats: { sfc: { parse: () => undefined } },
					},
				},
			}),
		);
		assert.deepStrictEqual(pipeline.errors, [
			{ plugin: 'html', message: `The format 'sfc' is built in and cannot be replaced.` },
			{ plugin: 'html', message: `The template compiler 'html' is built in and cannot be replaced.` },
		]);
		assert.partialDeepStrictEqual(pipeline.compileTemplate('html', '<div/>', {})?.result.ast?.children[0], {
			tag: 'div',
		});
		assert.ok(pipeline.parse('/project/App.vue', '<template><div/></template>')?.result.template);
	});

	it('rejects a template language that an earlier plugin provides', () => {
		const pipeline = createIRPipeline(
			ts,
			withPlugins({
				first: { ir: { templateCompilers: { pug: () => toHTML('first') } } },
				second: { ir: { templateCompilers: { pug: () => toHTML('second') } } },
			}),
		);
		assert.deepStrictEqual(pipeline.errors, [
			{ plugin: 'second', message: `The template compiler 'pug' is already provided by 'first'.` },
		]);
		assert.strictEqual(firstTag(pipeline.compileTemplate('pug', 'div', {})), 'first');
	});

	it('parses with the format of a plugin that `format` selects', () => {
		const parsed = emptyResult();
		const custom = { ir: { formats: { custom: { parse: () => parsed } } } };

		const selected = createIRPipeline(ts, withPlugins({ custom }, { format: 'custom' }));
		assert.deepStrictEqual(selected.errors, []);
		assert.strictEqual(selected.parse('/project/App.vue', '')?.result, parsed);

		const notSelected = createIRPipeline(ts, withPlugins({ custom }));
		assert.notStrictEqual(notSelected.parse('/project/App.vue', '')?.result, parsed);
	});

	it('reads no file for a format that nothing provides', () => {
		const pipeline = createIRPipeline(ts, withPlugins({}, { format: 'custom' }));
		assert.deepStrictEqual(pipeline.errors, [
			{ message: `No format 'custom' is built in or provided by a plugin; no file is read.` },
		]);
		assert.strictEqual(pipeline.parse('/project/App.vue', '<template><div/></template>'), undefined);
	});

	it('throws on a block that a format gives no `lang`', () => {
		const custom = {
			ir: {
				formats: {
					custom: {
						parse: () => ({ ...emptyResult(), template: { content: '<div/>', offset: 0 } }),
					},
				},
			},
		};
		const options = withPlugins({ custom }, { format: 'custom' });
		const source = createVueSource(ts, options, createIRPipeline(ts, options), '/project/App.vue', createSnapshot(''));
		assert.throws(
			() => source.ir.template!.lang,
			(error: Error) => error.message.includes(`The format gave the block 'template' no \`lang\`.`),
		);
	});

	it('updates with the format of a plugin whatever the errors of its result', () => {
		const error = { code: 0, message: 'error' } as CompilerDOM.CompilerError;
		const updated = { ...emptyResult(), comments: [{ content: 'updated', offset: 4 }] };
		const custom = {
			ir: { formats: { custom: { parse: () => ({ ...emptyResult(), errors: [error] }), update: () => updated } } },
		};
		const options = withPlugins({ custom }, { format: 'custom' });
		const source = createVueSource(ts, options, createIRPipeline(ts, options), '/project/App.vue', createSnapshot('a'));
		assert.deepStrictEqual(source.ir.errors, [error]);

		source.update({
			...createSnapshot('ab'),
			getChangeRange: () => ({ span: { start: 1, length: 0 }, newLength: 1 }),
		});
		assert.deepStrictEqual(source.ir.comments, updated.comments);
	});

	it('applies the template compiler options of the plugins in order', () => {
		const order: string[] = [];
		const resolve = (name: string) => (options: object) => {
			order.push(name);
			return options;
		};
		const pipeline = createIRPipeline(
			ts,
			withPlugins({
				a: { ir: { resolveTemplateCompilerOptions: resolve('a') } },
				b: { ir: () => ({ resolveTemplateCompilerOptions: resolve('b') }) },
			}),
		);
		pipeline.compileTemplate('html', '<div/>', {});
		assert.deepStrictEqual(order, ['a', 'b']);
	});
});
