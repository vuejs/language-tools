import { stringToSnapshot } from '@volar/language-service/lib/utils/common.js';
import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createVueLanguagePlugin } from '../lib/languagePlugin.js';

const fileName = '/project/src/Comp.vue';
const before = '<template><div>{{ before }}</div></template>\n';
const after = '<template><span>{{ after }}</span></template>\n';

function text(code: { snapshot: { getText(start: number, end: number): string; getLength(): number } }) {
	return code.snapshot.getText(0, code.snapshot.getLength());
}

for (
	const [_, pluginCount] of [
		['the same plugin', 1],
		['plugins of equal options', 2],
	] as const
) {
	test(`virtual codes of the same id from ${_} are independent`, () => {
		const [first, second = first] = Array.from(
			{ length: pluginCount },
			() => createVueLanguagePlugin<string>(loadTypeScript(), getDefaultCompilerOptions(), id => id),
		);
		const a = first!.createVirtualCode!(fileName, 'vue', stringToSnapshot(before), {} as never)!;
		const b = second!.createVirtualCode!(fileName, 'vue', stringToSnapshot(before), {} as never)!;
		assert.notStrictEqual(a, b);

		assert.strictEqual(first!.updateVirtualCode!(fileName, a, stringToSnapshot(after), {} as never), a);
		assert.strictEqual(text(a), after);
		assert.ok(a.ir.template?.content.includes('<span>'));
		assert.strictEqual(text(b), before);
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
	const plugin = createVueLanguagePlugin<string>(loadTypeScript(), {
		...getDefaultCompilerOptions(),
		plugins: [{ name: 'user-plugin', file: '/project/user-plugin.js', config: {}, module: userPlugin }],
	}, id => id);
	const code = plugin.createVirtualCode!(fileName, 'vue', stringToSnapshot(before), {} as never)!;

	const [rootTags, ...others] = code.embeddedCodes;
	assert.deepStrictEqual(others, []);
	assert.deepStrictEqual(rootTags!.embeddedCodes!.map(embeddedCode => [embeddedCode.id, text(embeddedCode)]), [
		['scriptsetup_raw', ''],
		['template', '<div>{{ before }}</div>'],
	]);
});

test('the virtual code of the language service reads its source', () => {
	const setupBefore = '<script setup lang="ts">const before = 1;</script>\n';
	const setupAfter = '<script setup lang="ts">const after = 1;</script>\n';
	const plugin = createVueLanguagePlugin<string>(loadTypeScript(), getDefaultCompilerOptions(), id => id);
	const code = plugin.createVirtualCode!(fileName, 'vue', stringToSnapshot(setupBefore), {} as never)!;
	assert.strictEqual(code.ir, code.source.ir);
	assert.strictEqual(code.scriptAnalysis, code.source.analysis);

	plugin.updateVirtualCode!(fileName, code, stringToSnapshot(setupAfter), {} as never);
	assert.strictEqual(text(code.source), setupAfter);
	assert.deepStrictEqual([...code.scriptAnalysis.getSetupBindings()], ['after']);
});

test('parses every file by the format option, whatever its extension', () => {
	const vueCompilerOptions = getDefaultCompilerOptions();
	vueCompilerOptions.format = 'petite-vue';
	const plugin = createVueLanguagePlugin<string>(loadTypeScript(), vueCompilerOptions, id => id);
	assert.strictEqual(plugin.getLanguageId('/project/src/page.vue.md'), 'html');
	assert.strictEqual(plugin.getLanguageId('/project/src/comp.vue'), 'html');
});
