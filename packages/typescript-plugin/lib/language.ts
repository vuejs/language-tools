import { getMapper, type Mapper, type SourceScript, type VirtualCode } from '@volar/language-core';
import type { SetupContext } from '@volar/typescript';

/**
 * The parts of the `Language` of Volar.js 2.4 that other TypeScript plugins read from `project.__vue__`, such as those of
 * WebStorm, Nuxt and prettify-ts.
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

export function createLegacyLanguage({ getScript }: Pick<SetupContext, 'getScript'>): LegacyLanguage {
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
			get: (code, script) => getMapper(script, code),
		},
	};
}
