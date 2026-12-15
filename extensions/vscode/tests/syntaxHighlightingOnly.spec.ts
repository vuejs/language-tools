import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

function runEntryPoint(web: boolean, enabled: boolean, reply?: string) {
	const loadedModules: string[] = [];
	const prompts: string[] = [];
	const executedCommands: string[] = [];
	const configurationListeners: ((event: { affectsConfiguration(section: string): boolean }) => unknown)[] = [];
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
						onDidChangeConfiguration(listener: (typeof configurationListeners)[number]) {
							configurationListeners.push(listener);
							return { dispose() {} };
						},
					},
					extensions: { getExtension: () => undefined },
					window: {
						async showInformationMessage(message: string) {
							prompts.push(message);
							return reply;
						},
					},
					commands: {
						async executeCommand(command: string) {
							executedCommands.push(command);
						},
					},
				};
			}
			loadedModules.push(id);
			return desktopExtension;
		},
	});

	async function changeSettings(section: string, value = enabled) {
		enabled = value;
		await Promise.all(
			configurationListeners.map(listener =>
				listener({ affectsConfiguration: (s: string) => section === s || section.startsWith(s + '.') })
			),
		);
	}

	return { desktopExtension, extension: module.exports, loadedModules, prompts, executedCommands, changeSettings };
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

for (const initial of [false, true]) {
	test(`desktop asks to reload the window when the mode is turned ${initial ? 'off' : 'on'}`, async () => {
		const { prompts, executedCommands, changeSettings } = runEntryPoint(false, initial, 'Reload Window');
		await changeSettings('vue.syntaxHighlightingOnly', !initial);
		assert.equal(prompts.length, 1);
		assert.match(prompts[0], /[Rr]eload the window/);
		assert.deepEqual(executedCommands, ['workbench.action.reloadWindow']);
	});
}

test('desktop does not ask to reload when the mode is unchanged', async () => {
	const { prompts, changeSettings } = runEntryPoint(false, false, 'Reload Window');
	await changeSettings('vue.syntaxHighlightingOnly', false);
	await changeSettings('vue.trace.server');
	assert.deepEqual(prompts, []);
});

test('desktop does not reload the window when the prompt is dismissed', async () => {
	const { prompts, executedCommands, changeSettings } = runEntryPoint(false, false);
	await changeSettings('vue.syntaxHighlightingOnly', true);
	assert.equal(prompts.length, 1);
	assert.deepEqual(executedCommands, []);
});
