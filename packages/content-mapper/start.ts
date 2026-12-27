import module from 'node:module';
import { vueContentMapperInfo } from './lib/mapper/vueContentMapperInfo.js';

// Cache the modules imported from here on, as TypeScript does for `tsc`.
module.enableCompileCache?.();

if (process.argv.includes('--worker')) {
	// The pool takes a worker's answer to initialize to mean it is ready to transform files.
	Promise.all([
		import('./lib/mapper/vueContentMapper.js'),
		import('./lib/server/stdioServer.js'),
	]).then(([{ vueContentMapper }, { runMapperServer }]) => runMapperServer(vueContentMapper));
}
else {
	// TypeScript can time out waiting for initialize while the Vue compiler loads.
	import('./lib/server/stdioServer.js').then(({ runLazyMapperServer }) => {
		runLazyMapperServer({
			...vueContentMapperInfo,
			async load() {
				return (await import('./lib/mapper/vueContentMapper.js')).vueContentMapper;
			},
		});
	});
}
