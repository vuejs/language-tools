import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { config } from './config';

/**
 * A piece of the page's HTML. The `html` tag escapes every value put into it as text, unless the value is a piece
 * of HTML itself, so that text from the workspace can only ever be text on the page.
 */
class Html {
	text: string;
	constructor(text: string) {
		this.text = text;
	}
}

function html(strings: TemplateStringsArray, ...values: unknown[]) {
	return new Html(strings.reduce((page, string, i) => page + toHtml(values[i - 1]) + string));
}

function toHtml(value: unknown): string {
	if (value instanceof Html) {
		return value.text;
	}
	if (Array.isArray(value)) {
		return value.map(toHtml).join('');
	}
	return String(value).replace(/[&<>"']/g, char => escapes[char]!);
}

const escapes: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

// The minor version whose news the page shows, as "major.minor". The page opens by itself after an upgrade to
// this version, not after a downgrade to it.
const popVersion = '3.4';

// What the page shows after an update: the highlights of this version, written here so that they are part
// of the page and not a site loaded into it. Rewritten with each minor version, like `popVersion`.
const releaseNotes = {
	version: '3.4',
	url: 'https://github.com/vuejs/language-tools/releases/tag/v3.4.0',
	// The pictures are files in `welcome/`.
	shown: [
		{
			picture: 'grammar.png',
			title: 'Highlighting that parses instead of guessing',
			text:
				html`An <code>as</code> or <code>instanceof</code> in a directive no longer breaks the colors after it. The grammar is now a recursive-descent TextMate grammar, generated with Monogram: of 154 test files, 65 are highlighted better and none worse.`,
		},
		{
			picture: 'hover-vscode.png',
			title: 'Rich hover, redesigned',
			text:
				html`The component hover has a clearer layout, and now also works in editors that cannot show HTML. Still opt-in: <code>vue.hover.rich</code>.`,
		},
		{
			picture: 'restricted.png',
			title: 'Colors in Restricted Mode',
			text:
				html`A <code>.vue</code> file is highlighted before you trust the workspace. The language server still waits for your trust.`,
		},
	],
	told: [
		{
			title: html`<code>vModelPropName</code>`,
			text: html`Tell the type checker which prop <code>v-model</code> binds for a tag. Made for custom elements.`,
		},
		{
			title: html`<code>.prop</code> bindings are checked`,
			text: html`A <code>.prop</code> binding on a native element is checked against the DOM type of that property.`,
		},
		{
			title: 'Incremental builds you can trust',
			text: html`<code>vue-tsc</code> discards build info written by another version or with other options.`,
		},
	],
};

const createProjectCommand = 'npm create vue@latest';

// What the page loads from the network; its policy allows these and nothing else.
// The page's live example runs this exact build of Vue; the hash makes the webview refuse any other file.
const vueRuntime = {
	url: 'https://cdn.jsdelivr.net/npm/vue@3.5.40/dist/vue.global.prod.js',
	integrity: 'sha384-yjSqnKX+01fhYzLUMRlCkMrHMTdKxwYcGIk5HZ6ug+4nfJn10+F7YsKRuGR5kQac',
};
// The picture of the video tour.
const tourPicture = 'https://i.ytimg.com/vi/RcPcO4_Ct_U/maxresdefault.jpg';
// The sponsors, as the picture sponsorkit draws of them; `welcome/sponsors.js` reads it.
const sponsorsFile = 'https://cdn.jsdelivr.net/gh/johnsoncodehk/sponsors/sponsors.svg';

const sampleComponent = `<script setup lang="ts">
// Welcome! This file is a sandbox: nothing is saved until you save it.
// The three numbered comments below are the three things from the welcome page.
import { ref } from 'vue';

// \`ref\` makes a value reactive: when it changes, the template updates on its own.
const count = ref(0);

function increment() {
	count.value++;
}
</script>

<template>
	<!-- 1. Type < on the empty line below, and look at the list that appears. -->

	<button @click="increment">
		<!-- 2. "cuont" is misspelled on purpose. It should get a red underline: hover over it to read
		     why, then fix it. (No underline? Save this file inside a Vue project first.) -->
		Clicked {{ cuont }} times
	</button>

	<!-- 3. Hold Ctrl (Cmd on a Mac) and click "increment" above: you land where it is defined. -->
</template>

<style scoped>
/* "scoped" keeps this CSS inside this component. */
button {
	padding: 0.5rem 1rem;
}
</style>
`;

type Workspace =
	| { state: 'empty' }
	| { state: 'notInstalled'; folder: vscode.Uri; install: string }
	| { state: 'ready'; version: string | undefined; component: vscode.Uri | undefined };

// A version as semver writes it: three numbers, then optionally a pre-release part after `-` and a build part
// after `+`.
const versionShape = /^\d+\.\d+\.\d+(?:-[\dA-Za-z-]+(?:\.[\dA-Za-z-]+)*)?(?:\+[\dA-Za-z-]+(?:\.[\dA-Za-z-]+)*)?$/;

let panel: vscode.WebviewPanel | undefined;

export function activate(context: vscode.ExtensionContext) {
	// Versions before 3.4 stored "3.3.0"; only the major and the minor part are read.
	const lastShown = context.globalState.get<string | number>('vue.welcome');
	if (
		config.welcome.show
		&& context.globalState.get<boolean>('vue.showUpdates', true)
		&& !reaches(lastShown, popVersion)
	) {
		context.globalState.update('vue.welcome', popVersion);
		execute(context, lastShown === undefined);
	}
}

/**
 * Whether `version` is `wanted` or later, by major and minor as whole numbers: 3.10 is later than 3.4.
 * A version that cannot be read reaches nothing.
 */
function reaches(version: string | number | undefined, wanted: string) {
	const [major, minor] = String(version).split('.').map(Number);
	const [wantedMajor, wantedMinor] = wanted.split('.').map(Number);
	return Number.isInteger(major) && Number.isInteger(minor)
		&& (major !== wantedMajor ? major! > wantedMajor! : minor! >= wantedMinor!);
}

/**
 * @param firstRun the extension was just installed: the getting-started part comes first,
 * otherwise the news of the update does.
 */
export function execute(context: vscode.ExtensionContext, firstRun = false) {
	if (panel) {
		panel.reveal(vscode.ViewColumn.One);
		return;
	}
	const current = panel = vscode.window.createWebviewPanel(
		'vue.welcome',
		'Welcome to Vue',
		vscode.ViewColumn.One,
		{ enableScripts: true },
	);
	// The page shows at once; what the workspace holds takes round trips through the editor, so it fills in when known.
	current.webview.html = getWelcomeHtml(context, firstRun);
	const inspected = inspectWorkspace();
	const fillIn = () =>
		void inspected.then(workspace =>
			current.webview.postMessage({
				command: 'workspace',
				...describe(workspace),
				showUpdates: context.globalState.get<boolean>('vue.showUpdates', true),
			})
		);
	// Once the folder is trusted, the page offers its commands in a terminal.
	const trusted = vscode.workspace.onDidGrantWorkspaceTrust(fillIn);
	current.onDidDispose(() => {
		panel = undefined;
		trusted.dispose();
	});
	current.webview.onDidReceiveMessage(message => {
		switch (message.command) {
			// The page asks each time it is built: VS Code builds it again from the html when its tab comes back.
			case 'ready':
				fillIn();
				break;
			case 'toggleShowUpdates':
				context.globalState.update('vue.showUpdates', message.value);
				break;
			case 'next':
				void inspected.then(workspace => {
					if (workspace.state === 'empty') {
						typeInTerminal(createProjectCommand);
					}
					else if (workspace.state === 'notInstalled') {
						typeInTerminal(workspace.install, workspace.folder);
					}
					else if (workspace.component) {
						vscode.window.showTextDocument(workspace.component, { viewColumn: vscode.ViewColumn.Beside });
					}
					else {
						openSample();
					}
				});
				break;
			case 'sample':
				openSample();
				break;
		}
	});
}

/**
 * What the page needs of the workspace: which of its variants to show, and the texts to put in them. The page sets
 * the texts as text, never as markup.
 */
function describe(workspace: Workspace) {
	// In Restricted Mode, the language server has not started, and the page asks to trust the folder before it puts a
	// command into a terminal.
	const restricted = vscode.workspace.isTrusted ? '' : 'restricted-';
	if (workspace.state === 'ready') {
		const path = workspace.component && vscode.workspace.asRelativePath(workspace.component);
		return {
			state: restricted + (path ? 'component' : 'sample'),
			vue: workspace.version ? `Vue ${workspace.version}` : 'Vue',
			path,
			file: path?.split('/').pop(),
		};
	}
	return workspace.state === 'notInstalled'
		? { state: restricted + 'install', install: workspace.install }
		: { state: restricted + 'create' };
}

async function openSample() {
	const document = await vscode.workspace.openTextDocument({ language: 'vue', content: sampleComponent });
	vscode.window.showTextDocument(document, vscode.ViewColumn.Beside);
}

/**
 * The command is typed into a terminal but not run: the user reads it and presses Enter. Not in Restricted Mode: Enter
 * would run it in a folder that the user has not trusted, with the folder's settings and, for an install, the scripts
 * of the folder and its packages. The editor asks the user to trust the folder instead; once it is trusted, the page
 * offers the command again.
 */
function typeInTerminal(command: string, cwd?: vscode.Uri) {
	if (!vscode.workspace.isTrusted) {
		void vscode.commands.executeCommand('workbench.trust.manage');
		return;
	}
	const terminal = vscode.window.createTerminal({ name: 'Vue', cwd });
	terminal.show();
	terminal.sendText(command, false);
}

/**
 * What the page says first depends on this: no Vue project, one whose packages are not installed, or a working one.
 */
async function inspectWorkspace(): Promise<Workspace> {
	const manifests = await findManifests();
	const jsons = await Promise.all(manifests.map(readJson));
	for (const [i, manifest] of manifests.entries()) {
		const json = jsons[i];
		if (!json?.dependencies?.vue && !json?.devDependencies?.vue) {
			continue;
		}
		const folder = vscode.Uri.joinPath(manifest, '..');
		// Packages can be installed in a parent folder (workspaces), so look upward to the workspace folder.
		const root = vscode.workspace.getWorkspaceFolder(manifest)?.uri ?? folder;
		for (let dir = folder;; dir = vscode.Uri.joinPath(dir, '..')) {
			const installed = await readJson(vscode.Uri.joinPath(dir, 'node_modules/vue/package.json'));
			if (typeof installed?.version === 'string') {
				const component = await findComponent(folder);
				// Any text can stand there; the page shows it only if it is a version, so that a folder cannot
				// write its own sentences into the page.
				const version = versionShape.test(installed.version) ? installed.version : undefined;
				return { state: 'ready', version, component };
			}
			if (dir.path.length <= root.path.length) {
				break;
			}
		}
		let install = 'npm install';
		for (
			const [lockfile, command] of Object.entries({
				'pnpm-lock.yaml': 'pnpm install',
				'yarn.lock': 'yarn install',
				'bun.lock': 'bun install',
				'bun.lockb': 'bun install',
			})
		) {
			if (await exists(vscode.Uri.joinPath(root, lockfile)) || await exists(vscode.Uri.joinPath(folder, lockfile))) {
				install = command;
				break;
			}
		}
		return { state: 'notInstalled', folder, install };
	}
	return { state: 'empty' };
}

/**
 * The `package.json` files of each workspace folder and of the folders up to two levels below it (`apps/web`,
 * `packages/ui`), nearest first. No search: a search walks the whole tree, and follows links into the packages of a
 * workspace (#6518). Folders starting with a dot, `node_modules` and links are not entered.
 *
 * The folders of a level are read all at once: each read is a round trip through the editor, and over a remote
 * connection one after another they add up to seconds.
 */
async function findManifests() {
	const manifests: vscode.Uri[] = [];
	let level = (vscode.workspace.workspaceFolders ?? []).map(folder => folder.uri);
	for (let depth = 0; level.length; depth++) {
		const read = await Promise.all(level.map(async dir => {
			const manifest = vscode.Uri.joinPath(dir, 'package.json');
			const [found, entries] = await Promise.all([
				exists(manifest),
				depth < 2 ? Promise.resolve(vscode.workspace.fs.readDirectory(dir)).catch(() => []) : [],
			]);
			return { manifest: found ? manifest : undefined, entries, dir };
		}));
		manifests.push(...read.flatMap(({ manifest }) => manifest ? [manifest] : []));
		level = read.flatMap(({ entries, dir }) =>
			entries
				.filter(([name, type]) =>
					type === vscode.FileType.Directory && name !== 'node_modules' && !name.startsWith('.')
				)
				.map(([name]) => vscode.Uri.joinPath(dir, name))
		);
	}
	return manifests;
}

/**
 * A component to open: the root component at one of the places that Vite and Nuxt templates put it, or a `.vue` file
 * already open in the folder. Not found, the page offers a sample instead.
 */
async function findComponent(folder: vscode.Uri) {
	const places = ['src/App.vue', 'app.vue', 'app/app.vue'].map(path => vscode.Uri.joinPath(folder, path));
	const found = await Promise.all(places.map(exists));
	const place = places.find((_, i) => found[i]);
	if (place) {
		return place;
	}
	return vscode.workspace.textDocuments.find(doc =>
		doc.uri.scheme === folder.scheme
		&& doc.uri.path.endsWith('.vue')
		&& doc.uri.path.startsWith(folder.path + '/')
		&& !doc.uri.path.includes('/node_modules/')
	)?.uri;
}

async function readJson(uri: vscode.Uri) {
	try {
		return JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(uri)));
	}
	catch {}
}

async function exists(uri: vscode.Uri) {
	try {
		await vscode.workspace.fs.stat(uri);
		return true;
	}
	catch {
		return false;
	}
}

function getWelcomeHtml(context: vscode.ExtensionContext, firstRun: boolean) {
	// The page's style and scripts are files of their own, in `welcome/`; they are put into the page as they are.
	const asset = (name: string) => new Html(fs.readFileSync(path.join(context.extensionPath, 'welcome', name), 'utf8'));
	// Pictures go in as data, so the page needs neither the network nor access to local files for them.
	const picture = (name: string) =>
		'data:image/png;base64,' + fs.readFileSync(path.join(context.extensionPath, 'welcome', name)).toString('base64');
	const { version, displayName } = context.extension.packageJSON;

	// The page's policy: of scripts and styles, only its own apply, as only they carry this nonce, and it loads
	// nothing but the files named above. Vue compiles the live example's template into a function while it is
	// typed, which needs 'unsafe-eval'.
	const nonce = crypto.randomBytes(16).toString('base64');
	const policy = [
		`default-src 'none'`,
		`script-src 'nonce-${nonce}' 'unsafe-eval'`,
		`style-src 'nonce-${nonce}'`,
		`img-src data: ${tourPicture}`,
		`connect-src ${sponsorsFile}`,
	].join('; ');

	// Every variant that depends on the workspace is in the page from the start; `data-when` names the states it shows
	// in, `data-fill` the text the extension sends for it. Until it does, the page says it is looking.
	const status = html`<div class="status"><i></i><span data-when="looking">Looking at this workspace…</span><span
			data-when="component sample" hidden><span data-fill="vue">Vue</span> found in this project. Everything is
			working.</span><span data-when="restricted-component restricted-sample" hidden><span data-fill="vue">Vue</span>
			found in this project. The language server starts once you trust the folder.</span><span
			data-when="install restricted-install" hidden>This is a Vue project, but its packages are not installed
			yet.</span><span data-when="create" hidden>The extension is installed and working. There is no Vue project
			open yet.</span><span data-when="restricted-create" hidden>The extension is installed, and its language server
			starts once you trust the folder. There is no Vue project open yet.</span></div>`;
	const sampleLink = html`<a class="button ghost" href="#" data-send="sample">Or open a sample file</a>`;
	const actions = [
		{ when: 'looking', title: 'Looking at this workspace', text: html`One moment.`, buttons: html`` },
		{
			when: 'component',
			title: 'Open your component',
			text:
				html`Opens <code data-fill="path"></code>. Type <code>&lt;</code> inside the template and watch the suggestions appear.`,
			buttons: html`<button data-send="next">Open it</button>${sampleLink}`,
		},
		{
			when: 'restricted-component',
			title: 'Open your component',
			text:
				html`Opens <code data-fill="path"></code>. Once you trust the folder, type <code>&lt;</code> inside the template and watch the suggestions appear.`,
			buttons: html`<button data-send="next">Open it</button>${sampleLink}`,
		},
		{
			when: 'sample restricted-sample',
			title: 'Open a sample component',
			text: html`A small commented <code>.vue</code> file opens next to this page. Nothing is saved until you save it.`,
			buttons: html`<button data-send="next">Open the sample</button>`,
		},
		{
			when: 'install',
			title: 'Install the packages',
			text:
				html`Red underlines everywhere? That is why. This puts <code data-fill="install"></code> into a terminal. Press Enter to run it.`,
			buttons: html`<button data-send="next">Put it in a terminal</button>${sampleLink}`,
		},
		{
			when: 'restricted-install',
			title: 'Install the packages',
			text:
				html`VS Code is in Restricted Mode in this folder, and installing runs scripts from it. Trust the folder, and this puts <code data-fill="install"></code> into a terminal.`,
			buttons: html`<button data-send="next">Trust this folder</button>${sampleLink}`,
		},
		{
			when: 'create',
			title: 'Create your first project',
			text:
				html`This puts <code>${createProjectCommand}</code> into a terminal. Press Enter and answer the questions. It needs <a href="https://nodejs.org/" target="_blank">Node.js</a>. When it is done, open the new folder with File &gt; Open Folder.`,
			buttons: html`<button data-send="next">Put it in a terminal</button>${sampleLink}`,
		},
		{
			when: 'restricted-create',
			title: 'Create your first project',
			text:
				html`VS Code is in Restricted Mode in this folder. Trust the folder, and this puts <code>${createProjectCommand}</code> into a terminal.`,
			buttons: html`<button data-send="next">Trust this folder</button>${sampleLink}`,
		},
	].map(action =>
		html`<div class="action" data-when="${action.when}"${action.when === 'looking' ? '' : html` hidden`}>
			<div>
				<h3>${action.title}</h3>
				<p>${action.text}</p>
			</div>
			<div class="buttons">${action.buttons}</div>
		</div>`
	);

	const start = html`
	<section id="stage">
		<div id="playground">
			<div class="pane">
				<div class="bar"><i></i><i></i><i></i><span>Hello.vue</span><b>you can edit this</b></div>
				<div class="editor">
					<pre class="fixed" aria-label="The script of this component, read only">&lt;<b class="t">script</b> <b class="a">setup</b>&gt;
<b class="k">const</b> <b class="v" data-ref="name">name</b> = ref(<b class="s">'world'</b>)<i class="now" id="now-name"></i>
<b class="k">const</b> <b class="v" data-ref="count">count</b> = ref(<b class="s">0</b>)<i class="now" id="now-count"></i>
&lt;/<b class="t">script</b>&gt;

&lt;<b class="t">template</b>&gt;</pre>
					<div class="code">
						<pre id="paint" aria-hidden="true"></pre>
						<textarea id="code" spellcheck="false" aria-label="Vue template, editable"></textarea>
					</div>
					<pre class="fixed">&lt;/<b class="t">template</b>&gt;</pre>
				</div>
				<p id="hint"></p>
				<div class="tries">
					<span>Try:</span>
					<button data-try="shout">Shout the name</button>
					<button data-try="after">Say something after 3 clicks</button>
					<button data-try="repeat">Repeat it</button>
					<a href="#" id="reset">Start over</a>
				</div>
			</div>
			<div class="pane result">
				<div class="bar"><span>Result</span><b class="live">live</b></div>
				<div id="app"></div>
			</div>
		</div>
		<p id="offline" hidden>The live example needs a network connection. Everything else works.</p>
		<p class="note">This is Vue: you describe the page once, and it keeps itself up to date. Nobody tells it to
			update.</p>
	</section>

	<section>
		<h2>Now do it in your own editor</h2>
		<div class="window">
		<div class="bar"><i></i><i></i><i></i><span data-fill="file">Hello.vue</span><b>your editor</b></div>
		${actions}
		<p class="note left">Then try these three things. The sample file has them numbered and waiting for you.</p>
		<div class="demos">
			<div class="demo">
				<div class="screen complete">
					<span class="ln">&lt;<b class="t" data-type>My</b><i class="caret"></i></span>
					<ul><li class="on">MyButton</li><li>MyDialog</li><li>MyList</li></ul>
				</div>
				<h3>1. Type <code>&lt;</code> in the template</h3>
				<p>A list of tags and of your components appears. Pick one with Enter.</p>
			</div>
			<div class="demo">
				<div class="screen mistake">
					<span class="ln"><b class="m">{{</b> <u data-type>cuont</u> <b class="m">}}</b></span>
					<span class="tip">Did you mean 'count'?</span>
				</div>
				<h3>2. Misspell a name on purpose</h3>
				<p>It gets a red underline before you run anything. Hover to read why.</p>
			</div>
			<div class="demo">
				<div class="screen jump">
					<span class="ln">const <b class="v target">count</b> = ref(0)</span>
					<span class="ln"><b class="m">{{</b> <b class="v source">count</b> <b class="m">}}</b></span>
				</div>
				<h3>3. Hold <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> and click a name</h3>
				<p>You land where it is defined. <kbd>F2</kbd> renames it everywhere.</p>
			</div>
		</div>
		</div>
		<a class="tour" href="https://www.youtube.com/watch?v=RcPcO4_Ct_U" target="_blank">
			<div class="shot play">
				<img src="${tourPicture}" alt="" loading="lazy">
			</div>
			<div class="caption">
				<h3>There is much more. Watch the tour.</h3>
				<p>Alexander Lichter made this video to show what else the extension does for you, feature by
					feature.</p>
				<span class="go">Watch &ldquo;More Features of Vue's VS Code Extension&rdquo; on YouTube</span>
			</div>
		</a>
	</section>`;

	const onward = html`
	<section>
		<h2>Where to go from here</h2>
		<div class="doors">
			<div class="door learn">
				<h3>Learn Vue step by step</h3>
				<p>The official tutorial runs in your browser. Nothing to
					install.</p>
				<a class="button" href="https://vuejs.org/tutorial/" target="_blank">Open the tutorial</a>
				<div class="apps">
					<a href="https://vuejs.org/guide/quick-start.html" target="_blank">Quick start</a>
					<a href="https://vuejs.org/guide/introduction.html" target="_blank">The guide</a>
					<a href="https://vuejs.org/examples/" target="_blank">Examples</a>
					<a href="https://play.vuejs.org/" target="_blank">Playground</a>
					<a href="https://vuejs.org/api/" target="_blank">API reference</a>
				</div>
			</div>
			<div class="door people">
				<svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z" /></svg>
				<h3>You are not learning alone</h3>
				<p>Ask anything on Discord and talk to people live. Beginners' questions are welcome, and it is the
					fastest way to get unstuck.</p>
				<a class="button" href="https://discord.com/invite/vue" target="_blank"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z" /></svg> Join the Discord</a>
				<nav class="apps">
					<a href="https://github.com/vuejs/core/discussions" target="_blank"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" /></svg> Discussions</a>
					<a href="https://x.com/vuejs" target="_blank"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z" /></svg> @vuejs</a>
					<a href="https://bsky.app/profile/vuejs.org" target="_blank"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 10.8c-1.087-2.114-4.046-6.053-6.798-7.995C2.566.944 1.561 1.266.902 1.565.139 1.908 0 3.08 0 3.768c0 .69.378 5.65.624 6.479.815 2.736 3.713 3.66 6.383 3.364.136-.02.275-.039.415-.056-.138.022-.276.04-.415.056-3.912.58-7.387 2.005-2.83 7.078 5.013 5.19 6.87-1.113 7.823-4.308.953 3.195 2.05 9.271 7.733 4.308 4.267-4.308 1.172-6.498-2.74-7.078a8.741 8.741 0 0 1-.415-.056c.14.017.279.036.415.056 2.67.297 5.568-.628 6.383-3.364.246-.828.624-5.79.624-6.478 0-.69-.139-1.861-.902-2.206-.659-.298-1.664-.62-4.3 1.24C16.046 4.748 13.087 8.687 12 10.8Z" /></svg> Bluesky</a>
					<a href="https://news.vuejs.org/" target="_blank"><svg class="ico line" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18v12H3z M3 7l9 6 9-6" /></svg> Newsletter</a>
					<a href="https://events.vuejs.org/meetups" target="_blank"><svg class="ico line" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11z M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" /></svg> Meetups</a>
					<a href="https://vuejs.org/about/community-guide.html" target="_blank"><svg class="ico line" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14 M13 6l6 6-6 6" /></svg> More</a>
				</nav>
			</div>
		</div>
	</section>`;

	const news = html`
	<section>
		<h2>What is new in ${releaseNotes.version}</h2>
		<div class="shown">
			${
		releaseNotes.shown.map(item =>
			html`<figure><img src="${
				picture(item.picture)
			}" alt=""><figcaption><h3>${item.title}</h3><p>${item.text}</p></figcaption></figure>`
		)
	}
		</div>
		<div class="told">
			${releaseNotes.told.map(item => html`<div><h3>${item.title}</h3><p>${item.text}</p></div>`)}
		</div>
		<a class="onward" href="${releaseNotes.url}" target="_blank">Read the full release notes</a>
		<p class="note left aside">New here? <a href="https://www.youtube.com/watch?v=RcPcO4_Ct_U" target="_blank">Watch the
				video tour</a> of the extension.</p>
	</section>`;

	const example = html`
	<script nonce="${nonce}">${asset('playground.js')}</script>
	<script nonce="${nonce}" src="${vueRuntime.url}" integrity="${vueRuntime.integrity}" crossorigin="anonymous"></script>`;

	const startHeader = html`
		<header>
			<h1>Hello, <span id="greet">world</span>.</h1>
			<input id="who" placeholder="Type your name" autocomplete="off" spellcheck="false" maxlength="24"
				aria-label="Your name">
			<p class="lead">Welcome to Vue. Type your name, and watch the code below.</p>
			${status}
		</header>`;
	const newsHeader = html`
		<header>
			<h1>Vue, <span>updated</span>.</h1>
			<p class="lead">Here is what changed. <a href="#" data-show="start">New to
					Vue? Start here.</a></p>
			${status}
		</header>`;

	return html`
<!DOCTYPE html>
<html lang="en">

<head>
	<meta charset="UTF-8">
	<meta http-equiv="Content-Security-Policy" content="${policy}">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<title>${displayName}</title>
	<script nonce="${nonce}">${asset('page.js')}</script>
	<style nonce="${nonce}">${asset('welcome.css')}</style>
</head>

<body data-view="${firstRun ? 'start' : 'news'}">
	<div id="bubbles" aria-hidden="true"></div>
	<nav id="menu">
		<a class="home" href="#" title="${displayName} ${version}" data-show><svg role="img" aria-label="Vue logo" width="22" height="22" version="1.1" viewBox="0 0 261.76 226.69"
			xmlns="http://www.w3.org/2000/svg">
			<g transform="matrix(1.3333 0 0 -1.3333 -76.311 313.34)">
				<g transform="translate(178.06 235.01)">
					<path d="m0 0-22.669-39.264-22.669 39.264h-75.491l98.16-170.02 98.16 170.02z" fill="#41b883" />
				</g>
				<g transform="translate(178.06 235.01)">
					<path d="m0 0-22.669-39.264-22.669 39.264h-36.227l58.896-102.01 58.896 102.01z" fill="#34495e" />
				</g>
			</g>
		</svg></a>
		<a href="#" data-show="start">Get started</a>
		<a href="#" data-show="news">What is new</a>
	</nav>
	<main>
		<div class="view" data-view="start">
			${startHeader}
			${start}
		</div>
		<div class="view" data-view="news">
			${newsHeader}
			${news}
		</div>
		${onward}

		<section id="sponsors">
			<svg width="0" height="0" aria-hidden="true">
				<filter id="liquid">
					<feGaussianBlur in="SourceGraphic" stdDeviation="11" />
					<feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 26 -11" />
				</filter>
			</svg>
			<div id="goo" aria-hidden="true"><i id="pill"></i></div>
			<a id="sponsor" class="button" href="https://github.com/sponsors/johnsoncodehk" target="_blank">&#9829;
				Become a sponsor</a>
			<h2 id="sponsors-title">Our sponsors</h2>
			<p id="sponsors-text">This project is made possible thanks to our generous sponsors.</p>
			<div id="sponsors-container" class="sponsors-card" data-file="${sponsorsFile}" hidden></div>
		</section>

		<footer>
			<label>
				<input type="checkbox" id="show-updates" ${
		context.globalState.get<boolean>('vue.showUpdates', true) ? 'checked' : ''
	}>
				Show this page on update
			</label>
			<nav>
				<a href="https://vuejs.org/" target="_blank">vuejs.org</a>
				<a href="https://github.com/vuejs/language-tools" target="_blank">GitHub</a>
				<a href="https://github.com/vuejs/language-tools/releases" target="_blank">Releases</a>
				<a href="https://github.com/vuejs/language-tools/issues" target="_blank">Report a problem</a>
			</nav>
		</footer>
	</main>

	<script nonce="${nonce}">${asset('sponsors.js')}</script>
	${example}
</body>

</html>`.text;
}
