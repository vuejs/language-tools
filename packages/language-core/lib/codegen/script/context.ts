import type { InlayHintInfo } from '../inlayHints';
import { getLocalTypesGenerator } from '../localTypes';
import type { ScriptCodegenOptions } from './index';

export type ScriptCodegenContext = ReturnType<typeof createScriptCodegenContext>;

export function createScriptCodegenContext(options: ScriptCodegenOptions) {
	const localTypes = getLocalTypesGenerator(options.vueCompilerOptions, options.scriptLang);
	const inlayHints: InlayHintInfo[] = [];

	return {
		generatedTypes: new Set<string>(),
		/**
		 * The types of the props that have defaults, and of the objects whose properties are those defaults as the
		 * `default` option of a prop takes them.
		 */
		propDefaults: undefined as { props: string[]; defaults: string[] } | undefined,
		localTypes,
		inlayHints,
	};
}
