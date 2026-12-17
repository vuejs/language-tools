import module from 'node:module';
import packageJson from './package.json' with { type: 'json' };

if (process.argv.includes('--version')) {
	console.log(packageJson.version);
}
else {
	// Node.js keeps the code that it compiles from here on in a cache on disk, in the temp directory, as TypeScript does
	// for `tsc`, so that the next start compiles less; the server is imported only after that, as a static import would
	// load it before this line runs
	module.enableCompileCache?.();
	import('./lib/server.js').then(({ startServer }) => startServer());
}
