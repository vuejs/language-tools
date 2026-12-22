import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createVueLanguagePlugin } from '../lib/languagePlugin.js';

const fileName = '/project/src/Comp.vue';

test('the embedded codes of the language service come from the built-in plugins alone', () => {
	const userPlugin = {
		ir: {},
		getEmbeddedCodes: () => [{ id: 'user_code', lang: 'ts' }],
		resolveEmbeddedCode(_fileName: string, _ir: unknown, code: { id: string; content: unknown[] }) {
			code.content.push(`/* ${code.id} */`);
		},
	};
	const plugin = createVueLanguagePlugin(loadTypeScript(), {
		...getDefaultCompilerOptions(),
		plugins: [{ name: 'user-plugin', file: '/project/user-plugin.js', config: {}, module: userPlugin }],
	});
	const code = plugin.createVirtualCode(fileName, '<template><div>{{ before }}</div></template>\n');

	const [rootTags, ...others] = code.embeddedCodes;
	assert.deepStrictEqual(others, []);
	assert.deepStrictEqual(rootTags!.embeddedCodes!.map(({ id, text }) => [id, text]), [
		['scriptsetup_raw', ''],
		['template', '<div>{{ before }}</div>'],
	]);
});

test('parses every file by the format option, whatever its extension', () => {
	const plugin = createVueLanguagePlugin(loadTypeScript(), { ...getDefaultCompilerOptions(), format: 'petite-vue' });
	for (const fileName of ['/project/src/page.vue.md', '/project/src/comp.vue']) {
		assert.strictEqual(plugin.createVirtualCode(fileName, '<div></div>\n').languageId, 'html');
	}
});
