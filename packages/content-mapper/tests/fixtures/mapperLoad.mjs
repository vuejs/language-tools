import { registerHooks } from 'node:module';
import { writeMessage } from '../../lib/server/messages.js';

let marked = false;
registerHooks({
	load(url, context, nextLoad) {
		if (
			marked
			|| (!url.endsWith('/lib/mapper/vueContentMapper.js') && !url.endsWith('/lib/mapper/contentMapper.js'))
		) {
			return nextLoad(url, context);
		}
		// Use the same pipe as the replies to observe their order without comparing timestamps.
		marked = true;
		writeMessage(process.stdout, Buffer.from('{"id":"load"}'));
		if (process.argv.includes('--fail')) {
			throw new Error('Cannot load the mapper');
		}
		if (process.argv.includes('--fail-unknown')) {
			throw Object.create(null);
		}
		const result = nextLoad(url, context);
		if (process.argv.includes('--delay')) {
			// The host sends the remaining requests and closes stdin when it sees the load marker.
			const source = typeof result.source === 'string' ? result.source : Buffer.from(result.source).toString('utf8');
			result.source = `if (!process.stdin.readableEnded) {
				await new Promise(resolve => process.stdin.once('end', resolve));
			}\n${source}`;
		}
		return result;
	},
});
