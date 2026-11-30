// The language server where the modules of @vue/content-mapper that generate script code, map content for TS 7.1 or
// serve the mapper cannot be loaded, as when the project uses another Vue Content Mapper. The analysis that the
// language server reads stays loadable.
const Module = require('node:module');
const path = require('node:path');

const contentMapperRoot = path.dirname(require.resolve('@vue/content-mapper/package.json'));
const blocked = [
	path.join(contentMapperRoot, 'lib', 'codegen') + path.sep,
	path.join(contentMapperRoot, 'lib', 'mapper') + path.sep,
	path.join(contentMapperRoot, 'lib', 'result') + path.sep,
	path.join(contentMapperRoot, 'lib', 'server') + path.sep,
	path.join(contentMapperRoot, 'mapper.js'),
	path.join(contentMapperRoot, 'server.js'),
	path.join(contentMapperRoot, 'stdio.js'),
];

const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function(request, ...rest) {
	const fileName = resolveFilename.call(this, request, ...rest);
	if (blocked.some(entry => entry.endsWith(path.sep) ? fileName.startsWith(entry) : fileName === entry)) {
		const error = new Error(`Cannot find module '${request}' (${fileName} is blocked)`);
		error.code = 'MODULE_NOT_FOUND';
		throw error;
	}
	return fileName;
};

require('../index.js');
