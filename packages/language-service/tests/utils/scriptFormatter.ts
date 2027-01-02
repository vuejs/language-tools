import { createRequire } from 'node:module';
import { after } from 'node:test';
import { createScriptFormatter } from '../../../language-server/lib/scriptFormatter.js';

const require = createRequire(import.meta.url);

/** The formatter of the language server, which the language service gets from its caller. */
export const scriptFormatter = createScriptFormatter(
	() => Promise.resolve(require.resolve('typescript/package.json')),
	message => {
		throw new Error(message);
	},
);

after(() => scriptFormatter.dispose());
