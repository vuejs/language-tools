import type { ScriptCodegenOptions } from './index.js';
import { getLocalTypesGenerator } from './localTypes.js';

export type ScriptCodegenContext = ReturnType<typeof createScriptCodegenContext>;

export function createScriptCodegenContext(options: ScriptCodegenOptions) {
	const localTypes = getLocalTypesGenerator(options.vueCompilerOptions, options.scriptLang);

	return {
		generatedTypes: new Set<string>(),
		localTypes,
	};
}
