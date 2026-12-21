import { createLanguage, createLanguageService, createUriMap } from '@volar/language-service';
import { stringToSnapshot } from '@volar/language-service/lib/utils/common.js';
import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { URI } from 'vscode-uri';
import { createVueLanguagePlugin, createVueLanguageServicePlugins } from '../index.js';
import { createTestEnvironment } from './utils/environment.ts';

const source = `<template>
	<div class="foo"></div>
</template>

<style lang="scss" scoped>
@import './missing.scss';
$c: red;
.foo {
	color: $c;
	colr: 1px;
	background: #ff0000;
}
</style>

<style lang="postcss">
.bar {
	color: #00ff00;
}
</style>
`;
const uri = URI.file('/fixture.vue');
const lineOf = (text: string) => source.slice(0, source.indexOf(text)).split('\n').length - 1;
const scssLines = { start: lineOf('<style lang="scss"'), end: lineOf('</style>') };
const isInScss = (line: number) => line > scssLines.start && line < scssLines.end;

function createService(settings: Record<string, unknown>) {
	const language = createLanguage(
		[createVueLanguagePlugin<URI>(loadTypeScript(), getDefaultCompilerOptions(), uri => uri.path)],
		createUriMap(false),
		() => {},
	);
	const languageService = createLanguageService(
		language,
		createVueLanguageServicePlugins(),
		createTestEnvironment(() => settings),
	);
	const snapshot = stringToSnapshot(source);
	language.scripts.set(uri, snapshot, 'vue');
	const document = languageService.context.documents.get(uri, 'vue', snapshot);
	// position at the given offset inside the first occurrence of `text`
	const at = (text: string, offset = 1) => document.positionAt(source.indexOf(text) + offset);
	return { languageService, at };
}

describe('excludeStyleLanguages', () => {
	const defaults = createService({});
	const excluded = createService({ 'vue.server.excludeStyleLanguages': ['scss'] });

	for (
		const [title, { languageService, at }, expectCss] of [
			['default (empty list)', defaults, true],
			['scss excluded', excluded, false],
		] as const
	) {
		describe(title, () => {
			it(`CSS service ${expectCss ? 'serves' : 'gives nothing in'} scss blocks`, async () => {
				const hover = await languageService.getHover(uri, at('\tcolor: $c'));
				assert.strictEqual(hover !== undefined, expectCss);

				const completion = await languageService.getCompletionItems(uri, at('\tcolr', 5));
				assert.strictEqual(completion.items.some(item => item.label === '@extend'), expectCss);

				const diagnostics = await languageService.getDiagnostics(uri);
				assert.deepStrictEqual(
					diagnostics.map(diag => [diag.code, diag.range.start.line]),
					expectCss ? [['unknownProperties', lineOf('\tcolr')]] : [],
				);

				const definition = await languageService.getDefinition(uri, at('$c;'));
				assert.deepStrictEqual(
					definition?.map(def => def.targetRange.start.line),
					expectCss ? [lineOf('$c:')] : undefined,
				);

				const references = await languageService.getReferences(uri, at('$c:'), { includeDeclaration: true });
				assert.deepStrictEqual(
					references?.map(ref => ref.range.start.line),
					expectCss ? [lineOf('\tcolor: $c'), lineOf('$c:')] : undefined,
				);

				const renameRange = await languageService.getRenameRange(uri, at('$c:'));
				assert.deepStrictEqual(
					renameRange,
					expectCss
						? { start: { line: lineOf('$c:'), character: 0 }, end: { line: lineOf('$c:'), character: 2 } }
						: undefined,
				);

				const links = await languageService.getDocumentLinks(uri);
				assert.strictEqual(links.some(link => link.target === 'file:///missing.scss'), expectCss);

				const colors = await languageService.getDocumentColors(uri);
				assert.deepStrictEqual(
					colors?.map(color => color.range.start.line).filter(isInScss),
					expectCss ? [lineOf('$c:'), lineOf('\tbackground')] : [],
				);

				const foldingRanges = await languageService.getFoldingRanges(uri);
				assert.deepStrictEqual(
					foldingRanges?.filter(range => isInScss(range.startLine)).map(range => range.startLine),
					expectCss ? [lineOf('.foo {')] : [],
				);

				const formattingEdits = await languageService.getDocumentFormattingEdits(
					uri,
					{ tabSize: 4, insertSpaces: false },
					undefined,
					undefined,
				);
				assert.strictEqual(formattingEdits !== undefined, expectCss);
			});

			it('CSS service serves postcss blocks', async () => {
				const hover = await languageService.getHover(uri, at('\tcolor: #00ff00'));
				assert.notStrictEqual(hover, undefined);

				const colors = await languageService.getDocumentColors(uri);
				assert.ok(colors?.some(color => color.range.start.line === lineOf('\tcolor: #00ff00')));

				const foldingRanges = await languageService.getFoldingRanges(uri);
				assert.ok(foldingRanges?.some(range => range.startLine === lineOf('.bar {')));
			});

			it('features that do not come from the CSS service stay', async () => {
				const completion = await languageService.getCompletionItems(uri, at('\tcolr', 5));
				assert.ok(completion.items.some(item => item.label === 'column-rule: ;'), 'Emmet completion');

				const links = await languageService.getDocumentLinks(uri);
				assert.ok(
					links.some(link =>
						link.range.start.line === lineOf('<div class="foo">')
						&& link.target === `file:///fixture.vue#L${lineOf('.foo {') + 1}%2C1-L${lineOf('.foo {') + 1}%2C5`
					),
					'link from template class to style block',
				);
			});
		});
	}

	it('a change of the setting applies to the next request', async () => {
		const settings: Record<string, unknown> = {};
		const { languageService, at } = createService(settings);
		const hasScssHover = async () => (await languageService.getHover(uri, at('\tcolor: $c'))) !== undefined;

		assert.strictEqual(await hasScssHover(), true);
		settings['vue.server.excludeStyleLanguages'] = ['scss'];
		assert.strictEqual(await hasScssHover(), false);
		settings['vue.server.excludeStyleLanguages'] = [];
		assert.strictEqual(await hasScssHover(), true);
	});
});
