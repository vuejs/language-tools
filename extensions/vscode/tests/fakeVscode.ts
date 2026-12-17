// What the welcome page uses of the `vscode` module, standing in for it in `welcome.spec.ts`: a workspace of files
// held in memory, and a record of the pages the extension opened and of the addresses it asked the editor to open.
import * as path from 'node:path';

interface UriLike {
	scheme: string;
	path: string;
}

const root = '/project';
let files = new Map<string, string>();
export const panels: Panel[] = [];
export const opened: UriLike[] = [];

/** Closes the pages and starts over with a workspace of these files, given by their path in it. */
export function reset(workspace: Record<string, string>) {
	for (const panel of panels) {
		panel.dispose();
	}
	panels.length = 0;
	opened.length = 0;
	files = new Map(Object.entries(workspace).map(([file, text]) => [path.posix.join(root, file), text]));
}

export class Panel {
	#onMessage: ((message: unknown) => void)[] = [];
	#onDispose: (() => void)[] = [];
	readonly webview = {
		html: '',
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

export class RelativePattern {
	base: UriLike;
	pattern: string;
	constructor(base: UriLike, pattern: string) {
		this.base = base;
		this.pattern = pattern;
	}
}

export const workspace = {
	async findFiles(include: string | RelativePattern, exclude: string | null, maxResults: number) {
		const [base, pattern] = typeof include === 'string' ? [root, include] : [include.base.path, include.pattern];
		return [...files.keys()]
			.filter(file =>
				file.startsWith(base + '/')
				&& glob(pattern).test(file.slice(base.length + 1))
				&& !(exclude && glob(exclude).test(file.slice(root.length + 1)))
			)
			.slice(0, maxResults)
			.map(Uri.file);
	},
	getWorkspaceFolder: () => ({ uri: Uri.file(root) }),
	asRelativePath: (uri: UriLike) => path.posix.relative(root, uri.path),
	fs: {
		async readFile(uri: UriLike) {
			const text = files.get(uri.path);
			if (text === undefined) {
				throw new Error('No such file: ' + uri.path);
			}
			return new TextEncoder().encode(text);
		},
		async stat(uri: UriLike) {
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
	createTerminal: () => ({ show() {}, sendText() {} }),
};

export const env = {
	async openExternal(uri: UriLike) {
		opened.push(uri);
		return true;
	},
};

// `*` is any part of a name, `**/` any folders, `**` anything.
function glob(pattern: string) {
	const source = pattern
		.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
		.replace(/\*\*\/|\*\*|\*/g, star => star === '**/' ? '(?:.*/)?' : star === '**' ? '.*' : '[^/]*');
	return new RegExp('^' + source + '$');
}
