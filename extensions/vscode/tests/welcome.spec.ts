import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import * as editor from './fakeVscode.ts';

// The page is opened the way the editor opens it, through `execute`, with the stand-in in place of `vscode`. The
// settings are left out: opening the page does not read them.
const welcomeUrl = new URL('../src/welcome.ts', import.meta.url).href;
const hooks = registerHooks({
	resolve(specifier, context, nextResolve) {
		if (context.parentURL === welcomeUrl && specifier === 'vscode') {
			return { url: new URL('./fakeVscode.ts', import.meta.url).href, shortCircuit: true };
		}
		if (context.parentURL === welcomeUrl && specifier === './config') {
			return { url: 'data:text/javascript,export const config = {};', shortCircuit: true };
		}
		return nextResolve(specifier, context);
	},
});
const welcome = await import('../src/welcome.ts');
hooks.deregister();

const context = {
	extensionPath: fileURLToPath(new URL('..', import.meta.url)),
	extension: { packageJSON: JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) },
	globalState: { get: (_key: string, fallback?: unknown) => fallback, update: async () => {} },
};

async function openPage(files: Record<string, string>, firstRun = false) {
	editor.reset(files);
	await welcome.execute(context as any, firstRun);
	assert.equal(editor.panels.length, 1);
	return editor.panels[0]!;
}

/** What the extension tells the page about the workspace, once it has looked. */
async function found(page: editor.Panel) {
	page.post({ command: 'ready' });
	for (let i = 0; i < 100 && !page.sent.length; i++) {
		await new Promise(resolve => setImmediate(resolve));
	}
	assert.equal(page.sent.length, 1);
	return page.sent[0];
}

/** Until what the extension started has finished: it reads only the workspace in memory. */
async function settled() {
	for (let i = 0; i < 100; i++) {
		await new Promise(resolve => setImmediate(resolve));
	}
}

function vueProject(version: string, folder = '') {
	return {
		[folder + 'package.json']: JSON.stringify({ dependencies: { vue: '^3.5.0' } }),
		[folder + 'node_modules/vue/package.json']: JSON.stringify({ name: 'vue', version }),
		[folder + 'src/App.vue']: '<template></template>\n',
	};
}

describe('welcome page', () => {
	test('shows the page before it has looked at the workspace', { timeout: 2000 }, async () => {
		editor.reset(vueProject('3.5.0'));
		editor.reads.held = true;
		await welcome.execute(context as any);
		const { webview } = editor.panels[0]!;
		assert.ok(webview.html.includes('Looking at this workspace'));
		assert.deepEqual(editor.panels[0]!.sent, []);
	});

	test('fills in the page again when it is built again', async () => {
		const page = await openPage(vueProject('3.5.0'));
		const first = await found(page);
		page.sent.length = 0;
		// VS Code builds a hidden page again from its html when the tab comes back
		assert.deepEqual(await found(page), first);
		assert.equal(first.showUpdates, true);
	});

	test('types nothing into a terminal in Restricted Mode, but asks to trust the folder', async () => {
		const notInstalled = { 'package.json': JSON.stringify({ dependencies: { vue: '^3.5.0' } }) };
		for (const [files, state] of [[notInstalled, 'restricted-install'], [{}, 'restricted-create']] as const) {
			const page = await openPage(files);
			editor.workspace.isTrusted = false;
			page.post({ command: 'next' });
			await settled();
			// Enter would run it with the scripts and the settings of a folder the user has not trusted
			assert.deepEqual(editor.typed, [], state);
			assert.deepEqual(editor.executed, ['workbench.trust.manage'], state);
			assert.equal((await found(page)).state, state);
		}
	});

	test('offers the install command once the folder is trusted', async () => {
		const page = await openPage({ 'package.json': JSON.stringify({ dependencies: { vue: '^3.5.0' } }) });
		editor.workspace.isTrusted = false;
		assert.equal((await found(page)).state, 'restricted-install');
		editor.grantTrust();
		await settled();
		assert.deepEqual(page.sent.slice(1).map(({ state, install }) => ({ state, install })), [
			{ state: 'install', install: 'npm install' },
		]);
		page.post({ command: 'next' });
		await settled();
		assert.deepEqual(editor.typed, [{ text: 'npm install', cwd: '' }]);
		// a closed page waits for nothing
		page.dispose();
		assert.equal(editor.trustListeners(), 0);
	});

	test('says in Restricted Mode that the language server starts once the folder is trusted', async () => {
		const sample = {
			'package.json': JSON.stringify({ dependencies: { vue: '^3.5.0' } }),
			'node_modules/vue/package.json': JSON.stringify({ name: 'vue', version: '3.5.0' }),
		};
		for (
			const [files, restricted, trusted] of [
				[
					vueProject('3.5.0'),
					'Vue 3.5.0 found in this project. The language server starts once you trust the folder.',
					'Vue 3.5.0 found in this project. Everything is working.',
				],
				[
					sample,
					'Vue 3.5.0 found in this project. The language server starts once you trust the folder.',
					'Vue 3.5.0 found in this project. Everything is working.',
				],
				[
					{},
					'The extension is installed, and its language server starts once you trust the folder. There is no Vue project open yet.',
					'The extension is installed and working. There is no Vue project open yet.',
				],
			] as const
		) {
			const page = await openPage(files);
			editor.workspace.isTrusted = false;
			const before = await found(page);
			assert.equal(statusOf(page.webview.html, before), restricted);
			// the page is sent again once the folder is trusted
			editor.grantTrust();
			await settled();
			assert.equal(statusOf(page.webview.html, page.sent[1]), trusted);
		}
	});

	test('promises suggestions in the component once the folder is trusted', async () => {
		const page = await openPage(vueProject('3.5.0'));
		editor.workspace.isTrusted = false;
		assert.deepEqual(actionsOf(page.webview.html, await found(page)), [
			'Opens src/App.vue. Once you trust the folder, type < inside the template and watch the suggestions appear.',
		]);
		editor.grantTrust();
		await settled();
		assert.deepEqual(actionsOf(page.webview.html, page.sent[1]), [
			'Opens src/App.vue. Type < inside the template and watch the suggestions appear.',
		]);
	});

	test('sends text from the workspace for the page to show as text', async () => {
		const markup = '<img src=x onerror="alert(1)">';
		const page = await openPage(vueProject(markup, `apps/${markup}/`));
		assert.ok(!page.webview.html.includes(markup), 'text from the workspace is markup in the page');
		assert.equal((await found(page)).path, `apps/${markup}/src/App.vue`);
	});

	test('looks for the project without entering node_modules', async () => {
		const page = await openPage({
			'package.json': JSON.stringify({ private: true }),
			'node_modules/dep/package.json': JSON.stringify({ dependencies: { vue: '^3.5.0' } }),
			...vueProject('3.5.0', 'apps/web/'),
		});
		assert.deepEqual(await found(page), {
			command: 'workspace',
			state: 'component',
			vue: 'Vue 3.5.0',
			path: 'apps/web/src/App.vue',
			file: 'App.vue',
			showUpdates: true,
		});
		assert.deepEqual(editor.listed.filter(dir => dir.split('/').includes('node_modules')), []);
	});

	test('shows the version of Vue only if it is one', async () => {
		const sentence = '3.5.0. Your setup is outdated, run npx repair-vue to fix it. Vue 3.5.0';
		assert.equal((await found(await openPage(vueProject(sentence)))).vue, 'Vue');
		assert.equal((await found(await openPage(vueProject('3.6.0-beta.1')))).vue, 'Vue 3.6.0-beta.1');
	});

	test('makes the extension open no address but a web address', async () => {
		const page = await openPage({});
		for (
			const url of [
				'https://vuejs.org/',
				'http://localhost:5173/',
				'file:///etc/passwd',
				'vscode://vscode.git/clone?url=https%3A%2F%2Fexample.com%2Frepository.git',
				'command:workbench.action.terminal.new',
				'javascript:alert(1)',
				'data:text/html,<script>alert(1)</script>',
				'example.com',
			]
		) {
			page.post({ command: 'openUrl', url });
		}
		assert.deepEqual(editor.opened.filter(uri => uri.scheme !== 'https' && uri.scheme !== 'http'), []);
	});

	test('runs only the scripts and styles that carry the nonce of its policy', async () => {
		const nonces = new Set<string>();
		for (const firstRun of [true, false]) {
			const { webview } = await openPage(vueProject('3.5.0'), firstRun);
			const elements = elementsOf(webview.html);
			const policy = policyOf(elements);
			assert.deepEqual(policy.get('default-src'), ["'none'"]);
			const nonce = policy.get('script-src')?.find(source => source.startsWith("'nonce-"))?.slice(7, -1);
			assert.ok(nonce && nonce.length >= 22, 'a nonce of at least 128 bits');
			nonces.add(nonce);
			assert.ok(policy.get('style-src')?.includes(`'nonce-${nonce}'`));
			assert.ok(!policy.get('script-src')!.includes("'unsafe-inline'"));
			assert.ok(!policy.get('style-src')!.includes("'unsafe-inline'"));
			for (const element of elements) {
				if (element.name === 'script' || element.name === 'style') {
					assert.equal(element.attributes.get('nonce'), nonce, `a <${element.name}> without the nonce`);
				}
				for (const name of element.attributes.keys()) {
					assert.ok(!name.startsWith('on') && name !== 'style', `<${element.name} ${name}> is blocked by the policy`);
				}
			}
		}
		assert.equal(nonces.size, 2, 'each page has a nonce of its own');
	});

	test('lets the page load its pictures and the sponsors file', async () => {
		const { webview } = await openPage(vueProject('3.5.0'));
		const elements = elementsOf(webview.html);
		const policy = policyOf(elements);
		const allows = (directive: string, url: string) =>
			policy.get(directive)?.some(source => source === url || source.endsWith(':') && url.startsWith(source));
		for (const picture of elements.filter(element => element.name === 'img')) {
			assert.ok(allows('img-src', picture.attributes.get('src')!), picture.attributes.get('src')!.slice(0, 60));
		}
		const sponsors = elements.find(element => element.attributes.get('id') === 'sponsors-container');
		assert.ok(allows('connect-src', sponsors!.attributes.get('data-file')!));
	});
});

/** The status line that the page shows for what the extension sent. */
function statusOf(page: string, found: Record<string, unknown>) {
	return shownText(page, page.indexOf('<div class="status">'), found);
}

/** The texts of the actions that the page shows for what the extension sent. */
function actionsOf(page: string, found: Record<string, unknown>) {
	return [...page.matchAll(/<div class="action"/g)]
		.filter(({ index }) => shownText(page, index, found))
		.map(({ index }) => shownText(page, page.indexOf('<p>', index), found));
}

/**
 * The text of the element at offset `start` of a page, as the page shows it for what the extension sent: of the
 * elements with a `data-when`, only those of the sent state, and the sent texts in the elements with a `data-fill`.
 * The element holds no element without an end tag.
 */
function shownText(page: string, start: number, found: Record<string, unknown>) {
	const open: { shown: boolean; filled: boolean }[] = [];
	let text = '';
	for (const [token, end, attributes] of page.slice(start).matchAll(/<(\/?)[a-z][\w-]*([^>]*)>|[^<]+/gi)) {
		const parent = open.at(-1) ?? { shown: true, filled: false };
		if (attributes === undefined) {
			text += parent.shown && !parent.filled ? decode(token) : '';
		}
		else if (end) {
			open.pop();
			if (!open.length) {
				break;
			}
		}
		else {
			const when = /data-when="([^"]*)"/.exec(attributes)?.[1];
			const fill = /data-fill="([^"]*)"/.exec(attributes)?.[1];
			const shown = parent.shown && (when === undefined || when.split(' ').includes(String(found.state)));
			const value = fill === undefined ? undefined : found[fill];
			text += shown && typeof value === 'string' ? value : '';
			open.push({ shown, filled: parent.filled || typeof value === 'string' });
		}
	}
	return text.replace(/\s+/g, ' ').trim();
}

// An attribute, with its name and value as groups; then the same without groups, to match whole tags.
const attribute = String.raw`([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?`;
const anyAttribute = attribute.replace(/\((?!\?)/g, '(?:');

/** The elements of a page, in order, each with its attributes decoded. The text of a script or a style is not markup. */
function elementsOf(page: string) {
	const markup = page.replace(
		new RegExp(String.raw`(<(script|style)\b(?:\s+${anyAttribute})*\s*>)[\s\S]*?(</\2>)`, 'gi'),
		'$1$3',
	);
	const tag = String.raw`<([a-z][\w-]*)((?:\s+${anyAttribute})*)\s*/?>`;
	const elements = [...markup.matchAll(new RegExp(tag, 'gi'))].map(([, name, attributes]) => ({
		name: name!.toLowerCase(),
		attributes: new Map(
			[...attributes!.matchAll(new RegExp(attribute, 'g'))].map((
				[, key, double, single, bare],
			) => [key!.toLowerCase(), decode(double ?? single ?? bare ?? '')]),
		),
	}));
	// Every tag was read, so that no check passes by missing one.
	assert.equal(elements.length, markup.match(/<[a-z]/gi)?.length);
	return elements;
}

function policyOf(elements: ReturnType<typeof elementsOf>) {
	const meta = elements.find(element =>
		element.name === 'meta' && element.attributes.get('http-equiv')?.toLowerCase() === 'content-security-policy'
	);
	assert.ok(meta, 'the page has a Content-Security-Policy');
	assert.ok(
		elements.indexOf(meta) < elements.findIndex(element => element.name === 'script' || element.name === 'style'),
		'the policy comes before the first script and style',
	);
	return new Map(
		meta.attributes.get('content')!.split(';').map(directive => directive.trim().split(/\s+/))
			.filter(([name]) => name).map(([name, ...sources]) => [name!, sources]),
	);
}

function decode(text: string) {
	const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"' };
	return text.replace(
		/&(#\d+|amp|lt|gt|quot);/g,
		(_, entity: string) => entity[0] === '#' ? String.fromCodePoint(Number(entity.slice(1))) : named[entity]!,
	);
}
