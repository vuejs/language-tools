import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

function runEntryPoint(web: boolean, enabled: boolean) {
	const loadedModules: string[] = [];
	const prompts: string[] = [];
	const desktopExtension = { activate() {} };
	const module = { exports: {} as { activate(): void | Promise<void> } };

	const source = readFileSync(new URL(web ? manifest.browser : manifest.main, new URL('../', import.meta.url)), 'utf8');
	runInNewContext(source, {
		exports: module.exports,
		module,
		require(id: string) {
			if (id === 'vscode') {
				return {
					workspace: {
						isTrusted: true,
						getConfiguration(section: string) {
							assert.equal(section, 'vue');
							return {
								get(key: string) {
									assert.equal(key, 'syntaxHighlightingOnly');
									return enabled;
								},
							};
						},
					},
					extensions: { getExtension: () => undefined },
					window: {
						async showInformationMessage(message: string) {
							prompts.push(message);
						},
					},
				};
			}
			loadedModules.push(id);
			return desktopExtension;
		},
	});

	return { desktopExtension, extension: module.exports, loadedModules, prompts };
}

test('desktop syntax-highlighting-only mode does not load the language extension', async () => {
	const { extension, loadedModules } = runEntryPoint(false, true);
	await extension.activate();
	assert.deepEqual(loadedModules, []);
});

test('desktop still loads the full extension by default', () => {
	const { desktopExtension, extension, loadedModules } = runEntryPoint(false, false);
	assert.equal(extension, desktopExtension);
	assert.deepEqual(loadedModules, ['./out/extension.js']);
});

test('web syntax-highlighting-only mode does not prompt to install the TypeScript extension', async () => {
	const { extension, prompts } = runEntryPoint(true, true);
	await extension.activate();
	assert.deepEqual(prompts, []);
});

test('web still offers Vue IntelliSense by default', async () => {
	const { extension, prompts } = runEntryPoint(true, false);
	await extension.activate();
	assert.equal(prompts.length, 1);
	assert.match(prompts[0], /TypeScript IntelliSense for Web/);
});

test('syntax-highlighting-only mode is off by default and then offers none of the contributed commands or menu entries', () => {
	assert.equal(manifest.contributes.configuration.properties['vue.syntaxHighlightingOnly'].default, false);
	const off = /(^|&&\s*)!config\.vue\.syntaxHighlightingOnly(\s*&&|$)/;
	for (const command of manifest.contributes.commands as { command: string; enablement?: string }[]) {
		assert.match(command.enablement ?? '', off, `command ${command.command}`);
	}
	const menus: Record<string, { command: string; when?: string }[]> = manifest.contributes.menus;
	for (const [menu, items] of Object.entries(menus)) {
		for (const item of items) {
			assert.match(item.when ?? '', off, `${menu} ${item.command}`);
		}
	}
});
