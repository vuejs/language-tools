import type { TextDocument, TextEdit } from '@volar/language-server';
import {
	createProtocolConnection,
	ErrorCodes,
	StreamMessageReader,
	StreamMessageWriter,
} from '@volar/language-server/node.js';
import type { ScriptFormatSettings, ScriptFormatter } from '@vue/language-service';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * Formats scripts with a TypeScript 7 language server of our own, because the API that the editor's one opens to us has
 * no formatter. The process starts with the first text to format, and ends when it is idle, fails or the client exits.
 */
export function createScriptFormatter(
	getPackageJsonPath: () => Promise<string>,
	reportError: (message: string) => void,
	/** How long the process outlives the last request, so that formatting on type or on save does not start it each time. */
	idleTimeout = 60_000,
) {
	let running: Promise<TypeScriptServer> | undefined;
	let pendingRequests = 0;
	let idleTimer: NodeJS.Timeout | undefined;

	const formatter: ScriptFormatter = {
		formatRange: (document, range, options, settings) =>
			request('textDocument/rangeFormatting', document, settings, { range, options }),
		formatOnType: (document, position, ch, options, settings) =>
			request('textDocument/onTypeFormatting', document, settings, { position, ch, options }),
	};
	return { ...formatter, dispose };

	async function request(method: string, document: TextDocument, settings: ScriptFormatSettings, params: object) {
		clearTimeout(idleTimer);
		pendingRequests++;
		try {
			const server = await (running ??= start());
			return await server.request(method, document, settings, params);
		}
		finally {
			if (!--pendingRequests) {
				idleTimer = setTimeout(dispose, idleTimeout);
			}
		}
	}

	function start() {
		const starting = getPackageJsonPath().then(packageJsonPath =>
			startTypeScriptServer(packageJsonPath, error => {
				// not the end that `dispose` asked for
				if (running === starting) {
					running = undefined;
					reportError(error.message);
				}
			})
		);
		starting.catch(() => {
			if (running === starting) {
				running = undefined;
			}
		});
		return starting;
	}

	function dispose() {
		clearTimeout(idleTimer);
		void running?.then(server => server.dispose(), () => {});
		running = undefined;
	}
}

type TypeScriptServer = Awaited<ReturnType<typeof startTypeScriptServer>>;

async function startTypeScriptServer(packageJsonPath: string, onExit: (error: Error) => void) {
	const { bin } = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
	const child = spawn(
		process.execPath,
		[path.join(path.dirname(packageJsonPath), bin.tsc), '--lsp', '--stdio'],
		{ windowsHide: true },
	);
	const connection = createProtocolConnection(
		new StreamMessageReader(child.stdout),
		new StreamMessageWriter(child.stdin),
	);
	let errorOutput = '';
	child.stderr.setEncoding('utf8').on('data', (text: string) => {
		errorOutput = (errorOutput + text).slice(-2000);
	});
	// rejects when the process ends, with the reason that a pending request lacks
	const exited = new Promise<never>((_, reject) => {
		const fail = (reason: string) => {
			// of an error that Node reports, the line that says it, without the stack
			const detail = errorOutput.match(/^\w*Error: .*$/m)?.[0] ?? errorOutput;
			const error = new Error(`The TypeScript language server for formatting ${reason}. ${detail}`.trim());
			onExit(error);
			connection.dispose();
			reject(error);
		};
		child.on('error', error => fail(`did not start: ${error.message}`));
		child.on('close', (code, signal) => fail(`exited with ${signal ?? code}`));
	});
	exited.catch(() => {});
	// a write to a process that just ended
	child.stdin.on('error', () => {});
	connection.onError(() => {});
	connection.onRequest('client/registerCapability', () => null);
	connection.listen();

	/** One document per language, whose text each request replaces: opening a document costs several times a change. */
	const versions = new Map<string, number>();
	let currentSettings: string | undefined;

	await send('initialize', {
		processId: process.pid,
		rootUri: null,
		capabilities: {},
		// nobody reads its diagnostics, nor its log, of which it would send two messages per request
		initializationOptions: { disablePushDiagnostics: true, logVerbosity: 0 },
	});
	notify('initialized', {});

	return {
		/** The messages of a request are sent at once, and TypeScript reads them in order, so requests may overlap. */
		async request(method: string, document: TextDocument, settings: ScriptFormatSettings, params: object) {
			configure(settings);
			const { languageId } = document;
			const uri = `untitled:${languageId}`;
			const version = (versions.get(languageId) ?? 0) + 1;
			versions.set(languageId, version);
			const text = document.getText();
			if (version === 1) {
				notify('textDocument/didOpen', {
					textDocument: { uri, languageId, version, text },
				});
			}
			else {
				notify('textDocument/didChange', {
					textDocument: { uri, version },
					contentChanges: [{ text }],
				});
			}
			return await send<TextEdit[] | null>(method, { textDocument: { uri }, ...params }) ?? [];
		},
		dispose() {
			// the end of its input ends it, also where a Node process stands between it and us
			child.stdin.end();
		},
	};

	/** A request that the end of the process leaves without an answer fails with the reason of that end. */
	function send<T>(method: string, params: object) {
		const result = connection.sendRequest<T>(method, params).catch(error =>
			error.code === ErrorCodes.PendingResponseRejected ? exited : Promise.reject(error)
		);
		return Promise.race([result, exited]);
	}

	/** Never waits: when the process is gone, the request that the notification is for fails. */
	function notify(method: string, params: object) {
		connection.sendNotification(method, params).catch(() => {});
	}

	/** The settings hold for the whole server. */
	function configure(format: ScriptFormatSettings) {
		const settings = {
			'js/ts': {
				format,
				// the text belongs to no project: never install the types of the packages it names
				tsserver: { automaticTypeAcquisition: { enabled: false } },
			},
		};
		const key = JSON.stringify(settings);
		if (key !== currentSettings) {
			currentSettings = key;
			notify('workspace/didChangeConfiguration', { settings });
		}
	}
}
