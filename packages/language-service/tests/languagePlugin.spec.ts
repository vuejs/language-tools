import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createVueLanguagePlugin } from '../lib/languagePlugin.js';

const fileName = '/project/src/Comp.vue';
const before = '<template><div>{{ before }}</div></template>\n';
const after = '<template><span>{{ after }}</span></template>\n';

for (
	const [_, pluginCount] of [
		['the same plugin', 1],
		['plugins of equal options', 2],
	] as const
) {
	test(`virtual codes of the same file from ${_} are independent`, () => {
		const [first, second = first] = Array.from(
			{ length: pluginCount },
			() => createVueLanguagePlugin(loadTypeScript(), getDefaultCompilerOptions()),
		);
		const a = first!.createVirtualCode(fileName, before);
		const b = second!.createVirtualCode(fileName, before);
		assert.notStrictEqual(a, b);

		const edited = first!.createVirtualCode(fileName, after, a);
		assert.strictEqual(edited.text, after);
		assert.ok(edited.ir.template?.content.includes('<span>'));
		assert.strictEqual(b.text, before);
		assert.ok(b.ir.template?.content.includes('<div>'));
	});
}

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
	const code = plugin.createVirtualCode(fileName, before);

	const [rootTags, ...others] = code.embeddedCodes;
	assert.deepStrictEqual(others, []);
	assert.deepStrictEqual(rootTags!.embeddedCodes!.map(embeddedCode => [embeddedCode.id, embeddedCode.text]), [
		['scriptsetup_raw', ''],
		['template', '<div>{{ before }}</div>'],
	]);
});

test('parses every file by the format option, whatever its extension', () => {
	const vueCompilerOptions = getDefaultCompilerOptions();
	vueCompilerOptions.format = 'petite-vue';
	const plugin = createVueLanguagePlugin(loadTypeScript(), vueCompilerOptions);
	for (const fileName of ['/project/src/page.vue.md', '/project/src/comp.vue']) {
		// in a component this is a custom block
		const { ir } = plugin.createVirtualCode(fileName, '<div>{{ a }}</div>');
		assert.strictEqual(ir.template?.content, '<div>{{ a }}</div>', fileName);
	}
});
