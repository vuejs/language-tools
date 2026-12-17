import module from 'node:module';

// The process that TS 7.1 starts. Node.js keeps the code that it compiles from here on in a cache on disk, in the temp
// directory, as TypeScript does for `tsc`, so that the next start compiles less; the mapper is imported only after
// that, as a static import would load it before this line runs. It serves the mapper as `server.js` does, which a host
// that bundles the mapper into one file takes, as it has no dynamic import.
module.enableCompileCache?.();
Promise.all([
	import('./lib/mapper/vueContentMapper.js'),
	import('./lib/server/stdioServer.js'),
]).then(([{ vueContentMapper }, { runMapperServer }]) => runMapperServer(vueContentMapper));
