// What the welcome page uses of the `vscode` module, standing in for it in `welcome.spec.ts`: a workspace of files
// held in memory, and a record of the pages the extension opened, of the addresses it asked the editor to open, of
// the commands it ran and of what it typed into terminals.
import * as path from 'node:path';

interface UriLike {
	scheme: string;
	path: string;
}

const root = '/project';
let files = new Map<string, string>();
export const panels: Panel[] = [];
export const opened: UriLike[] = [];
/** The folders the extension listed. */
export const listed: string[] = [];
/** While set, no read of the workspace finishes. */
export const reads = { held: false };
/** The commands the extension ran, by their id. */
export const executed: string[] = [];
/** What the extension typed into terminals, each with the folder of its terminal. */
export const typed: { text: string; cwd: string | undefined }[] = [];
let onGrantTrust: (() => void)[] = [];

/** Closes the pages and starts over with a workspace of these files, given by their path in it. */
export function reset(workspace: Record<string, string>) {
	for (const panel of panels) {
		panel.dispose();
	}
	panels.length = 0;
	opened.length = 0;
	listed.length = 0;
	reads.held = false;
	executed.length = 0;
	typed.length = 0;
	onGrantTrust = [];
	workspace.isTrusted = true;
	files = new Map(Object.entries(workspace).map(([file, text]) => [path.posix.join(root, file), text]));
}

/** The user trusts the workspace; the editor tells the extension. */
export function grantTrust() {
	workspace.isTrusted = true;
	for (const listener of onGrantTrust) {
		listener();
	}
}

/** How many listeners wait for the user to trust the workspace. */
export function trustListeners() {
	return onGrantTrust.length;
}

export class Panel {
	#onMessage: ((message: unknown) => void)[] = [];
	#onDispose: (() => void)[] = [];
	/** The messages the extension sent to the page. */
	readonly sent: any[] = [];
	readonly webview = {
		html: '',
		postMessage: async (message: unknown) => {
			this.sent.push(message);
			return true;
		},
		onDidReceiveMessage: (listener: (message: unknown) => void) => {
			this.#onMessage.push(listener);
		},
	};
	onDidDispose(listener: () => void) {
		this.#onDispose.push(listener);
	}
	reveal() {}
	/** A message from the page to the extension. */
	post(message: unknown) {
		for (const listener of this.#onMessage) {
			listener(message);
		}
	}
	dispose() {
		for (const listener of this.#onDispose) {
			listener();
		}
	}
}

export const ViewColumn = { One: 1, Beside: -2 };

export const Uri = {
	file: (file: string): UriLike => ({ scheme: 'file', path: file }),
	// As in the editor, a text without a scheme is a file path.
	parse(text: string): UriLike {
		const scheme = /^([a-z][\w+.-]*):/i.exec(text)?.[1];
		return scheme
			? { scheme: scheme.toLowerCase(), path: text.slice(scheme.length + 1) }
			: { scheme: 'file', path: text };
	},
	joinPath: (uri: UriLike, ...parts: string[]): UriLike => ({ ...uri, path: path.posix.join(uri.path, ...parts) }),
};

export const FileType = { File: 1, Directory: 2 };

export const workspace = {
	isTrusted: true,
	onDidGrantWorkspaceTrust(listener: () => void) {
		onGrantTrust.push(listener);
		return { dispose: () => onGrantTrust = onGrantTrust.filter(other => other !== listener) };
	},
	workspaceFolders: [{ uri: Uri.file(root) }],
	textDocuments: [] as { uri: UriLike }[],
	getWorkspaceFolder: () => ({ uri: Uri.file(root) }),
	asRelativePath: (uri: UriLike) => path.posix.relative(root, uri.path),
	fs: {
		async readFile(uri: UriLike) {
			await held();
			const text = files.get(uri.path);
			if (text === undefined) {
				throw new Error('No such file: ' + uri.path);
			}
			return new TextEncoder().encode(text);
		},
		// The files and folders directly in a folder; a folder exists while a file is under it.
		async readDirectory(uri: UriLike) {
			await held();
			listed.push(path.posix.relative(root, uri.path));
			const entries = new Map<string, number>();
			for (const file of files.keys()) {
				if (file.startsWith(uri.path + '/')) {
					const [name, ...rest] = file.slice(uri.path.length + 1).split('/');
					entries.set(name!, rest.length ? FileType.Directory : FileType.File);
				}
			}
			return [...entries];
		},
		async stat(uri: UriLike) {
			await held();
			if (!files.has(uri.path)) {
				throw new Error('No such file: ' + uri.path);
			}
			return {};
		},
	},
	openTextDocument: async () => ({}),
};

export const window = {
	createWebviewPanel() {
		const panel = new Panel();
		panels.push(panel);
		return panel;
	},
	showTextDocument: async () => {},
	createTerminal: ({ cwd }: { cwd?: UriLike }) => ({
		show() {},
		sendText(text: string) {
			typed.push({ text, cwd: cwd && path.posix.relative(root, cwd.path) });
		},
	}),
};

export const commands = {
	async executeCommand(command: string) {
		executed.push(command);
	},
};

export const env = {
	async openExternal(uri: UriLike) {
		opened.push(uri);
		return true;
	},
};

function held() {
	return reads.held ? new Promise<never>(() => {}) : Promise.resolve();
}
