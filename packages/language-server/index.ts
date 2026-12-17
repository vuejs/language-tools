import { startServer } from './lib/server.js';
import packageJson from './package.json' with { type: 'json' };

if (process.argv.includes('--version')) {
	console.log(packageJson.version);
}
else {
	startServer();
}
