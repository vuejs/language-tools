import { registerModuleTransform } from './registerModuleTransform';

// Injected into the tsserver process via `--require` (see patchTypeScriptExtension in extension.ts)
const fs = require('node:fs') as typeof import('node:fs');
const path = require('node:path') as typeof import('node:path');

try {
	const entry = process.argv[1];
	// child processes forked by tsserver inherit
	// execArgv and re-run this file; only patch the tsserver entry itself
	if (entry && path.basename(entry) === 'tsserver.js') {
		const resolvedEntry = fs.realpathSync(entry);
		const typescriptPath = path.join(path.dirname(resolvedEntry), 'typescript.js');
		registerModuleTransform(typescriptPath, content => {
			// a project has the `.vue` files that its `include` matches, but `.vue` is not in the lists of the extensions
			// of TypeScript and JavaScript: those are what an import can leave out or write as another one
			content = content.replace(
				/function getSupportedExtensions\(/,
				(s: string) =>
					`function getSupportedExtensions(options, extraFileExtensions) {
						return [..._getSupportedExtensions(options, extraFileExtensions), [".vue"]];
					}\n` + s.replace('getSupportedExtensions', '_getSupportedExtensions'),
			);
			// `.vue` files do not count for the 20 MB of files other than TypeScript above which a project gets no language service
			content = content.replace(
				/getFilenameForExceededTotalSizeLimitForNonTsFiles\(name, options, fileNames, propertyReader\) \{/,
				(s: string) => s + `fileNames = fileNames.filter(file => !propertyReader.getFileName(file).endsWith(".vue"));`,
			);
			content = content.replace(
				/function changeExtension\(/,
				(s: string) =>
					`function changeExtension(path, newExtension) {
						return [".vue"].some(ext => path.endsWith(ext))
						? path + newExtension
						: _changeExtension(path, newExtension);
					}\n` + s.replace('changeExtension', '_changeExtension'),
			);
			content = content.replace(
				/const isJs = hasJSFileExtension\((.*?)\.fileName\)/,
				(_s: string, file: string) => `const isJs = isSourceFileJS(${file})`,
			);
			return content;
		});
	}
}
catch (error) {
	console.warn('[Vue] Failed to patch tsserver:', error);
}
