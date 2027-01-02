// The language server with a TypeScript whose API cannot make the snapshot that tells the entries of `contentMappers`.
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const packageJsonPath = require.resolve('typescript/package.json', {
	paths: [path.resolve(__dirname, '../../../test-workspace')],
});
import(pathToFileURL(path.join(path.dirname(packageJsonPath), 'dist/api/async/api.js')).href).then(({ API }) => {
	API.prototype.createSnapshot = async () => {
		throw new Error('unknown method');
	};
	return import('../index.js');
});
