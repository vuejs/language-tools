import module from 'node:module';
import { vueContentMapperInfo } from './lib/mapper/vueContentMapperInfo.js';

// The process that TS 7.1 starts. Node.js keeps the code that it compiles from here on in a cache on disk, in the temp
// directory, as TypeScript does for `tsc`, so that the next start compiles less; the rest is imported only after that,
// as a static import would load it before this line runs. The mapper, which brings the Vue compiler, is loaded after
// `initialize` is answered. `server.js` serves the same mapper without a dynamic import, for a host that bundles it
// into one file.
module.enableCompileCache?.();
import('./lib/server/stdioServer.js').then(({ runLazyMapperServer }) =>
	runLazyMapperServer(
		vueContentMapperInfo,
		async () => (await import('./lib/mapper/vueContentMapper.js')).vueContentMapper,
	)
);
