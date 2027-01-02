import type { LanguagePlugin } from '@volar/language-service';
import { createIRPipeline, type TypeScript, type VueCompilerOptions } from '@vue/content-mapper';
import { VueVirtualCode } from './virtualCode/index.js';

/** The plugin of the files that `vueCompilerOptions.format` reads: the host gives it no others. */
export function createVueLanguagePlugin(
	ts: TypeScript,
	vueCompilerOptions: VueCompilerOptions,
): LanguagePlugin<VueVirtualCode> {
	const pipeline = createIRPipeline(ts, vueCompilerOptions);
	return {
		createVirtualCode: (fileName, text, old) =>
			new VueVirtualCode(fileName, text, vueCompilerOptions, pipeline, ts, old),
	};
}
