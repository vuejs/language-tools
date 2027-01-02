import path from 'path-browserify';

/**
 * The `types` directory of this package, which holds the declarations that the generated code references. The module
 * must stay one level below the package root: in the VS Code extension's bundle `import.meta.dirname` is `dist/`, beside
 * which the extension copies `types/`. A module that is not a file, as in a browser, has no `import.meta.dirname`.
 */
export function getDefaultTypesRoot() {
	return import.meta.dirname !== undefined
		? path.join(import.meta.dirname.replace(/\\/g, '/'), '..', 'types')
		: '@vue/content-mapper/types';
}
