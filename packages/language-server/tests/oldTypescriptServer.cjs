// The language server with the oldest TypeScript that is supported, as an editor starts it for a project that has this version.
process.argv.push(`--tsdk=${require('node:path').dirname(require.resolve('typescript-5.0'))}`);
require('../index.js');
