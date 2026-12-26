import { createLanguage, createLanguageService, createUriMap } from '@volar/language-service';
import { stringToSnapshot } from '@volar/language-service/lib/utils/common.js';
import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { URI } from 'vscode-uri';
import { createVueLanguagePlugin, createVueLanguageServicePlugins } from '../index.js';
import { createTestEnvironment } from './utils/environment.ts';

test('the editor warns about an option of a file comment that has no effect, also after an edit before it', async () => {
	const uri = URI.parse('file:///App.vue');
	const plugin = createVueLanguagePlugin<URI>(loadTypeScript(), getDefaultCompilerOptions(), ({ path }) => path);
	const language = createLanguage([plugin], createUriMap(false), () => {});
	const service = createLanguageService(
		language,
		createVueLanguageServicePlugins(),
		createTestEnvironment(() => ({})),
	);
	for (const content of ['a', 'a\nb']) {
		const source = `<i18n>${content}</i18n>\n<!-- @license MIT -->\n  <!-- @vapor "yes" -->\n`;
		language.scripts.set(uri, stringToSnapshot(source), 'vue');
		const document = service.context.documents.get(uri, 'vue', stringToSnapshot(source));
		const diagnostics = await service.getDiagnostics(uri);
		assert.deepStrictEqual(
			diagnostics.map(({ range, severity, message }) => [document.getText(range), severity, message]),
			[['@vapor "yes"', 2, `Option 'vapor' requires a boolean.`]],
		);
	}
});
