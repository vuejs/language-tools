import * as CompilerDOM from '@vue/compiler-dom';
import { describe, expect, it } from 'vitest';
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
	it.each([
		['a function', () => ({ version: 4 })],
		['an array of functions', [() => ({ version: 4 })]],
		['an object with a version', { version: 4, compileSFCTemplate: () => toHTML('legacy') }],
	])('rejects a legacy export of %s', (_, module) => {
		const pipeline = createIRPipeline(ts, withPlugins({ legacy: module }));
		expect(pipeline.errors).toEqual([{ plugin: 'legacy', message: legacyMessage }]);
		expect(pipeline.compileTemplate('pug', 'div', {})).toBeUndefined();
	});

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
		expect(pipeline.errors).toEqual([]);
		expect(firstTag(pipeline.compileTemplate('pug', 'div', {}))).toBe('div');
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
		expect([div.children[0]!.loc.start.offset, div.children[0]!.loc.end.offset]).toEqual([10, 11]);
		// a location of which only the start has a source
		expect([div.loc.start.offset, div.loc.end.offset]).toEqual([-1, -1]);
		// a location of no source
		expect([i.loc.start.offset, i.loc.end.offset]).toEqual([-1, -1]);
		// an error at the offsets of the template
		expect(ignored).toEqual([CompilerDOM.ErrorCodes.X_V_IF_NO_EXPRESSION]);
		expect(errors).toEqual([[33, 37]]);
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
		expect(errors).toEqual([]);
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
		expect(pipeline.errors).toEqual([
			{ plugin: 'html', message: `The format 'sfc' is built in and cannot be replaced.` },
			{ plugin: 'html', message: `The template compiler 'html' is built in and cannot be replaced.` },
		]);
		expect(pipeline.compileTemplate('html', '<div/>', {})?.result.ast?.children[0]).toMatchObject({ tag: 'div' });
		expect(pipeline.parse('/project/App.vue', '<template><div/></template>')?.result.template)
			.toBeTruthy();
	});

	it('rejects a template language that an earlier plugin provides', () => {
		const pipeline = createIRPipeline(
			ts,
			withPlugins({
				first: { ir: { templateCompilers: { pug: () => toHTML('first') } } },
				second: { ir: { templateCompilers: { pug: () => toHTML('second') } } },
			}),
		);
		expect(pipeline.errors).toEqual([
			{ plugin: 'second', message: `The template compiler 'pug' is already provided by 'first'.` },
		]);
		expect(firstTag(pipeline.compileTemplate('pug', 'div', {}))).toBe('first');
	});

	it('parses with the format of a plugin that `format` selects', () => {
		const parsed = emptyResult();
		const custom = { ir: { formats: { custom: { parse: () => parsed } } } };

		const selected = createIRPipeline(ts, withPlugins({ custom }, { format: 'custom' }));
		expect(selected.errors).toEqual([]);
		expect(selected.parse('/project/App.vue', '')?.result).toBe(parsed);

		const notSelected = createIRPipeline(ts, withPlugins({ custom }));
		expect(notSelected.parse('/project/App.vue', '')?.result).not.toBe(parsed);
	});

	it('reads no file for a format that nothing provides', () => {
		const pipeline = createIRPipeline(ts, withPlugins({}, { format: 'custom' }));
		expect(pipeline.errors).toEqual([
			{ message: `No format 'custom' is built in or provided by a plugin; no file is read.` },
		]);
		expect(pipeline.parse('/project/App.vue', '<template><div/></template>')).toBeUndefined();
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
		expect(() => source.ir.template!.lang).toThrow(`The format gave the block 'template' no \`lang\`.`);
	});

	it('updates with the format of a plugin whatever the errors of its result', () => {
		const error = { code: 0, message: 'error' } as CompilerDOM.CompilerError;
		const updated = { ...emptyResult(), comments: ['updated'] };
		const custom = {
			ir: { formats: { custom: { parse: () => ({ ...emptyResult(), errors: [error] }), update: () => updated } } },
		};
		const options = withPlugins({ custom }, { format: 'custom' });
		const source = createVueSource(ts, options, createIRPipeline(ts, options), '/project/App.vue', createSnapshot('a'));
		expect(source.ir.errors).toEqual([error]);

		source.update({
			...createSnapshot('ab'),
			getChangeRange: () => ({ span: { start: 1, length: 0 }, newLength: 1 }),
		});
		expect(source.ir.comments).toEqual(['updated']);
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
		expect(order).toEqual(['a', 'b']);
	});
});
