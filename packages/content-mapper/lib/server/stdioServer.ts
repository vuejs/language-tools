import type { ContentMapper } from '../mapper/contentMapper.js';
import type {
	CloseProjectParams,
	InitializeParams,
	InitializeResult,
	OpenProjectParams,
	PositionEncoding,
	TransformParams,
	TransformResult,
} from '../protocol.js';
import { getUnusedExpectErrorMessage } from '../result/unusedExpectErrorMessages.js';
import { readMessages, writeMessage } from './messages.js';
import { createTransformPool } from './transformPool.js';

interface RequestMessage {
	jsonrpc: '2.0';
	id: number | string;
	method: string;
	params: unknown;
}

interface LazyContentMapper extends Pick<ContentMapper, 'name' | 'diagnosticSource'> {
	load(): Promise<ContentMapper>;
}

/** Runs a content mapper process: reads protocol messages from stdin and writes results to stdout. */
export function runMapperServer(mapper: ContentMapper): void {
	runServer(mapper);
}

export function runLazyMapperServer(mapper: LazyContentMapper): void {
	runServer(mapper);
}

function runServer(mapper: ContentMapper | LazyContentMapper) {
	const pool = createTransformPool(body => writeMessage(process.stdout, body));
	const pending: { body: Buffer; message: RequestMessage }[] = [];
	let unusedExpectErrorMessage = getUnusedExpectErrorMessage();

	console.log =
		console.info =
		console.warn =
		console.debug =
			(...args: unknown[]) => console.error(...args);

	readMessages(process.stdin, body => {
		const message = JSON.parse(body.toString('utf8')) as RequestMessage;
		if (!('openProject' in mapper) && (pending.length || needsMapper(message.method))) {
			pending.push({ body, message });
			if (pending.length === 1) {
				load(mapper);
			}
			return;
		}
		dispatch(body, message);
	}, fail);

	function needsMapper(method: string) {
		return method === 'openProject' || method === 'closeProject' || method === 'transform';
	}

	async function load(loader: LazyContentMapper) {
		try {
			const loaded = await loader.load();
			if (
				!loaded
				|| typeof loaded.openProject !== 'function'
				|| typeof loaded.closeProject !== 'function'
				|| typeof loaded.transform !== 'function'
			) {
				throw new Error('Invalid content mapper');
			}
			mapper = loaded;
		}
		catch (error) {
			for (const { message } of pending.splice(0)) {
				writeError(message, error);
			}
			return;
		}
		// The pool defers transforms. Finish the ones before a new initialize or an unknown method here first.
		const lastImmediate = pending.reduce((last, { message }, i) => needsMapper(message.method) ? last : i, -1);
		for (const [i, { body, message }] of pending.entries()) {
			try {
				if (i < lastImmediate && message.method === 'transform') {
					handleMessage(body, message);
				}
				else {
					dispatch(body, message);
				}
			}
			catch (error) {
				writeError(message, error);
			}
		}
		pending.length = 0;
	}

	function dispatch(body: Buffer, message: RequestMessage) {
		switch (message.method) {
			case 'openProject':
				pool.openProject((message.params as OpenProjectParams).projectHandle, body);
				break;
			case 'closeProject':
				pool.closeProject((message.params as CloseProjectParams).projectHandle, body);
				break;
			case 'transform':
				pool.transform({
					projectHandle: (message.params as TransformParams).projectHandle,
					body,
					run: () => handleMessage(body, message),
				});
				return;
		}
		handleMessage(body, message);
	}

	function handleMessage(body: Buffer, message: RequestMessage) {
		try {
			const result = message.method === 'initialize'
				? initialize(body, message.params as InitializeParams)
				: !('openProject' in mapper)
				? undefined
				: message.method === 'openProject'
				? mapper.openProject(message.params as OpenProjectParams)
				: message.method === 'closeProject'
				? mapper.closeProject((message.params as CloseProjectParams).projectHandle)
				: message.method === 'transform'
				? localizeDiagnosticDirectives(mapper.transform(message.params as TransformParams))
				: undefined;
			if (result === undefined && message.method !== 'closeProject') {
				write({
					jsonrpc: '2.0',
					id: message.id,
					error: { code: -32601, message: `Unknown method ${message.method}` },
				});
				return;
			}
			write({ jsonrpc: '2.0', id: message.id, result: result ?? null });
		}
		catch (error) {
			writeError(message, error);
		}
	}

	function writeError(message: RequestMessage, error: unknown) {
		let text: string;
		try {
			text = String(error instanceof Error ? error.message : error);
		}
		catch {
			text = 'Unknown error';
		}
		write({
			jsonrpc: '2.0',
			id: message.id,
			error: { code: -32603, message: text },
		});
	}

	function initialize(body: Buffer, params: InitializeParams): InitializeResult {
		const positionEncoding = selectPositionEncoding(params.positionEncodings);
		const nextUnusedExpectErrorMessage = getUnusedExpectErrorMessage(params.locale);
		const diagnosticSource = mapper.diagnosticSource;
		unusedExpectErrorMessage = nextUnusedExpectErrorMessage;
		pool.initialize(body);
		return { positionEncoding, diagnosticSource };
	}

	function selectPositionEncoding(encodings: PositionEncoding[]): PositionEncoding {
		if (encodings.includes('utf-16')) {
			return 'utf-16';
		}
		throw new Error(`${mapper.name} requires UTF-16 position encoding`);
	}

	function localizeDiagnosticDirectives(result: TransformResult) {
		for (const diagnostic of result.diagnosticDirectives?.unusedExpectDirectiveDiagnostics ?? []) {
			diagnostic.messageText = unusedExpectErrorMessage;
		}
		return result;
	}

	function write(message: unknown) {
		writeMessage(process.stdout, Buffer.from(JSON.stringify(message)));
	}

	function fail(error: unknown) {
		console.error(error);
		process.exitCode = 1;
	}
}
