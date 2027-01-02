import type { ElementNode } from '@vue/compiler-dom';
import { computed } from 'alien-signals';
import { getScriptLang } from '../../ir/scriptAnalysis.js';
import { navigationFeatures } from '../../mappings/features.js';
import { getAssetKeys, getSelfComponentName, hyphenateTag } from '../../names.js';
import { names } from '../names.js';
import type { VueCodegenFile, VueCodegenFilePlugin } from '../plugin.js';
import { addMacroTransforms, generateMacroCall } from '../script/scriptSetup.js';
import { Boundary, synthesizedIgnore, type TsCode } from '../tsCode.js';
import { endOfLine, generateTypedVar, isTsLang, newLine } from '../writers/index.js';
import { generatePropertyKey, toStringLiteral } from '../writers/stringLiteral.js';

/**
 * The slots of the component, decided here once for every kind of component: the slots that it declares
 * (`defineSlots`, which the slot outlets of the template are checked against, or the `slots` option of its `<script>`,
 * which Vue types), else the slots that its template renders or reads by a static name (`{}` when none), and any other
 * name too when the component may use slots that its template does not list (a dynamic read of `$slots`, `useSlots()`,
 * a `render` option...). Else none, and the component takes any slot, as in Vue: without a template, and with options
 * that may declare the slots. `$slots` is `{}` in a template that renders none.
 */
export function createSlotsPlugin(
	file: VueCodegenFile,
): VueCodegenFilePlugin<TsCode> {
	const { ts, ir, analysis, template, name } = file;
	const Slots = name('Slots');
	const slots = name('slots');
	const passedOn = name('passedOn');
	const getDefineSlots = () => analysis.getScriptSetupRanges()?.defineSlots;
	// the template types its slot outlets only when no plugin declares the slots
	const getTemplateSlots = computed(() => {
		if (!ir.template || getDefineSlots()) {
			return;
		}
		const options = analysis.getScriptRanges()?.exportDefault?.options;
		if (options?.slots || options?.hasSpread || (ir.script && !ir.scriptSetup && !options)) {
			return;
		}
		// with `inferTemplateDollarSlots`, `$slots` and `useSlots()` are typed by the slots of the template, so that they
		// read none but those
		const inferDollarSlots = analysis.getResolvedOptions().inferTemplateDollarSlots;
		const { slots, dynamicSlots, slotReads, readsSlotsDynamically } = analysis.getTemplateScope();
		const takesOtherSlots = !!options?.readsBeyondTemplate
			|| !!analysis.getScriptRanges()?.usesSlots
			|| (!inferDollarSlots && (readsSlotsDynamically || !!analysis.getScriptSetupRanges()?.useSlots.length));
		const outlet = dynamicSlots[0] ?? slots[0]?.node;
		if (outlet && !template.slotOutletTypes(outlet)) {
			return;
		}
		const outletNames = new Set(slots.map(slot => slot.name));
		const reads = inferDollarSlots
			? []
			: slotReads.filter(({ name }) => !outletNames.has(name) && outletNames.add(name));
		return { slots, dynamicSlots, reads, takesOtherSlots };
	});
	/** The outlets that pass on what a slot of the component is given, by the variable that has the type of each. */
	const getPassedOn = computed(() =>
		new Map(
			getTemplateSlots() ? [...analysis.getCircularOutlets().keys()].map((node, i) => [node, `${passedOn}_${i}`]) : [],
		)
	);
	const getSlotsType = () =>
		getDefineSlots()
			// the alias of the type argument of `defineSlots`, which the code of the user declares
			? isTsLang(getScriptLang(ir)) ? Slots : `typeof ${Slots}`
			: getTemplateSlots()
			? `typeof ${Slots}`
			: undefined;
	return {
		templateReads: () => ({ slotOutlets: true }),
		rewrite({ scriptSetup }) {
			const defineSlots = getDefineSlots();
			if (scriptSetup && defineSlots) {
				addMacroTransforms(ts, ir.scriptSetup!, scriptSetup, defineSlots, { type: Slots, value: slots });
			}
		},
		setupBody: () => {
			const defineSlots = getDefineSlots();
			if (!defineSlots || defineSlots.name) {
				return [];
			}
			return [[
				...generateMacroCall(ts, ir.scriptSetup!, defineSlots, { type: Slots, value: slots }),
				// only the outlets of the template read it
				`void ${slots}${endOfLine}`,
			]];
		},
		declaredSlots: () => {
			const defineSlots = getDefineSlots();
			return defineSlots && (defineSlots.name ?? slots);
		},
		componentSlots: () => {
			const type = getSlotsType();
			return type ? [type] : [];
		},
		// Where such an outlet gives its slot nothing else, the others say what the slot is given. Where there is no other,
		// or where it gives something of its own besides, the props are `any`. Where another component is registered by the
		// name of the file, the tags of that name are that component (`__VLS_WithComponent`), and the outlet is one like any
		// other. A variable has the type, as a declaration file prints the condition where the slots have it.
		templateBody: () => {
			const variables = getPassedOn();
			if (!variables.size) {
				return [];
			}
			const { slots } = getTemplateSlots()!;
			const given = new Set(slots.filter(({ node }) => !variables.has(node)).map(({ name }) => name));
			const slotNames = new Map(slots.map(({ node, name }) => [node, name]));
			const keys = getAssetKeys(hyphenateTag(getSelfComponentName(file.fileName))).map(toStringLiteral).join(` | `);
			return [...variables].map(([node, variable]) => [
				...generateTypedVar('let', variable, getScriptLang(ir), function*() {
					const { givesMore, unlessRegistered } = analysis.getCircularOutlets().get(node)!;
					const type = !givesMore && given.has(slotNames.get(node)!) ? `unknown` : `(props: any) => any`;
					if (!unlessRegistered) {
						yield type;
						return;
					}
					yield `((${keys}) & (typeof ${names.LocalComponentNames} | keyof typeof ${names.GlobalComponents})) extends never ? ${type}`;
					yield ` : (props: ${template.slotOutletTypes(node)!.props}) => any`;
				}),
			]);
		},
		templateTypes: () => {
			const templateSlots = getTemplateSlots();
			if (!templateSlots) {
				return [];
			}
			const templateBlock = ir.template!;
			const { slots, dynamicSlots, reads, takesOtherSlots } = templateSlots;
			const getSlotType = (node: ElementNode) => {
				const passedOn = getPassedOn().get(node);
				return passedOn ? `typeof ${passedOn}` : `(props: ${template.slotOutletTypes(node)!.props}) => any`;
			};
			// of the outlets of one slot, its content has the props of the last
			const outlets = [...dynamicSlots.map(node => ({ node, name: undefined })), ...slots]
				.map(slot => ({ slot, isLast: !!analysis.getCircularOutlets().get(slot.node)?.givesMore }))
				.sort((a, b) => Number(a.isLast) - Number(b.isLast));
			return [{
				name: Slots,
				code: [...(function*(): Generator<TsCode> {
					yield `{}`;
					for (const { slot } of outlets) {
						if (slot.name === undefined) {
							yield `${newLine}& { [K in ${template.slotOutletTypes(slot.node)!.name}]?: ${getSlotType(slot.node)} }`;
							continue;
						}
						yield `${newLine}& { `;
						const ignore = yield* Boundary.start(templateBlock, 0, 0, synthesizedIgnore);
						if (slot.name && slot.offset !== undefined) {
							yield* generatePropertyKey(slot.name, templateBlock, slot.offset, { features: navigationFeatures });
						}
						else {
							const boundary = yield* Boundary.start(templateBlock, ...slot.tagRange, { features: navigationFeatures });
							yield `default`;
							yield boundary.end();
						}
						yield ignore.end();
						yield `?: ${getSlotType(slot.node)} }`;
					}
					for (const read of reads) {
						yield `${newLine}& { `;
						const ignore = yield* Boundary.start(templateBlock, 0, 0, synthesizedIgnore);
						yield* generatePropertyKey(read.name, templateBlock, read.offset, { features: navigationFeatures });
						yield ignore.end();
						yield `?: (...args: any[]) => any }`;
					}
					if (takesOtherSlots) {
						yield `${newLine}& { [name: string]: ((...args: any[]) => any) | undefined }`;
					}
				})()],
			}];
		},
		templateDollars: () => {
			if (!analysis.getTemplateScope().dollarVars.has('$slots')) {
				return [];
			}
			return [[`{ $slots: ${getSlotsType() ?? `{}`} }`]];
		},
	};
}
