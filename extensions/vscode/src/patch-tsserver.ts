import { registerModuleTransform } from './registerModuleTransform';

// Injected into the tsserver process via `--require` (see patchTypeScriptExtension in extension.ts)
const fs = require('node:fs') as typeof import('node:fs');
const path = require('node:path') as typeof import('node:path');

/**
 * What TypeScript decides about `.vue` files without asking a plugin: places in `typescript.js`, and what each gets
 * after it.
 */
const edits: Record<string, string> = {
	// Without it a referenced project has no `.vue` files: TS6307 where a test imports a component (#4750), and a rename
	// or a search for references that leaves files of that project out.
	// The one caller with "node" in its list asks what an import can leave out: `.vue` is not to leave out.
	'function getSupportedExtensions(options, extraFileExtensions) {': `
		if (!extraFileExtensions?.some(({ extension }) => extension === "node")) {
			extraFileExtensions = [
				...extraFileExtensions ?? [],
				{ extension: ".vue", isMixedContent: false, scriptKind: 7 /* Deferred */ },
			];
		}`,
	// Without it the output of a `.vue` file has the name of the file itself, and tsserver follows one to the other until
	// "Maximum call stack size exceeded" (#6060).
	'function changeExtension(path, newExtension) {': `
		if (path.endsWith(".vue")) return path + newExtension;`,
	// Without it a project with more than 20 MB of `.vue` files loses its language service: files that the first edit
	// gives to a project count for the limit of what is not TypeScript.
	'getFilenameForExceededTotalSizeLimitForNonTsFiles(name, options, fileNames, propertyReader) {': `
		fileNames = fileNames.filter(file => !propertyReader.getFileName(file).endsWith(".vue"));`,
	// Without it the quick fix for a JSDoc type in a JavaScript `<script>` adds an `import` that only TypeScript can have:
	// the name of a `.vue` file does not tell its language (#6069).
	'const isJs = hasJSFileExtension(sourceFile.fileName)': ' || isSourceFileJS(sourceFile)',
};

/**
 * Makes all edits or none, as the first one alone would crash tsserver. One `replace` for all of them, as each makes a
 * copy of the 9 MB of `typescript.js`.
 */
export function patchTypeScript(source: string) {
	const places = Object.keys(edits);
	const found: string[] = [];
	const patched = source.replace(
		new RegExp(places.map(place => place.replace(/[()[\]{}.]/g, '\\$&')).join('|'), 'g'),
		place => {
			found.push(place);
			return place + edits[place];
		},
	);
	const failed = places.filter(place => found.filter(other => other === place).length !== 1);
	if (failed.length) {
		console.warn('[Vue] Failed to patch tsserver, not found once:', failed);
		return source;
	}
	return patched;
}

try {
	const entry = process.argv[1];
	// child processes forked by tsserver inherit
	// execArgv and re-run this file; only patch the tsserver entry itself
	if (entry && path.basename(entry) === 'tsserver.js' && !isSyntaxServer()) {
		const resolvedEntry = fs.realpathSync(entry);
		registerModuleTransform(path.join(path.dirname(resolvedEntry), 'typescript.js'), patchTypeScript);
	}
}
catch (error) {
	console.warn('[Vue] Failed to patch tsserver:', error);
}

/**
 * VS Code runs a second tsserver that answers while the first one loads a project. It reads no tsconfig and has no
 * quick fixes, so nothing that the edits are for happens in it.
 */
function isSyntaxServer() {
	return process.argv.includes('partialSemantic');
}
