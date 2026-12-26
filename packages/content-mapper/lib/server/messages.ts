import type { Readable, Writable } from 'node:stream';

/** Calls `onMessage` with the body of each message that arrives, which a `Content-Length` header precedes. */
export function readMessages(stream: Readable, onMessage: (body: Buffer) => void, onError: (error: unknown) => void) {
	let input = Buffer.alloc(0);

	stream.on('data', (chunk: Buffer | string) => {
		input = Buffer.concat([input, typeof chunk === 'string' ? Buffer.from(chunk) : chunk]);
		while (true) {
			const headerEnd = input.indexOf('\r\n\r\n');
			if (headerEnd < 0) {
				return;
			}
			const header = input.subarray(0, headerEnd).toString('ascii');
			const lengthMatch = /^Content-Length:\s*(\d+)$/im.exec(header);
			if (!lengthMatch?.[1]) {
				onError(new Error('Missing Content-Length header'));
				return;
			}
			const messageStart = headerEnd + 4;
			const messageEnd = messageStart + Number(lengthMatch[1]);
			if (input.length < messageEnd) {
				return;
			}
			const body = input.subarray(messageStart, messageEnd);
			input = input.subarray(messageEnd);
			onMessage(body);
		}
	});
	stream.on('error', onError);
}

export function writeMessage(stream: Writable, body: Uint8Array) {
	stream.write(`Content-Length: ${body.length}\r\n\r\n`);
	stream.write(body);
}
