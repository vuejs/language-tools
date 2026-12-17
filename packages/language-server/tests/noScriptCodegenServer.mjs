// The language server where the modules of @vue/content-mapper that generate script code, map content for TS 7.1 or
// serve the mapper cannot be loaded, as when the project uses another Vue Content Mapper. The analysis that the
// language server reads stays loadable.
import { registerHooks } from 'node:module';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const contentMapperRoot = path.dirname(fileURLToPath(import.meta.resolve('@vue/content-mapper/package.json')));
const blocked = [
	path.join(contentMapperRoot, 'lib', 'codegen') + path.sep,
	path.join(contentMapperRoot, 'lib', 'mapper') + path.sep,
	path.join(contentMapperRoot, 'lib', 'result') + path.sep,
	path.join(contentMapperRoot, 'lib', 'server') + path.sep,
	path.join(contentMapperRoot, 'mapper.js'),
	path.join(contentMapperRoot, 'server.js'),
	path.join(contentMapperRoot, 'start.js'),
	path.join(contentMapperRoot, 'stdio.js'),
];

registerHooks({
	resolve(specifier, context, nextResolve) {
		const result = nextResolve(specifier, context);
		const fileName = result.url.startsWith('file:') ? fileURLToPath(result.url) : undefined;
		if (fileName && blocked.some(entry => entry.endsWith(path.sep) ? fileName.startsWith(entry) : fileName === entry)) {
			const error = new Error(`Cannot find module '${specifier}' (${fileName} is blocked)`);
			error.code = 'ERR_MODULE_NOT_FOUND';
			throw error;
		}
		return result;
	},
});

await import('../index.js');
