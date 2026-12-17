import module from 'node:module';

// The process that TS 7.1 starts. Node.js keeps the code that it compiles from here on in a cache on disk, in the temp
// directory, as TypeScript does for `tsc`, so that the next start compiles less; `server.js`, which serves the mapper,
// is imported only after that, as a static import would load it before this line runs. A host that bundles the mapper
// into one file takes `server.js`, which has no dynamic import.
module.enableCompileCache?.();
import('./server.js');
