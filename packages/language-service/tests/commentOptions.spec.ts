import { createLanguageService } from '@volar/language-service';
import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { URI } from 'vscode-uri';
import { createVueLanguagePlugin, createVueLanguageServicePlugins } from '../index.js';
import { createTestEnvironment } from './utils/environment.ts';
import { createTestHost } from './utils/host.ts';

test('the editor warns about an option of a file comment that has no effect, also after an edit before it', async () => {
	const uri = URI.parse('file:///App.vue');
	const plugin = createVueLanguagePlugin(loadTypeScript(), getDefaultCompilerOptions());
	const host = createTestHost(() => plugin);
	const service = createLanguageService(
		host,
		createVueLanguageServicePlugins(),
		createTestEnvironment(() => ({})),
	);
	for (const content of ['a', 'a\nb']) {
		const source = `<i18n>${content}</i18n>\n<!-- @license MIT -->\n  <!-- @vapor "yes" -->\n`;
		host.set(uri, source);
		const document = service.context.getScript(uri)!.document;
		const diagnostics = await service.getDiagnostics(uri);
		assert.deepStrictEqual(
			diagnostics.map(({ range, severity, message }) => [document.getText(range), severity, message]),
			[['@vapor "yes"', 2, `Option 'vapor' requires a boolean.`]],
		);
	}
});
