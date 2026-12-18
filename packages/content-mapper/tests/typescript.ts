import { createRequire } from 'node:module';
import type { API } from 'typescript/sync' with { 'resolution-mode': 'import' };
import type { TypeScript } from '../lib/types.js';

const require = createRequire(import.meta.url);

const { API: TypeScriptAPI }: { API: typeof API } = require('typescript/sync');
let api: API | undefined;

export const ts: TypeScript = {
	...require('typescript/ast'),
	createSourceFile(fileName, sourceText, _languageVersion, _setParentNodes, scriptKind) {
		const retained = (api ??= new TypeScriptAPI()).createSourceFile(fileName, sourceText, { scriptKind });
		retained.dispose();
		return retained.sourceFile;
	},
	createSourceFiles(files) {
		return files.map(({ fileName, sourceText, scriptKind }) =>
			ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, false, scriptKind)
		);
	},
};

export function createSnapshot(text: string) {
	return {
		getText: (start: number, end: number) => text.slice(start, end),
		getLength: () => text.length,
		getChangeRange: () => undefined,
	};
}
