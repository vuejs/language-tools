import * as CompilerDOM from '@vue/compiler-dom';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as languageCore from '../index.js';
import { createIRPipeline } from '../lib/ir/irPipeline.js';
import { getDefaultCompilerOptions } from '../lib/options/compilerOptions.js';
import { legacyPluginMessage } from '../lib/options/plugins.js';
import { ts } from './typescript.ts';

/**
 * The template language plugins of v3 that are published or public, in the shape that the loader reads, which is all
 * that decides that they fail to load. They are written out here rather than downloaded, so that the specs run without
 * the network (a hanging fetch on a CI runner failed every spec of the run):
 * - NMBL: `@nmbl-lang/vue-language-plugin@0.2.0` from npm, `dist/index.cjs` is `module.exports = plugin`, a function
 *   that returns `{ version: 2.1, … }`.
 * - Fumi: `packages/volar/index.ts` of Subwaytime/fumi at 4e2fcb01ab44f2935f558dddf62130e70a1316db, not published; it
 *   is `export = plugin`, a function that returns `{ version: 2.2, … }`.
 */
const loaded: Record<'nmbl' | 'fumi', unknown> = {
	nmbl: () => ({ version: 2.1, name: 'nmbl', getEmbeddedCodes: () => [], resolveEmbeddedCode() {} }),
	fumi: () => ({ version: 2.2, name: 'fumi', getEmbeddedCodes: () => [], resolveEmbeddedCode() {} }),
};

function pipelineOf(name: string, module: unknown) {
	return createIRPipeline(ts, {
		...getDefaultCompilerOptions(),
		plugins: [{ name, file: `/project/node_modules/${name}/index.js`, config: {}, module }],
	});
}

for (const lang of ['nmbl', 'fumi'] as const) {
	describe(`the v3 plugin of ${lang}`, () => {
		it('is a function at the module root, and fails to load', () => {
			assert.strictEqual(typeof loaded[lang], 'function');
			const pipeline = pipelineOf(lang, loaded[lang]);
			assert.deepStrictEqual(pipeline.errors, [{ plugin: lang, message: legacyPluginMessage }]);
			assert.strictEqual(pipeline.compileTemplate(lang, 'div', {}), undefined);
		});

		it('returns, created as v3 did, an object with a version that fails to load', () => {
			const vueCompilerOptions = getDefaultCompilerOptions();
			const created = (loaded[lang] as (ctx: object) => object)({
				modules: { typescript: ts, '@vue/compiler-dom': CompilerDOM, '@vue/language-core': languageCore },
				compilerOptions: {},
				vueCompilerOptions,
				config: {},
			});
			assert.ok('version' in created);
			const pipeline = pipelineOf(lang, created);
			assert.deepStrictEqual(pipeline.errors, [{ plugin: lang, message: legacyPluginMessage }]);
			assert.strictEqual(pipeline.compileTemplate(lang, 'div', {}), undefined);
		});
	});
}
