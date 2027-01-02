import type { VueCodegenFile, VueCodegenFilePlugin } from '../plugin.js';
import { addMacroTransforms, generateMacroCall, type MacroNames } from '../script/scriptSetup.js';
import type { TsCode } from '../tsCode.js';

/**
 * The emits that `defineEmits` declares: its type argument, which the component checks against from Vue 3.5 unless it
 * is a union, and what it returns.
 */
export function createEmitsPlugin({ ts, ir, analysis, name }: VueCodegenFile): VueCodegenFilePlugin<TsCode> {
	const Emit = name('Emit');
	const emit = name('emit');
	const getDefineEmits = () => analysis.getScriptSetupRanges()?.defineEmits;
	const getNames = (): MacroNames => {
		const defineEmits = getDefineEmits();
		// the generated code reads a union through what the call returns, so only a call to repeat needs a name for it
		return { type: defineEmits?.name && defineEmits.hasUnionTypeArg ? undefined : Emit, value: emit };
	};
	return {
		rewrite({ scriptSetup }) {
			const defineEmits = getDefineEmits();
			if (scriptSetup && defineEmits) {
				addMacroTransforms(ts, ir.scriptSetup!, scriptSetup, defineEmits, getNames());
			}
		},
		setupBody: () => {
			const defineEmits = getDefineEmits();
			return defineEmits ? [[...generateMacroCall(ts, ir.scriptSetup!, defineEmits, getNames())]] : [];
		},
		emits: () => {
			const defineEmits = getDefineEmits();
			if (!defineEmits) {
				return [];
			}
			return [{
				type: defineEmits.typeArg && !defineEmits.hasUnionTypeArg ? Emit : undefined,
				emit: `typeof ${defineEmits.name ?? emit}`,
			}];
		},
	};
}
