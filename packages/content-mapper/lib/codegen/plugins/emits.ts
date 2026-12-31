import { getScriptLang } from '../../ir/scriptAnalysis.js';
import { type EventName, getEventKey } from '../../script/eventNames.js';
import type { DefineEmits } from '../../script/scriptSetupRanges.js';
import type { IRScriptSetup } from '../../types.js';
import { names } from '../names.js';
import type { VueCodegenFile, VueCodegenFilePlugin } from '../plugin.js';
import { addMacroTransforms, generateMacroCall, type MacroNames } from '../script/scriptSetup.js';
import type { TsCode } from '../tsCode.js';
import { generateEventKey, generateEventLink, isDeclaredByType } from '../writers/eventNames.js';
import { endOfLine, generateTypedVar } from '../writers/index.js';

/**
 * The emits that `defineEmits` declares: its type argument, which the component checks against from Vue 3.5 unless it
 * is a union, and what it returns. Beside these, its events as the properties of a variable, which all places of an event
 * in the component lead to.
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
			return defineEmits
				? [
					// the names in its runtime argument lead to the events
					[...generateMacroCall(ts, ir.scriptSetup!, defineEmits, getNames(), 0)],
					[...generateEvents(ir.scriptSetup!, defineEmits)],
				]
				: [];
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

	function* generateEvents(scriptSetup: IRScriptSetup, defineEmits: DefineEmits): Generator<TsCode> {
		const { type } = getNames();
		yield* generateTypedVar('let', names.events, getScriptLang(ir), function*() {
			yield `{ `;
			for (const name of defineEmits.declaredNames) {
				const key = !isDeclaredByType(name) && generateNameKey(scriptSetup, name);
				if (key) {
					yield key;
					// a method can have more than one declaration, as an event with overloads does, or `myEvent` beside `my-event`
					yield `(): void; `;
				}
			}
			yield `}`;
			if (defineEmits.typeArg && type) {
				yield ` & ${type}`;
			}
		});
		yield `void ${names.events}${endOfLine}`;
		for (const name of defineEmits.emittedNames) {
			const key = generateNameKey(scriptSetup, name);
			if (key) {
				yield* generateEventLink(key);
			}
		}
	}

	function generateNameKey(scriptSetup: IRScriptSetup, name: EventName) {
		const key = getEventKey(name.text);
		return key && generateEventKey(key, name, scriptSetup, scriptSetup.content.slice(name.start, name.end));
	}
}
