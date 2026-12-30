import type { LanguagePlugin } from '@volar/language-service';
import { createIRPipeline, type TypeScript, type VueCompilerOptions } from '@vue/content-mapper';
import { getRootLanguageId, VueVirtualCode } from './virtualCode/index.js';

export function createVueLanguagePlugin<T>(
	ts: TypeScript,
	vueCompilerOptions: VueCompilerOptions,
	asFileName: (scriptId: T) => string,
): LanguagePlugin<T, VueVirtualCode> {
	const pipeline = createIRPipeline(ts, vueCompilerOptions);

	return {
		// Every file passed in is parsed by `vueCompilerOptions.format`; the host routes to this plugin only the
		// files of the `contentMappers` entry it was created for.
		getLanguageId() {
			return getRootLanguageId(vueCompilerOptions);
		},
		createVirtualCode(scriptId, _languageId, snapshot) {
			return new VueVirtualCode(asFileName(scriptId), snapshot, vueCompilerOptions, pipeline, ts);
		},
		updateVirtualCode(scriptId, code, snapshot) {
			return new VueVirtualCode(asFileName(scriptId), snapshot, vueCompilerOptions, pipeline, ts, code);
		},
	};
}
