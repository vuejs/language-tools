import * as vscode from 'vscode';
import { config } from './config';

const popVersion = '3.3.0';

// What the page shows after an update: the highlights of this version, written here so that they are part
// of the page and not a site loaded into it. Rewritten with each minor version, like `popVersion`.
const releaseNotes = {
	version: '3.4',
	url: 'https://github.com/vuejs/language-tools/releases/tag/v3.4.0',
	// TODO before release: the pictures are in a draft gist; move them next to the published notes.
	pictures: 'https://gist.githubusercontent.com/johnsoncodehk/24632dd3edba785649165fb73c809dcc/raw/',
	shown: [
		{
			picture: 'grammar.png',
			title: 'Highlighting that parses instead of guessing',
			text:
				'An <code>as</code> or <code>instanceof</code> in a directive no longer breaks the colors after it. The grammar is now a recursive-descent TextMate grammar, generated with Monogram: of 154 test files, 65 are highlighted better and none worse.',
		},
		{
			picture: 'hover-vscode.png',
			title: 'Rich hover, redesigned',
			text:
				'The component hover has a clearer layout, and now also works in editors that cannot show HTML. Still opt-in: <code>vue.hover.rich</code>.',
		},
		{
			picture: 'restricted.png',
			title: 'Colors in Restricted Mode',
			text:
				'A <code>.vue</code> file is highlighted before you trust the workspace. The language server still waits for your trust.',
		},
	],
	told: [
		{
			title: '<code>vModelPropName</code>',
			text: 'Tell the type checker which prop <code>v-model</code> binds for a tag. Made for custom elements.',
		},
		{
			title: 'Vapor mode directives',
			text: 'Custom directives in Vapor components are type-checked in the shape Vue 3.6 calls them.',
		},
		{
			title: 'Incremental builds you can trust',
			text: '<code>vue-tsc</code> discards build info written by another version or with other options.',
		},
	],
};

const createProjectCommand = 'npm create vue@latest';

// The page's live example runs this exact build of Vue; the hash makes the webview refuse any other file.
const vueRuntime = {
	url: 'https://cdn.jsdelivr.net/npm/vue@3.5.40/dist/vue.global.prod.js',
	integrity: 'sha384-yjSqnKX+01fhYzLUMRlCkMrHMTdKxwYcGIk5HZ6ug+4nfJn10+F7YsKRuGR5kQac',
};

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
	| { state: 'ready'; version: string; component: vscode.Uri | undefined };

let panel: vscode.WebviewPanel | undefined;

export function activate(context: vscode.ExtensionContext) {
	const lastShown = context.globalState.get<string>('vue.welcome');
	if (
		config.welcome.show
		&& context.globalState.get<boolean>('vue.showUpdates', true)
		&& lastShown !== popVersion
	) {
		context.globalState.update('vue.welcome', popVersion);
		execute(context, lastShown === undefined);
	}
}

/**
 * @param firstRun the extension was just installed: the getting-started part comes first,
 * otherwise the news of the update does.
 */
export async function execute(context: vscode.ExtensionContext, firstRun = false) {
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
	current.onDidDispose(() => panel = undefined);
	const workspace = await inspectWorkspace();
	current.webview.html = getWelcomeHtml(context, firstRun, workspace);
	current.webview.onDidReceiveMessage(message => {
		switch (message.command) {
			case 'toggleShowUpdates':
				context.globalState.update('vue.showUpdates', message.value);
				break;
			case 'openUrl':
				vscode.env.openExternal(vscode.Uri.parse(message.url));
				break;
			case 'next':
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
				break;
			case 'sample':
				openSample();
				break;
		}
	});
}

async function openSample() {
	const document = await vscode.workspace.openTextDocument({ language: 'vue', content: sampleComponent });
	vscode.window.showTextDocument(document, vscode.ViewColumn.Beside);
}

/**
 * The command is typed into a terminal but not run: the user reads it and presses Enter.
 */
function typeInTerminal(command: string, cwd?: vscode.Uri) {
	const terminal = vscode.window.createTerminal({ name: 'Vue', cwd });
	terminal.show();
	terminal.sendText(command, false);
}

/**
 * What the page says first depends on this: no Vue project, one whose packages are not installed, or a working one.
 */
async function inspectWorkspace(): Promise<Workspace> {
	const manifests = await vscode.workspace.findFiles('**/package.json', '**/node_modules/**', 20);
	manifests.sort((a, b) => a.path.length - b.path.length);
	for (const manifest of manifests) {
		const json = await readJson(manifest);
		if (!json?.dependencies?.vue && !json?.devDependencies?.vue) {
			continue;
		}
		const folder = vscode.Uri.joinPath(manifest, '..');
		// Packages can be installed in a parent folder (workspaces), so look upward to the workspace folder.
		const root = vscode.workspace.getWorkspaceFolder(manifest)?.uri ?? folder;
		for (let dir = folder;; dir = vscode.Uri.joinPath(dir, '..')) {
			const installed = await readJson(vscode.Uri.joinPath(dir, 'node_modules/vue/package.json'));
			if (typeof installed?.version === 'string') {
				const [component] = [
					...await vscode.workspace.findFiles(new vscode.RelativePattern(folder, 'src/App.vue'), null, 1),
					...await vscode.workspace.findFiles(new vscode.RelativePattern(folder, '**/*.vue'), '**/node_modules/**', 1),
				];
				return { state: 'ready', version: installed.version, component };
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

function getWelcomeHtml(context: vscode.ExtensionContext, firstRun: boolean, workspace: Workspace) {
	const { version, displayName } = context.extension.packageJSON;

	const workspaceStatus = workspace.state === 'ready'
		? { ok: true, text: `Vue ${workspace.version} found in this project. Everything is working.` }
		: workspace.state === 'notInstalled'
		? { ok: false, text: 'This is a Vue project, but its packages are not installed yet.' }
		: { ok: true, text: 'The extension is installed and working. There is no Vue project open yet.' };

	const file = workspace.state === 'ready' && workspace.component
		? vscode.workspace.asRelativePath(workspace.component).split('/').pop()!
		: 'Hello.vue';
	const next = workspace.state === 'ready'
		? workspace.component
			? {
				title: 'Open your component',
				text: 'Opens <code>' + escapeHtml(vscode.workspace.asRelativePath(workspace.component))
					+ '</code>. Type <code>&lt;</code> inside the template and watch the suggestions appear.',
				button: 'Open it',
			}
			: {
				title: 'Open a sample component',
				text: 'A small commented <code>.vue</code> file opens next to this page. Nothing is saved until you save it.',
				button: 'Open the sample',
			}
		: workspace.state === 'notInstalled'
		? {
			title: 'Install the packages',
			text: 'Red underlines everywhere? That is why. This puts <code>' + workspace.install
				+ '</code> into a terminal. Press Enter to run it.',
			button: 'Put it in a terminal',
		}
		: {
			title: 'Create your first project',
			text: 'This puts <code>' + createProjectCommand
				+ '</code> into a terminal. Press Enter and answer the questions. It needs <a href="https://nodejs.org/" target="_blank">Node.js</a>. When it is done, open the new folder with File &gt; Open Folder.',
			button: 'Put it in a terminal',
		};

	const start = /* HTML */ `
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
		<div class="bar"><i></i><i></i><i></i><span>${escapeHtml(file)}</span><b>your editor</b></div>
		<div class="action">
			<div>
				<h3>${next.title}</h3>
				<p>${next.text}</p>
			</div>
			<div class="buttons">
				<button onclick="send('next')">${next.button}</button>
				${
		workspace.state === 'ready' && !workspace.component
			? ''
			: '<a class="button ghost" href="#" onclick="event.preventDefault(); send(\'sample\')">Or open a sample file</a>'
	}
			</div>
		</div>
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
				<img src="https://i.ytimg.com/vi/RcPcO4_Ct_U/maxresdefault.jpg" alt="" loading="lazy">
			</div>
			<div class="caption">
				<h3>There is much more. Watch the tour.</h3>
				<p>Alexander Lichter made this video to show what else the extension does for you, feature by
					feature.</p>
				<span class="go">Watch &ldquo;More Features of Vue's VS Code Extension&rdquo; on YouTube</span>
			</div>
		</a>
	</section>`;

	const onward = /* HTML */ `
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

	const news = /* HTML */ `
	<section>
		<h2>What is new in ${releaseNotes.version}</h2>
		<div class="shown">
			${
		releaseNotes.shown.map(item =>
			'<figure><img src="' + releaseNotes.pictures + item.picture + '" alt="" loading="lazy"><figcaption><h3>'
			+ item.title + '</h3><p>' + item.text + '</p></figcaption></figure>'
		).join('')
	}
		</div>
		<div class="told">
			${releaseNotes.told.map(item => '<div><h3>' + item.title + '</h3><p>' + item.text + '</p></div>').join('')}
		</div>
		<a class="onward" href="${releaseNotes.url}" target="_blank">Read the full release notes</a>
		<p class="note left aside">New here? <a href="https://www.youtube.com/watch?v=RcPcO4_Ct_U" target="_blank">Watch the
				video tour</a> of the extension.</p>
	</section>`;

	const example = /* HTML */ `
	<script>
		const initial = [
			'<h3>Hello, {{ name }}!</h3>',
			'',
			'<input v-model="name">',
			'',
			'<button @click="count++">',
			'  Clicked {{ count }} times',
			'</button>',
		].join('\\n');
		const code = document.getElementById('code');
		const paint = document.getElementById('paint');
		const hint = document.getElementById('hint');
		const greet = document.getElementById('greet');
		const who = document.getElementById('who');
		code.value = initial;

		// Colors the template: tags, attributes, strings, and the values inside {{ }}.
		function highlight(source) {
			return source
				.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
				.replace(
					/(&lt;[/]?)([a-zA-Z][a-zA-Z0-9-]*)|([@:]?[a-zA-Z][a-zA-Z-]*)=("[^"]*")|{{([^}]*)}}/g,
					(all, open, tag, attribute, string, inner) =>
						tag
							? open + '<b class="t">' + tag + '</b>'
							: attribute
							? '<b class="a">' + attribute + '</b>=<b class="s">' + string + '</b>'
							: '<b class="m">{{</b>'
								+ inner.replace(/&?[a-zA-Z_]+;?/g, word =>
									word[0] === '&' ? word : '<b class="v" data-v="' + word + '">' + word + '</b>')
								+ '<b class="m">}}</b>',
				);
		}
		function repaint() {
			paint.innerHTML = highlight(code.value) + '\\n';
		}
		code.addEventListener('scroll', () => {
			paint.style.transform = 'translate(' + -code.scrollLeft + 'px,' + -code.scrollTop + 'px)';
		});
		repaint();

		// Shows a value travelling from the code that names it to the place that displays it.
		function flow(name) {
			const result = document.querySelector('.pane.result');
			for (const token of paint.querySelectorAll('[data-v="' + name + '"]')) {
				token.classList.add('hot');
				setTimeout(() => token.classList.remove('hot'), 600);
				if (calm) {
					continue;
				}
				const from = token.getBoundingClientRect();
				const to = result.getBoundingClientRect();
				const beam = document.createElement('i');
				beam.className = 'beam';
				document.body.append(beam);
				beam.animate([
					{ transform: 'translate(' + (from.left + from.width / 2) + 'px,' + (from.top + from.height / 2) + 'px)', opacity: 1 },
					{ transform: 'translate(' + (to.left + 60) + 'px,' + (to.top + 90) + 'px) scale(0.3)', opacity: 0 },
				], { duration: 520, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' }).onfinish = () => beam.remove();
			}
			result.classList.add('hot');
			setTimeout(() => result.classList.remove('hot'), 600);
		}

		let greeted = false;
		function startPlayground() {
			const state = Vue.reactive({ name: 'world', count: 0 });
			let app;
			function render() {
				repaint();
				let compiled;
				try {
					compiled = Vue.compile(code.value);
				}
				catch {
					hint.textContent = 'Not valid yet. Keep typing, the last working version stays on the right.';
					return;
				}
				const next = Vue.createApp({ render: compiled, setup: () => Vue.toRefs(state) });
				next.config.errorHandler = () => {
					hint.textContent = 'That name does not exist here. Try name or count.';
				};
				hint.textContent = '';
				app?.unmount();
				app = next;
				app.mount('#app');
			}
			code.addEventListener('input', render);
			render();

			// The current value of each ref, beside its declaration.
			const show = (ref, value) => {
				const badge = document.getElementById('now-' + ref);
				badge.textContent = JSON.stringify(value);
				badge.classList.add('hot');
				setTimeout(() => badge.classList.remove('hot'), 600);
			};
			show('name', state.name);
			show('count', state.count);

			// "Try" buttons: each writes one small change into the template, a letter at a time, the way a
			// person would type it.
			const tries = {
				shout: text => text.includes('{{ name }}') ? text.replace('{{ name }}', '{{ name.toUpperCase() }}') : null,
				after: text => text + '\\n\\n<p v-if="count > 2">Nice, {{ name }}!</p>',
				repeat: text => text + '\\n\\n<p v-for="n in count">Click number {{ n }}</p>',
			};
			const buttons = [...document.querySelectorAll('[data-try]')];
			function write(target, after) {
				let from = 0;
				while (from < code.value.length && code.value[from] === target[from]) {
					from++;
				}
				const rest = code.value.slice(from);
				const added = target.slice(from, target.length - rest.length);
				let i = calm ? added.length : 0;
				buttons.forEach(button => button.disabled = true);
				(function type() {
					code.value = target.slice(0, from + i) + rest;
					render();
					if (i++ < added.length) {
						setTimeout(type, 28);
					}
					else {
						buttons.forEach(button => button.disabled = false);
						after();
					}
				})();
			}
			for (const button of buttons) {
				button.addEventListener('click', () => {
					// On a template that was changed too much to find the place, start from the original.
					const target = tries[button.dataset.try](code.value) ?? tries[button.dataset.try](initial);
					write(target, () => {
						button.classList.add('done');
						celebrate(button);
					});
				});
			}
			document.getElementById('reset').addEventListener('click', event => {
				event.preventDefault();
				code.value = initial;
				state.count = 0;
				buttons.forEach(button => button.classList.remove('done'));
				render();
			});

			// The headline and the box under it use the same value as the example.
			who.addEventListener('input', () => {
				state.name = who.value;
				if (!greeted) {
					greeted = true;
					celebrate(greet);
				}
			});
			Vue.watch(() => state.name, name => {
				greet.textContent = name || 'you';
				if (document.activeElement !== who) {
					who.value = name;
				}
				greet.classList.add('hot');
				setTimeout(() => greet.classList.remove('hot'), 350);
				show('name', name);
				flow('name');
			});
			Vue.watch(() => state.count, count => {
				show('count', count);
				flow('count');
			});
		}

		function playgroundUnavailable() {
			document.getElementById('playground').hidden = true;
			document.getElementById('offline').hidden = false;
			who.hidden = true;
		}
	</script>
	<script src="${vueRuntime.url}" integrity="${vueRuntime.integrity}" crossorigin="anonymous"
		onload="startPlayground()" onerror="playgroundUnavailable()"></script>`;

	const status = /* HTML */ `<div class="status ${
		workspaceStatus.ok ? '' : 'warn'
	}"><i></i>${workspaceStatus.text}</div>`;
	const startHeader = /* HTML */ `
		<header>
			<h1>Hello, <span id="greet">world</span>.</h1>
			<input id="who" placeholder="Type your name" autocomplete="off" spellcheck="false" maxlength="24"
				aria-label="Your name">
			<p class="lead">Welcome to Vue. Type your name, and watch the code below.</p>
			${status}
		</header>`;
	const newsHeader = /* HTML */ `
		<header>
			<h1>Vue, <span>updated</span>.</h1>
			<p class="lead">Here is what changed. <a href="#" onclick="event.preventDefault(); show('start')">New to
					Vue? Start here.</a></p>
			${status}
		</header>`;

	return /* HTML */ `
<!DOCTYPE html>
<html lang="en">

<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<title>${displayName}</title>
	<script>
		const vscode = acquireVsCodeApi();
		// Changes the view in place: nothing is loaded again. Without a view, or with the one already shown, it
		// goes back to the top.
		function show(view) {
			if (!view || document.body.dataset.view === view) {
				scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
				return;
			}
			const swap = () => {
				document.body.dataset.view = view;
				scrollTo(0, 0);
				// The page has another height now, so the bubbles are put where they belong on it.
				dispatchEvent(new Event('relayout'));
			};
			if (document.startViewTransition && !calm) {
				document.startViewTransition(swap);
			}
			else {
				swap();
			}
		}
		function send(command, value) {
			vscode.postMessage({ command, value, url: value });
		}
		const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
		function celebrate(element) {
			if (calm) {
				return;
			}
			const box = element.getBoundingClientRect();
			for (let i = 0; i < 18; i++) {
				const bit = document.createElement('i');
				bit.className = 'bit';
				bit.style.background = ['#42d392', '#647eff', '#ffffff'][i % 3];
				document.body.append(bit);
				const angle = Math.PI * 2 * i / 18;
				const far = 40 + Math.random() * 50;
				const x = box.left + Math.min(box.width / 2, 20);
				const y = box.top + Math.min(box.height / 2, 20);
				bit.animate([
					{ transform: 'translate(' + x + 'px,' + y + 'px) scale(1)', opacity: 1 },
					{
						transform: 'translate(' + (x + Math.cos(angle) * far) + 'px,' + (y + Math.sin(angle) * far + 30)
							+ 'px) scale(0)',
						opacity: 0,
					},
				], { duration: 700 + Math.random() * 300, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)' }).onfinish = () => bit.remove();
			}
		}
		addEventListener('DOMContentLoaded', () => {
			// A small screen plays like the real thing: the text is typed, then the editor answers.
			const play = demo => {
				const typed = demo.querySelector('[data-type]');
				const run = demo.run = (demo.run || 0) + 1;
				demo.classList.remove('play');
				void demo.offsetWidth;
				if (!typed || calm) {
					demo.classList.add('play');
					return;
				}
				const text = typed.dataset.type ||= typed.textContent;
				demo.classList.add('typing');
				let i = 0;
				(function type() {
					if (demo.run !== run) {
						return;
					}
					typed.textContent = text.slice(0, i);
					if (i++ < text.length) {
						setTimeout(type, 140);
					}
					else {
						demo.classList.remove('typing');
						demo.classList.add('play');
					}
				})();
			};
			const seen = new IntersectionObserver(entries => {
				for (const entry of entries) {
					if (entry.isIntersecting) {
						seen.unobserve(entry.target);
						setTimeout(play, [...entry.target.parentNode.children].indexOf(entry.target) * 450, entry.target);
					}
				}
			}, { threshold: 0.6 });
			for (const demo of document.querySelectorAll('.demo')) {
				seen.observe(demo);
				demo.addEventListener('pointerenter', () => play(demo));
			}
		});
		window.addEventListener('message', event => {
			if (event.data.url) {
				vscode.postMessage({ command: 'openUrl', url: event.data.url });
			}
		});
	</script>
	<style>
		:root {
			--green: #42d392;
			--blue: #647eff;
			--bg: #0a0d12;
			--fg: #e6edf3;
			--dim: #9aa7b4;
			--panel: #11161d;
			--line: #232b36;
			--mono: var(--vscode-editor-font-family), "SF Mono", Menlo, Consolas, monospace;
		}

		body.vscode-light {
			--bg: #f6f8fa;
			--fg: #16202b;
			--dim: #57636f;
			--panel: #ffffff;
			--line: #d8dee6;
			--green: #1fa971;
			--blue: #4a63e6;
		}

		* {
			box-sizing: border-box;
		}

		body {
			font-family: var(--vscode-font-family), -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
			font-size: 14px;
			line-height: 1.6;
			margin: 0;
			padding: 0 2rem 3rem;
			color: var(--fg);
			background:
				radial-gradient(60rem 34rem at 20% -8rem, color-mix(in srgb, var(--green) 22%, transparent), transparent 70%),
				radial-gradient(52rem 30rem at 95% -4rem, color-mix(in srgb, var(--blue) 24%, transparent), transparent 70%),
				radial-gradient(color-mix(in srgb, var(--fg) 9%, transparent) 1px, transparent 1px) 0 0 / 22px 22px,
				var(--bg);
			background-attachment: scroll, scroll, fixed, fixed;
			overflow-x: hidden;
		}

		main {
			max-width: 980px;
			margin: 0 auto;
		}

		@keyframes rise {
			from {
				opacity: 0;
				transform: translateY(18px);
			}
		}

		header > *,
		#stage {
			animation: rise 0.8s cubic-bezier(0.2, 0.7, 0.2, 1) backwards;
		}

		header > :nth-child(2) {
			animation-delay: 0.08s;
		}

		header > :nth-child(3) {
			animation-delay: 0.16s;
		}

		header > :nth-child(4) {
			animation-delay: 0.24s;
		}

		#stage {
			animation-delay: 0.32s;
		}

		header {
			padding: 3.5rem 0 2.5rem;
			text-align: center;
		}

		/* The menu floats over the page; the bubbles pass behind it. */
		#menu {
			position: fixed;
			top: 0.9rem;
			left: 50%;
			z-index: 5;
			display: flex;
			align-items: center;
			gap: 0.15rem;
			max-width: calc(100vw - 1.5rem);
			padding: 0.3rem;
			translate: -50% 0;
			border-radius: 999px;
			border: 1px solid color-mix(in srgb, var(--fg) 12%, transparent);
			background: color-mix(in srgb, var(--panel) 62%, transparent);
			backdrop-filter: blur(18px) saturate(1.6);
			box-shadow: 0 12px 40px -12px #000a, inset 0 1px 0 color-mix(in srgb, var(--fg) 10%, transparent);
			font-size: 0.86rem;
			pointer-events: auto;
			overflow-x: auto;
			white-space: nowrap;
			scrollbar-width: none;
		}

		#menu a {
			padding: 0.38rem 0.85rem;
			border-radius: 999px;
			color: var(--dim);
			font-weight: 550;
			transition: color 0.2s ease, background 0.2s ease;
		}

		#menu a:hover {
			color: var(--fg);
			text-decoration: none;
		}

		body[data-view="start"] #menu [data-show="start"],
		body[data-view="news"] #menu [data-show="news"] {
			color: #06140d;
			background: linear-gradient(120deg, var(--green), var(--blue));
		}

		#menu .home {
			display: inline-flex;
			padding: 0.3rem 0.5rem 0.3rem 0.7rem;
		}

		#menu + main {
			padding-top: 2.6rem;
		}

		/* One page, two views: the other one is not there until it is asked for. */
		body[data-view="start"] .view[data-view="news"],
		body[data-view="news"] .view[data-view="start"] {
			display: none;
		}

		::view-transition-old(root),
		::view-transition-new(root) {
			animation-duration: 0.28s;
		}

		h1 {
			margin: 1.25rem 0 0;
			font-size: clamp(3rem, 11vw, 7rem);
			line-height: 1;
			font-weight: 800;
			letter-spacing: -0.045em;
			overflow-wrap: anywhere;
		}

		h1 span {
			background: linear-gradient(100deg, var(--green), var(--blue));
			-webkit-background-clip: text;
			background-clip: text;
			color: transparent;
			filter: drop-shadow(0 0 28px color-mix(in srgb, var(--green) 45%, transparent));
			transition: filter 0.3s ease;
		}

		h1 span.hot {
			filter: drop-shadow(0 0 44px var(--green)) brightness(1.25);
		}

		#who {
			display: block;
			width: min(26rem, 100%);
			margin: 2rem auto 0;
			padding: 0.9rem 1.4rem;
			border-radius: 999px;
			border: 1px solid var(--line);
			outline: none;
			text-align: center;
			font: inherit;
			font-size: 1.15rem;
			color: var(--fg);
			background: color-mix(in srgb, var(--panel) 80%, transparent);
			backdrop-filter: blur(10px);
			box-shadow: 0 0 0 0 transparent;
			transition: border-color 0.2s ease, box-shadow 0.2s ease;
		}

		#who:focus {
			border-color: var(--green);
			box-shadow: 0 0 0 4px color-mix(in srgb, var(--green) 25%, transparent), 0 10px 40px -10px var(--green);
		}

		.lead {
			margin: 1rem auto 0;
			max-width: 32rem;
			color: var(--dim);
			font-size: 1.05rem;
		}

		.status {
			display: inline-flex;
			align-items: center;
			gap: 0.6rem;
			margin-top: 1.5rem;
			font-size: 0.9rem;
			color: var(--dim);
		}

		.status i {
			width: 0.5rem;
			height: 0.5rem;
			border-radius: 50%;
			background: var(--green);
		}

		.status.warn i {
			background: #f0b429;
			animation: none;
		}

		@keyframes pulse {
			from {
				box-shadow: 0 0 0 0 var(--green);
			}

			to {
				box-shadow: 0 0 0 0.6rem transparent;
			}
		}

		h2 {
			margin: 4.5rem 0 1.5rem;
			font-size: clamp(1.6rem, 4vw, 2.2rem);
			line-height: 1.15;
			font-weight: 750;
			letter-spacing: -0.025em;
		}

		h3 {
			margin: 0 0 0.3rem;
			font-size: 1.05rem;
			font-weight: 650;
		}

		p {
			margin: 0 0 0.75rem;
			color: var(--dim);
		}

		a {
			color: var(--blue);
			text-decoration: none;
		}

		code,
		kbd {
			font-family: var(--mono);
			font-size: 0.88em;
			padding: 0.12em 0.4em;
			border-radius: 5px;
			color: var(--fg);
			background: var(--panel);
			border: 1px solid var(--line);
		}

		button,
		a.button {
			display: inline-block;
			padding: 0.55rem 1.2rem;
			border: none;
			border-radius: 999px;
			font: inherit;
			font-weight: 650;
			cursor: pointer;
			color: #06140d;
			background: linear-gradient(100deg, var(--green), color-mix(in srgb, var(--green) 50%, var(--blue)));
			box-shadow: 0 6px 24px -6px var(--green);
			transition: transform 0.15s ease, box-shadow 0.15s ease;
		}

		button:hover,
		a.button:hover {
			transform: translateY(-2px);
			box-shadow: 0 10px 30px -6px var(--green);
		}

		a.button.ghost {
			color: var(--fg);
			background: var(--panel);
			border: 1px solid var(--line);
			box-shadow: none;
		}

		:focus-visible {
			outline: 2px solid var(--green);
			outline-offset: 3px;
		}

		/* The stage: an editor on the left, what it produces on the right. */
		#playground {
			display: grid;
			grid-template-columns: 1.2fr 1fr;
			border-radius: 16px;
			border: 1px solid var(--line);
			background: var(--panel);
			overflow: hidden;
			box-shadow:
				0 0 0 1px color-mix(in srgb, var(--green) 18%, transparent),
				0 40px 90px -30px color-mix(in srgb, var(--green) 55%, transparent),
				0 30px 80px -40px var(--blue);
		}

		.pane.result {
			border-left: 1px solid var(--line);
			background:
				radial-gradient(20rem 14rem at 80% 0, color-mix(in srgb, var(--blue) 14%, transparent), transparent),
				transparent;
			transition: box-shadow 0.4s ease;
		}

		.pane.result.hot {
			box-shadow: inset 0 0 0 1px var(--green), inset 0 0 50px color-mix(in srgb, var(--green) 22%, transparent);
		}

		.bar {
			display: flex;
			align-items: center;
			gap: 0.45rem;
			padding: 0.7rem 1rem;
			font-size: 0.8rem;
			color: var(--dim);
			border-bottom: 1px solid var(--line);
		}

		.bar i {
			width: 0.65rem;
			height: 0.65rem;
			border-radius: 50%;
			background: var(--line);
		}

		.bar span {
			margin-left: 0.3rem;
			font-family: var(--mono);
		}

		.bar b {
			margin-left: auto;
			font-weight: 500;
			color: var(--green);
		}

		.bar b.live::before {
			content: "";
			display: inline-block;
			width: 0.45rem;
			height: 0.45rem;
			margin-right: 0.4rem;
			border-radius: 50%;
			background: var(--green);
			animation: pulse 2s infinite;
		}

		.editor {
			font-family: var(--mono);
			font-size: 13.5px;
			line-height: 1.75;
		}

		/* The parts of the file that cannot be edited here: the script, and the template's own tags. */
		.fixed {
			margin: 0;
			padding: 0.9rem 1rem 0;
			font: inherit;
			color: var(--dim);
			white-space: pre;
			overflow: hidden;
		}

		.fixed:last-of-type {
			padding: 0 1rem 0.6rem;
		}

		.fixed b {
			font-weight: inherit;
		}

		.k {
			color: #ff7b8a;
		}

		body.vscode-light .k {
			color: #cf222e;
		}

		/* What a value is right now, shown beside the line that declares it. */
		.now {
			margin-left: 1.2rem;
			padding: 0.05rem 0.5rem;
			border-radius: 999px;
			font-style: normal;
			font-size: 12px;
			color: var(--green);
			background: color-mix(in srgb, var(--green) 14%, transparent);
			transition: box-shadow 0.4s ease, background 0.4s ease;
		}

		.now::before {
			content: "\\2192  ";
			opacity: 0.7;
		}

		.now.hot {
			background: color-mix(in srgb, var(--green) 40%, transparent);
			box-shadow: 0 0 16px var(--green);
		}

		.tries {
			display: flex;
			align-items: center;
			gap: 0.5rem;
			flex-wrap: wrap;
			padding: 0.8rem 1rem 1rem;
			border-top: 1px solid var(--line);
			font-size: 0.88rem;
			color: var(--dim);
		}

		.tries button {
			padding: 0.3rem 0.85rem;
			font-size: inherit;
			font-weight: 550;
			color: var(--fg);
			background: transparent;
			border: 1px solid color-mix(in srgb, var(--green) 55%, var(--line));
			box-shadow: none;
		}

		.tries button:hover {
			background: color-mix(in srgb, var(--green) 14%, transparent);
			box-shadow: none;
		}

		.tries button.done {
			color: #06140d;
			background: var(--green);
		}

		.tries button.done::before {
			content: "\\2713  ";
		}

		.tries button:disabled {
			opacity: 0.5;
			cursor: default;
		}

		.tries a {
			margin-left: auto;
			color: var(--dim);
		}

		.code {
			position: relative;
			min-height: 12rem;
			overflow: hidden;
		}

		#paint,
		#code {
			margin: 0;
			padding: 0.2rem 1rem 0.6rem 2.2rem;
			border: none;
			font: inherit;
			tab-size: 2;
			white-space: pre;
		}

		#paint {
			min-height: 100%;
			color: var(--fg);
			pointer-events: none;
		}

		#code {
			position: absolute;
			inset: 0;
			width: 100%;
			height: 100%;
			resize: none;
			outline: none;
			overflow: auto;
			color: transparent;
			caret-color: var(--green);
			background: transparent;
		}

		#code::selection {
			background: color-mix(in srgb, var(--blue) 40%, transparent);
		}

		#paint b,
		.screen b {
			font-weight: inherit;
		}

		.t {
			color: #ff7b8a;
		}

		.a {
			color: #d2a8ff;
		}

		.s {
			color: #a5d6ff;
		}

		.m {
			color: var(--dim);
		}

		.v {
			color: var(--green);
			border-radius: 4px;
			transition: background 0.4s ease, box-shadow 0.4s ease;
		}

		.v.hot {
			background: color-mix(in srgb, var(--green) 30%, transparent);
			box-shadow: 0 0 16px var(--green);
		}

		body.vscode-light .t {
			color: #cf222e;
		}

		body.vscode-light .a {
			color: #8250df;
		}

		body.vscode-light .s {
			color: #0a3069;
		}

		#hint {
			min-height: 1.7rem;
			margin: 0;
			padding: 0 1rem 0.6rem;
			font-size: 0.8rem;
		}

		#app {
			padding: 1.5rem;
		}

		#app h3 {
			font-size: 1.7rem;
			letter-spacing: -0.02em;
			margin-bottom: 0.9rem;
		}

		#app p {
			color: var(--fg);
		}

		#app input {
			display: block;
			width: 100%;
			margin-bottom: 1rem;
			padding: 0.55rem 0.8rem;
			border-radius: 10px;
			border: 1px solid var(--line);
			outline: none;
			font: inherit;
			color: var(--fg);
			background: var(--bg);
		}

		#app input:focus {
			border-color: var(--green);
		}

		#offline {
			text-align: center;
		}

		/* A light that travels from the value in the code to the place that shows it. */
		.beam,
		.bit {
			position: fixed;
			z-index: 10;
			top: 0;
			left: 0;
			pointer-events: none;
		}

		.beam {
			width: 10px;
			height: 10px;
			margin: -5px;
			border-radius: 50%;
			background: #fff;
			box-shadow: 0 0 12px 4px var(--green), 0 0 40px 12px color-mix(in srgb, var(--green) 60%, transparent);
		}

		.bit {
			width: 7px;
			height: 7px;
			border-radius: 2px;
		}

		.note {
			max-width: 34rem;
			margin: 2rem auto 0;
			text-align: center;
			font-size: 1.05rem;
		}

		.note.left {
			margin: 2rem 0 1.25rem;
			text-align: left;
		}

		.action {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 1.5rem;
			flex-wrap: wrap;
			padding: 1.5rem 1.75rem;
			border-radius: 16px;
			border: 1px solid color-mix(in srgb, var(--green) 45%, var(--line));
			background: linear-gradient(120deg, color-mix(in srgb, var(--green) 14%, var(--panel)), var(--panel) 60%);
			box-shadow: 0 24px 60px -34px var(--green);
			pointer-events: auto;
		}

		.action > div:first-child {
			flex: 1 1 18rem;
		}

		.action h3 {
			font-size: 1.35rem;
			letter-spacing: -0.015em;
		}

		.action p {
			margin: 0;
		}

		.buttons {
			display: flex;
			gap: 0.75rem;
			flex-wrap: wrap;
		}

		.action button {
			padding: 0.8rem 1.6rem;
			font-size: 1.05rem;
		}

		.doors {
			display: grid;
			grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
			gap: 1.25rem;
		}

		.door {
			display: flex;
			flex-direction: column;
			align-items: flex-start;
			padding: 1.75rem;
			border-radius: 16px;
			border: 1px solid var(--line);
			background: var(--panel);
			pointer-events: auto;
		}

		.door.people {
			border-color: transparent;
			background: linear-gradient(140deg, color-mix(in srgb, var(--green) 28%, var(--panel)), color-mix(in srgb, var(--blue) 32%, var(--panel)));
		}

		.door.people p {
			color: var(--fg);
			opacity: 0.85;
		}

		.door h3 {
			font-size: 1.5rem;
			letter-spacing: -0.02em;
			margin-bottom: 0.5rem;
		}

		.door .button {
			margin: 0.75rem 0 1.5rem;
		}

		.door nav {
			display: flex;
			gap: 0.4rem 1.1rem;
			flex-wrap: wrap;
			margin-top: auto;
			font-size: 0.92rem;
		}

		.door nav a {
			color: var(--fg);
			opacity: 0.75;
		}

		.ico {
			width: 1.1em;
			height: 1.1em;
			flex: none;
			fill: currentColor;
			vertical-align: -0.18em;
		}

		.ico.line {
			fill: none;
			stroke: currentColor;
			stroke-width: 1.8;
			stroke-linecap: round;
			stroke-linejoin: round;
		}

		.door {
			position: relative;
			overflow: hidden;
		}

		/* The Discord mark, large and faint in the corner of its card. */
		.mark {
			position: absolute;
			top: -1.5rem;
			right: -1.5rem;
			width: 11rem;
			height: 11rem;
			fill: var(--fg);
			opacity: 0.09;
			transform: rotate(-12deg);
			pointer-events: none;
		}

		.door .apps {
			gap: 0.5rem;
		}

		.door .apps a {
			display: inline-flex;
			align-items: center;
			gap: 0.45rem;
			padding: 0.35rem 0.8rem;
			border-radius: 999px;
			opacity: 1;
			border: 1px solid color-mix(in srgb, var(--fg) 22%, transparent);
			background: color-mix(in srgb, var(--bg) 35%, transparent);
			transition: transform 0.15s ease, border-color 0.15s ease;
		}

		.door .apps a:hover {
			transform: translateY(-2px);
			border-color: var(--fg);
			text-decoration: none;
		}

		.door nav a:hover {
			opacity: 1;
			text-decoration: underline;
		}

		/* Three small screens that play what the editor does. */
		.door.learn .apps {
			display: flex;
			flex-wrap: wrap;
			gap: 0.5rem;
		}

		.door.learn .apps a {
			color: var(--fg);
		}

		/* The way to the full release notes: one plain line, large enough to be the next thing to do. */
		.onward {
			display: block;
			padding: 1.4rem 0;
			border-top: 1px solid var(--line);
			border-bottom: 1px solid var(--line);
			font-size: 1.5rem;
			font-weight: 650;
			letter-spacing: -0.015em;
			color: var(--fg);
			transition: color 0.2s ease, padding 0.2s ease;
		}

		.onward::after {
			content: "\\2192";
			float: right;
			color: var(--green);
			transition: translate 0.2s ease;
		}

		.onward:hover {
			color: var(--green);
			text-decoration: none;
		}

		.onward:hover::after {
			translate: 6px 0;
		}

		.aside {
			margin-top: 1rem;
			font-size: 0.95rem;
		}

		/* What is new: the first item is as wide as the page, the others share a row. */
		.shown {
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 1.25rem;
		}

		.shown figure {
			margin: 0;
			overflow: hidden;
			border-radius: 16px;
			border: 1px solid var(--line);
			background: var(--panel);
			pointer-events: auto;
		}

		.shown figure:first-child {
			grid-column: 1 / -1;
			border-color: color-mix(in srgb, var(--green) 45%, var(--line));
			box-shadow: 0 30px 80px -40px var(--green);
		}

		.shown img {
			display: block;
			width: 100%;
			height: 15rem;
			object-fit: cover;
			object-position: left top;
			background: #181818;
		}

		/* The first picture is shown whole, at its own size, so its text can be read. */
		.shown figure:first-child img {
			height: auto;
		}

		.shown figure:last-child img {
			object-position: right top;
		}

		.shown figcaption {
			padding: 1.25rem 1.5rem 1.5rem;
		}

		.shown figure:first-child h3 {
			font-size: 1.6rem;
			letter-spacing: -0.02em;
		}

		.shown p,
		.told p {
			margin: 0.4rem 0 0;
		}

		.told {
			display: grid;
			grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
			gap: 1.5rem;
			margin: 2rem 0 2.5rem;
		}

		.told h3 {
			font-size: 1rem;
		}

		@media (max-width: 640px) {
			.shown {
				grid-template-columns: 1fr;
			}
		}

		/* The next step and the three things to try sit in one editor window. */
		.window {
			overflow: hidden;
			border-radius: 18px;
			border: 1px solid color-mix(in srgb, var(--green) 45%, var(--line));
			background: var(--panel);
			box-shadow: 0 30px 80px -40px var(--green);
			pointer-events: auto;
		}

		.window .action {
			border: none;
			border-bottom: 1px solid var(--line);
			border-radius: 0;
			box-shadow: none;
		}

		.window .note {
			margin: 1.4rem 1.75rem 0;
		}

		.window .demos {
			padding: 1.25rem 1.75rem 1.75rem;
		}

		.window .demo:hover .screen {
			transform: none;
		}

		.window .screen {
			background: color-mix(in srgb, var(--panel) 55%, transparent);
		}

		/* While a small screen is still being typed into, what the editor answers is not there yet. */
		.demo.typing ul,
		.demo.typing .tip {
			visibility: hidden;
		}

		.demo.typing u {
			text-decoration-color: transparent;
		}

		.demos {
			display: grid;
			grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
			gap: 1.25rem;
		}

		.demo p {
			margin: 0;
		}

		.screen {
			position: relative;
			height: 9.5rem;
			margin-bottom: 1rem;
			padding: 1.1rem 1.2rem;
			border-radius: 14px;
			border: 1px solid var(--line);
			background: var(--panel);
			font-family: var(--mono);
			font-size: 13.5px;
			overflow: hidden;
			transition: border-color 0.2s ease, transform 0.2s ease;
		}

		.demo:hover .screen {
			transform: translateY(-3px);
			border-color: var(--green);
		}

		.screen .ln {
			display: block;
			line-height: 2;
		}

		.caret {
			display: inline-block;
			width: 2px;
			height: 1.1em;
			margin-left: 1px;
			vertical-align: text-bottom;
			background: var(--green);
			animation: blink 1s steps(2) infinite;
		}

		@keyframes blink {
			50% {
				opacity: 0;
			}
		}

		.complete ul {
			list-style: none;
			margin: 0.3rem 0 0 0.6rem;
			padding: 0.3rem;
			width: 9.5rem;
			border-radius: 8px;
			border: 1px solid var(--line);
			background: var(--bg);
			box-shadow: 0 10px 30px -10px #000;
			animation: none;
		}

		.complete li {
			padding: 0 0.5rem;
			border-radius: 5px;
			line-height: 1.7;
			color: var(--dim);
		}

		.complete li.on {
			color: var(--fg);
			background: color-mix(in srgb, var(--blue) 35%, transparent);
		}

		@keyframes pop {
			0%,
			12% {
				opacity: 0;
				transform: translateY(-6px) scale(0.97);
			}

			20%,
			88% {
				opacity: 1;
				transform: none;
			}

			100% {
				opacity: 0;
			}
		}

		.demo.play .complete ul,
		.demo.play .tip {
			animation: appear 0.5s cubic-bezier(0.2, 0.8, 0.2, 1) 0.25s backwards;
		}

		.demo.play .jump .target {
			animation: arrive 1.6s ease 0.7s both;
		}

		@keyframes appear {
			from {
				opacity: 0;
				transform: translateY(-8px) scale(0.96);
			}
		}

		@keyframes arrive {
			0%,
			100% {
				background: transparent;
				box-shadow: none;
			}

			30%,
			70% {
				background: color-mix(in srgb, var(--green) 30%, transparent);
				box-shadow: 0 0 16px var(--green);
			}
		}

		.mistake u {
			text-decoration: underline wavy #ff5d6c;
			text-decoration-thickness: 1.5px;
			text-underline-offset: 4px;
		}

		.tip {
			display: inline-block;
			margin-top: 0.7rem;
			padding: 0.3rem 0.7rem;
			border-radius: 8px;
			border: 1px solid var(--line);
			font-size: 12.5px;
			color: var(--fg);
			background: var(--bg);
			box-shadow: 0 10px 30px -10px #000;
			animation: none;
		}

		.jump .source {
			text-decoration: underline;
			text-underline-offset: 4px;
			cursor: pointer;
		}

		.jump .target {
			animation: none;
		}

		@keyframes land {
			0%,
			35% {
				background: transparent;
				box-shadow: none;
			}

			45%,
			80% {
				background: color-mix(in srgb, var(--green) 30%, transparent);
				box-shadow: 0 0 16px var(--green);
			}

			100% {
				background: transparent;
			}
		}

		.showcase {
			display: grid;
			grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
			gap: 1.25rem;
		}

		.feature {
			display: block;
			overflow: hidden;
			border-radius: 14px;
			border: 1px solid var(--line);
			color: var(--fg);
			background: var(--panel);
			transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
		}

		.feature:hover {
			transform: translateY(-3px);
			border-color: var(--green);
			box-shadow: 0 20px 50px -24px var(--green);
		}

		/* The video tour: its picture on the left, what it is on the right. */
		.tour {
			display: grid;
			grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
			align-items: center;
			margin-top: 2.5rem;
			overflow: hidden;
			border-radius: 16px;
			border: 1px solid var(--line);
			color: var(--fg);
			background: var(--panel);
			transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
		}

		.tour:hover {
			transform: translateY(-3px);
			border-color: var(--green);
			box-shadow: 0 24px 60px -30px var(--green);
		}

		.tour .shot {
			border-bottom: none;
		}

		.tour .caption {
			padding: 1.5rem 1.75rem;
		}

		.tour h3 {
			font-size: 1.4rem;
			letter-spacing: -0.015em;
			margin-bottom: 0.5rem;
		}

		.go {
			display: inline-block;
			margin-top: 1rem;
			font-weight: 650;
			color: var(--green);
		}

		.go::after {
			content: " \\2192";
		}

		.shot {
			position: relative;
			aspect-ratio: 16 / 9;
			overflow: hidden;
			border-bottom: 1px solid var(--line);
		}

		/* Shown until the news page has loaded, and when it cannot be. */
		.shot.news {
			display: grid;
			place-items: center;
			font-size: 2rem;
			font-weight: 800;
			letter-spacing: -0.03em;
			color: #06140d;
			background: linear-gradient(130deg, var(--green), var(--blue));
		}

		.shot img {
			width: 100%;
			height: 100%;
			object-fit: cover;
		}

		/* The news page at half scale, as a picture of itself: it is opened full size below on click. */
		.shot iframe {
			position: absolute;
			top: 0;
			left: 0;
			width: 200%;
			height: 200%;
			border: none;
			transform: scale(0.5);
			transform-origin: 0 0;
			pointer-events: none;
		}

		.shot.play::after {
			content: "\\25B6";
			position: absolute;
			inset: 0;
			margin: auto;
			width: 3.6rem;
			height: 3.6rem;
			display: grid;
			place-items: center;
			padding-left: 0.2rem;
			border-radius: 50%;
			font-size: 1.3rem;
			color: #06140d;
			background: var(--green);
			box-shadow: 0 0 30px var(--green);
		}

		.caption {
			padding: 1rem 1.25rem;
		}

		.caption p {
			margin: 0;
		}

		.frame {
			position: relative;
			height: 0;
			margin-top: 1.25rem;
			padding-bottom: 52%;
			overflow: hidden;
			border-radius: 14px;
			border: 1px solid var(--line);
		}

		.frame iframe {
			position: absolute;
			top: 0;
			left: 0;
			width: 100%;
			height: 100%;
			border: none;
		}

		#sponsors-container svg {
			width: 100% !important;
			height: auto !important;
		}

		.sponsors-card svg image {
			transition: transform 0.3s ease, opacity 0.3s ease;
			transform-box: fill-box;
			transform-origin: center;
		}

		.sponsors-card svg image:hover {
			transform: scale(1.2);
			outline: 2px solid #ffffff;
			outline-offset: 4px;
		}

		.sponsors-card svg:hover image:not(:hover) {
			transform: scale(0.95);
			opacity: 0.3;
		}

		body {
			position: relative;
		}

		/* Sponsors rise through the whole page, behind its content, from the button at the bottom. */
		#bubbles {
			position: absolute;
			inset: 0;
			z-index: -1;
			overflow: hidden;
		}

		.bubble {
			display: block;
			pointer-events: auto;
			position: absolute;
			top: 0;
			left: 0;
			border-radius: 50%;
			cursor: pointer;
			will-change: transform;
		}

		@property --open {
			syntax: "<percentage>";
			inherits: false;
			initial-value: 0%;
		}

		/* The liquid over a face. It has the button's color and a soft light on it, and opens from the middle. */
		.bubble s {
			position: absolute;
			inset: -1px;
			border-radius: 50%;
			background:
				radial-gradient(circle at 32% 26%, color-mix(in srgb, #fff 42%, var(--green)), transparent 46%),
				var(--green);
			mask: radial-gradient(circle, transparent calc(var(--open) - 9%), #000 var(--open));
			pointer-events: none;
		}

		.bubble img {
			position: absolute;
			inset: 0;
			width: 100%;
			height: 100%;
			border-radius: 50%;
			object-fit: cover;
			background: var(--panel);
		}

		/* The three tiers: a plain bubble, one with a colored ring, one with a turning ring, a halo and its name. */
		.bubble.base {
			box-shadow: 0 0 0 1px var(--line);
		}

		.bubble.mid,
		.bubble.top {
			background: linear-gradient(140deg, var(--green), var(--blue));
			box-shadow: 0 0 26px -2px color-mix(in srgb, var(--green) 70%, transparent);
		}

		.bubble.mid img {
			inset: 2px;
			width: calc(100% - 4px);
			height: calc(100% - 4px);
		}

		.bubble.top {
			box-shadow: 0 0 60px 4px color-mix(in srgb, var(--green) 65%, transparent), 0 0 120px 20px color-mix(in srgb, var(--blue) 40%, transparent);
		}

		.bubble.top::before {
			content: "";
			position: absolute;
			inset: 0;
			border-radius: 50%;
			background: conic-gradient(var(--green), var(--blue), #ffffff, var(--green));
			animation: turn 4s linear infinite;
		}

		.bubble.top img {
			inset: 4px;
			width: calc(100% - 8px);
			height: calc(100% - 8px);
		}

		.bubble.top img,
		.bubble.top b {
			transition: transform 0.25s ease, box-shadow 0.25s ease;
		}

		.bubble.top:hover img {
			transform: scale(1.05);
		}

		.bubble.top:hover b {
			box-shadow: 0 0 24px var(--green);
		}

		.bubble.top:hover b::after {
			content: " \\2197";
		}

		/* The page's empty areas let the pointer through to the bubbles behind them. The body itself lies over
		   them too, so it must let the pointer through as well. */
		body,
		main,
		header,
		section,
		footer,
		.demos,
		.demo,
		.doors,
		.showcase {
			pointer-events: none;
		}

		main :is(h1, h2, h3, p, a, code, kbd, button, input, textarea, label, nav, #playground, .screen, .status, .brand, .frame) {
			pointer-events: auto;
		}

		.bubble.top b {
			position: absolute;
			top: 100%;
			left: 50%;
			margin-top: 0.5rem;
			padding: 0.1rem 0.7rem;
			border-radius: 999px;
			transform: translateX(-50%);
			white-space: nowrap;
			font-size: 0.85rem;
			color: #06140d;
			background: linear-gradient(100deg, var(--green), var(--blue));
		}

		@keyframes turn {
			to {
				transform: rotate(1turn);
			}
		}

		/* The bubbles leave the button upward, so the space above it is theirs and the words come below it. */
		#sponsors {
			padding: 11rem 0 2rem;
			text-align: center;
		}

		#sponsors h2 {
			margin: 3rem 0 0.75rem;
		}

		#sponsors p {
			max-width: 30rem;
			margin: 0 auto;
		}

		#sponsors {
			position: relative;
		}

		/* The button's body is liquid: a bubble swells out of it, stretches, and pinches off. Shapes inside this
		   layer are blurred and then sharpened again, which makes two that are close flow into each other. */
		#goo {
			position: absolute;
			z-index: -2;
			left: 50%;
			top: 0;
			width: 1100px;
			height: 23rem;
			margin-left: -550px;
			filter: url(#liquid);
			pointer-events: none;
		}

		#goo i {
			position: absolute;
			top: 0;
			left: 0;
			border-radius: 999px;
			background: var(--green);
			will-change: transform;
		}

		#pill {
			background: linear-gradient(100deg, var(--green), color-mix(in srgb, var(--green) 55%, var(--blue))) !important;
		}

		#sponsor,
		#sponsor:hover {
			position: relative;
			padding: 1.1rem 2.6rem;
			font-size: 1.3rem;
			background: transparent;
			box-shadow: none;
			transform: none;
		}

		#sponsors-container {
			margin-top: 2rem;
		}

		footer {
			margin-top: 5rem;
			padding-top: 1.5rem;
			border-top: 1px solid var(--line);
			display: flex;
			gap: 1.5rem;
			justify-content: space-between;
			flex-wrap: wrap;
			color: var(--dim);
		}

		footer nav {
			display: flex;
			gap: 1.25rem;
			flex-wrap: wrap;
		}

		@media (max-width: 700px) {
			#playground,
			.tour {
				grid-template-columns: 1fr;
			}

			.pane.result {
				border-left: none;
				border-top: 1px solid var(--line);
			}
		}

		@media (prefers-reduced-motion: reduce) {
			*,
			*::before,
			*::after {
				animation: none !important;
				transition: none !important;
			}
		}
	</style>
</head>

<body data-view="${firstRun ? 'start' : 'news'}">
	<div id="bubbles" aria-hidden="true"></div>
	<nav id="menu">
		<a class="home" href="#" title="${
		escapeHtml(displayName)
	} ${version}" onclick="event.preventDefault(); show()"><svg role="img" aria-label="Vue logo" width="22" height="22" version="1.1" viewBox="0 0 261.76 226.69"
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
		<a href="#" data-show="start" onclick="event.preventDefault(); show('start')">Get started</a>
		<a href="#" data-show="news" onclick="event.preventDefault(); show('news')">What is new</a>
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
			<svg width="0" height="0" style="position: absolute" aria-hidden="true">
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
			<div id="sponsors-container" class="sponsors-card" hidden></div>
		</section>

		<footer>
			<label>
				<input type="checkbox" onchange="send('toggleShowUpdates', this.checked)" ${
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

	<script>
		// Every sponsor becomes a bubble that leaves the sponsor button and rises to the top of the page.
		async function startBubbles() {
			const layer = document.getElementById('bubbles');
			const button = document.getElementById('sponsor');
			const goo = document.getElementById('goo');
			const pill = document.getElementById('pill');
			function placePill() {
				const inside = goo.getBoundingClientRect();
				const at = button.getBoundingClientRect();
				pill.style.width = at.width + 'px';
				pill.style.height = at.height + 'px';
				// Placed with left and top, not a transform, so that it swells around its own centre.
				pill.style.left = at.left - inside.left + 'px';
				pill.style.top = at.top - inside.top + 'px';
			}
			placePill();
			addEventListener('resize', placePill);
			const wall = document.getElementById('sponsors-container');
			let svg;
			try {
				svg = await (await fetch('https://cdn.jsdelivr.net/gh/johnsoncodehk/sponsors/sponsors.svg')).text();
			}
			catch {
				return;
			}
			const sponsors = [];
			for (const link of new DOMParser().parseFromString(svg, 'image/svg+xml').querySelectorAll('a')) {
				const image = link.querySelector('image');
				if (image) {
					sponsors.push({
						name: link.id,
						url: link.getAttribute('href'),
						src: image.getAttribute('href'),
						size: Number(image.getAttribute('width')) || 50,
					});
				}
			}
			if (calm || !sponsors.length) {
				// No motion wanted: show them standing still instead.
				wall.innerHTML = svg;
				wall.hidden = false;
				return;
			}
			// The image draws a sponsor larger the more they give; that size is all it says about the amount.
			// Against the usual size: several times larger is the top tier, clearly larger the middle one.
			const sizes = sponsors.map(sponsor => sponsor.size).sort((a, b) => a - b);
			const usual = sizes[sizes.length >> 1];
			const largest = sizes[sizes.length - 1];
			document.getElementById('sponsors-title').textContent = 'Every bubble on this page is a sponsor';
			document.getElementById('sponsors-text').textContent += ' They have been rising past you the whole way down.';
			const pool = [];
			for (const sponsor of sponsors) {
				sponsor.tier = sponsor.size > usual * 2.5 ? 'top' : sponsor.size > usual * 1.2 ? 'mid' : 'base';
				// Larger sponsors are also released more often.
				for (let i = Math.round(sponsor.size / sizes[0]); i > 0; i--) {
					pool.push(sponsor);
				}
			}
			// Everyone sees the same bubbles at the same moment, whenever they open or reload the page: nothing
			// here is left to chance. Bubble number n leaves the button at n * every milliseconds of UTC time, and
			// who it is and how it travels are computed from n alone.
			const every = 1100;
			const chance = seed => () => {
				seed = seed + 0x6D2B79F5 | 0;
				let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
				t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
				return ((t ^ t >>> 14) >>> 0) / 4294967296;
			};
			const shuffle = chance(2026);
			for (let i = pool.length - 1; i > 0; i--) {
				const j = Math.floor(shuffle() * (i + 1));
				[pool[i], pool[j]] = [pool[j], pool[i]];
			}
			// The largest sponsors are spread evenly through the order, each kept to one side and all at one
			// speed, so that two of them are never on top of each other.
			const names = [...new Set(pool.filter(sponsor => sponsor.tier === 'top').map(sponsor => sponsor.name))].sort();
			const turns = names.map(name => pool.filter(sponsor => sponsor.name === name));
			const tops = [];
			for (let i = 0; turns.some(turn => turn[i]); i++) {
				tops.push(...turns.map(turn => turn[i]).filter(Boolean));
			}
			const rest = pool.filter(sponsor => sponsor.tier !== 'top');
			const gap = Math.floor(pool.length / (tops.length || 1));
			for (let i = 0; i < pool.length; i++) {
				pool[i] = tops.length && (i % gap === 0 || !rest.length) ? tops.shift() : rest.shift();
			}
			function release(n) {
				const random = chance(n);
				const age = Date.now() - n * every;
				const sponsor = pool[n % pool.length];
				const size = 30 + Math.sqrt(sponsor.size / largest) * 80;
				const from = button.getBoundingClientRect();
				const side = names.indexOf(sponsor.name) % 2;
				const lane = sponsor.tier === 'top';
				const across = lane ? 0.15 + 0.7 * side : random();
				// Beside the text, not behind it: when the window is wider than the column of content, a bubble goes
				// up one of the two margins and stays large and clear. In a narrow window there are no margins, so
				// it goes anywhere and turns faint instead.
				const width = document.documentElement.clientWidth;
				const margin = document.querySelector('main').getBoundingClientRect().left;
				const beside = margin >= 70;
				const inMargin = Math.max(0, margin - size) * random() + Math.min(0, margin - size) / 2;
				const place = lane ? Math.max(0, margin - size) / 2 : inMargin;
				const x1 = !beside ? across * (width - size) : across < 0.5 ? place : width - size - place;
				// It grows out of the button's upper edge, at the point that faces where it is going: bubbles bound
				// for the left leave from the left end, so the branches do not cross.
				const x0 = from.left + scrollX + from.width * (0.1 + 0.8 * across) - size / 2;
				const y0 = from.top + scrollY + 10 - size / 2;
				// Like the branches of a tree: a bubble leaves the button sideways toward its own place, reaches it
				// within a few hundred pixels of height, and from there goes straight up, swaying a little.
				const sway = 8 + random() * 22;
				const waves = 5 + random() * 9;
				const phase = random() * 6.3;
				const reach = 140 + random() * 160;
				const height = y0 + size;
				// It shoots out of the button several times faster than it will drift, and slows down as it leaves.
				const speed = lane ? 20 : 26 + random() * 26;
				const launch = 190;
				// Before that it takes most of a second to swell out of the button's surface.
				const seconds = risen =>
					0.9 * (1 - Math.exp(-risen / 22)) + risen / speed - 0.82 * launch / speed * (1 - Math.exp(-risen / launch));
				const duration = seconds(height) * 1000;
				if (age >= duration) {
					// It left so long ago that it is already gone.
					return;
				}
				// A real link: it opens the sponsor's site without any help from the extension.
				const bubble = document.createElement('a');
				bubble.href = sponsor.url;
				bubble.target = '_blank';
				bubble.rel = 'noopener';
				// Not in the tab order: they come and go. The button and the still picture are the way in by keyboard.
				bubble.tabIndex = -1;
				bubble.className = 'bubble ' + sponsor.tier;
				bubble.title = sponsor.name;
				bubble.style.width = bubble.style.height = size + 'px';
				const face = document.createElement('img');
				face.src = sponsor.src;
				face.alt = '';
				bubble.append(face);
				// The same liquid as the button, lying over the face: the bubble leaves as a drop of it, and the
				// liquid then draws back from the middle to the edge and lets the face through.
				const skin = document.createElement('s');
				bubble.append(skin);
				let label;
				if (sponsor.tier === 'top') {
					label = document.createElement('b');
					label.textContent = sponsor.name;
					bubble.append(label);
				}
				layer.append(bubble);
				// The liquid it comes out of: a drop that travels with it and thins away while the face appears.
				const coat = size * 1.3;
				const leaves = 210;
				const inside = goo.getBoundingClientRect();
				const frames = [];
				const drops = [];
				const skins = [];
				const labels = [];
				for (let i = 0; i <= 60; i++) {
					// More frames near the button, where the path bends.
					const t = Math.pow(i / 60, 2);
					const risen = height * t;
					const branch = 1 - Math.exp(-risen / reach);
					const x = x0 + (x1 - x0) * branch + Math.sin(t * waves + phase) * sway * branch;
					const y = y0 - risen;
					const offset = seconds(risen) * 1000 / duration;
					const out = Math.min(1, risen / 150);
					// The coat keeps its size while it is still attached, then thins away.
					// The face's own size at this height, so the liquid can close in on its edge.
					// The bubble's own size at this height.
					const grown = (0.45 + 0.55 * out) * (1 - (beside ? 0.25 : 0.6) * t);
					// How far the liquid has drawn back from the face: not at all while the drop is still attached,
					// completely by the time it has left.
					const open = Math.min(1, Math.max(0, (risen - 45) / (leaves - 45)));
					frames.push({
						offset,
						transform: 'translate(' + x + 'px,' + y + 'px) scale(' + grown + ')',
						opacity: Math.min(1, risen / 10) * (beside ? 1 - 0.35 * t : Math.max(0.22, 1 - risen / 420)),
					});
					// The drop in the liquid layer is the bubble's own size, a little more: one body with it. It is
					// what joins the bubble to the button while they are close.
					drops.push({
						offset,
						transform: 'translate(' + (x - inside.left - scrollX + (size - coat) / 2) + 'px,'
							+ (y - inside.top - scrollY + (size - coat) / 2) + 'px) scale(' + grown * size / coat * 1.1 + ')',
					});
					skins.push({ offset, '--open': open * 80 + '%' });
					labels.push({ offset, opacity: open });
				}
				// It starts as far along as its age says, so a page opened late shows it where everyone else sees it.
				const rise = bubble.animate(frames, { duration, easing: 'linear' });
				rise.currentTime = age;
				// Everything that travels with it keeps its pace, also when it is held under the pointer.
				const along = [skin.animate(skins, { duration, easing: 'linear' })];
				if (label) {
					along.push(label.animate(labels, { duration, easing: 'linear' }));
				}
				along.forEach(part => part.currentTime = age);
				const attached = seconds(leaves) * 1000 + 300;
				// The drop of liquid it leaves in. It keeps the bubble's pace, also when the bubble is held under the
				// pointer, and is gone once the two have parted.
				let liquid;
				if (age < attached) {
					const drop = document.createElement('i');
					drop.style.width = drop.style.height = coat + 'px';
					goo.append(drop);
					const flow = liquid = drop.animate(drops, { duration, easing: 'linear' });
					flow.currentTime = age;
					const parted = setInterval(() => {
						if (flow.currentTime >= attached || !bubble.isConnected) {
							clearInterval(parted);
							drop.remove();
							liquid = undefined;
						}
					}, 100);
				}
				if (age < 300) {
					// The button swells as it lets one go.
					placePill();
					pill.animate([{ scale: '1' }, { scale: '1.02 1.07' }, { scale: '1' }], { duration: 700, easing: 'ease-out' });
				}
				rise.onfinish = () => bubble.remove();
				// Under the pointer a bubble slows down and stays; it moves on when the pointer leaves.
				let wanted = 1;
				let gliding = false;
				const glide = () => {
					const rate = rise.playbackRate + (wanted - rise.playbackRate) * 0.12;
					rise.playbackRate = Math.abs(wanted - rate) < 0.01 ? wanted : rate;
					for (const part of liquid ? [liquid, ...along] : along) {
						part.playbackRate = rise.playbackRate;
					}
					gliding = rise.playbackRate !== wanted && bubble.isConnected;
					if (gliding) {
						requestAnimationFrame(glide);
					}
				};
				const set = rate => {
					wanted = rate;
					if (!gliding) {
						gliding = true;
						requestAnimationFrame(glide);
					}
				};
				bubble.addEventListener('pointerenter', () => set(0));
				bubble.addEventListener('pointerleave', () => set(1));
			}
			// Start with every bubble that can still be on its way (the slowest one sets how far back to look),
			// then let each next one go when its time comes. After the page was hidden, the missed ones are
			// put where they are by now.
			let next;
			const restart = () => {
				layer.replaceChildren();
				for (const drop of goo.querySelectorAll('i:not(#pill)')) {
					drop.remove();
				}
				const farthest = button.getBoundingClientRect().top + scrollY + 200;
				next = Math.floor(Date.now() / every) - Math.ceil((farthest / 16 + 2) * 1000 / every);
				catchUp();
			};
			const catchUp = () => {
				if (!document.hidden) {
					for (const now = Math.floor(Date.now() / every); next <= now; next++) {
						release(next);
					}
				}
			};
			restart();
			setInterval(catchUp, 100);
			document.addEventListener('visibilitychange', catchUp);
			// A change of view or of the window's size moves everything the paths were computed from.
			let settle;
			addEventListener('relayout', restart);
			addEventListener('resize', () => {
				clearTimeout(settle);
				settle = setTimeout(restart, 250);
			});
		}
		startBubbles();

	</script>
	${example}
</body>

</html>`;
}

function escapeHtml(text: string) {
	return text.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!);
}
