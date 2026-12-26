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

/** Runs a content mapper process: reads protocol messages from stdin and writes results to stdout. */
export function runMapperServer(mapper: ContentMapper) {
	const pool = createTransformPool(body => writeMessage(process.stdout, body));
	let unusedExpectErrorMessage = getUnusedExpectErrorMessage();

	console.log =
		console.info =
		console.warn =
		console.debug =
			(...args: unknown[]) => console.error(...args);

	readMessages(process.stdin, body => {
		const message = JSON.parse(body.toString('utf8')) as RequestMessage;
		switch (message.method) {
			case 'initialize':
				pool.initialize(body);
				break;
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
					run: () => handleMessage(message),
				});
				return;
		}
		handleMessage(message);
	}, fail);

	function handleMessage(message: RequestMessage) {
		try {
			const result = message.method === 'initialize'
				? initialize(message.params as InitializeParams)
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
			write({
				jsonrpc: '2.0',
				id: message.id,
				error: {
					code: -32603,
					message: error instanceof Error ? error.message : String(error),
				},
			});
		}
	}

	function initialize(params: InitializeParams): InitializeResult {
		unusedExpectErrorMessage = getUnusedExpectErrorMessage(params.locale);
		return {
			positionEncoding: selectPositionEncoding(params.positionEncodings),
			diagnosticSource: mapper.diagnosticSource,
		};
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
