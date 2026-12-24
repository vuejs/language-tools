import type { SetupContext } from '@volar/typescript';
import { getMapper, type Mapper, type SourceScript, type VirtualCode } from '@vue/language-core';

/**
 * The parts of the `Language` of Volar.js 2.4 that other TypeScript plugins read from `project.__vue__`, such as those of
 * WebStorm, Nuxt and prettify-ts.
 *
 * @deprecated Use `getScript` and `getServiceScript` of `project.__vue__`; removed in v4.
 */
export interface LegacyLanguage {
	scripts: {
		get(fileName: string): SourceScript<string> | undefined;
		/** Knows the codes of the scripts that `get` gave. */
		fromVirtualCode(code: VirtualCode): SourceScript<string>;
	};
	maps: {
		get(code: VirtualCode, script: SourceScript<string>): Mapper;
	};
}

export function createLegacyLanguage({ getScript, getServiceScript }: SetupContext): LegacyLanguage {
	const codeToScript = new WeakMap<VirtualCode, SourceScript<string>>();

	return {
		scripts: {
			get(fileName) {
				const script = getScript(fileName);
				for (const code of script?.generated?.embeddedCodes.values() ?? []) {
					codeToScript.set(code, script!);
				}
				return script;
			},
			fromVirtualCode(code) {
				const script = codeToScript.get(code);
				if (!script) {
					throw new Error(`No script for the code ${code.id}: read the script with \`scripts.get\` first.`);
				}
				return script;
			},
		},
		maps: {
			get(code, script) {
				// What the plugin of Nuxt changes in the map of a file has to show in the answers: it is the one that these use.
				const [serviceScript, , sourceScript] = getServiceScript(script.fileName);
				return serviceScript?.code.id === code.id && sourceScript?.snapshot === script.snapshot
					? getMapper(sourceScript, serviceScript.code)
					: getMapper(script, code);
			},
		},
	};
}
