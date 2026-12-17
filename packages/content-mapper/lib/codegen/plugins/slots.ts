import { computed } from 'alien-signals';
import { getScriptLang } from '../../ir/scriptAnalysis.js';
import { navigationFeatures } from '../../mappings/features.js';
import type { VueCodegenFile, VueCodegenFilePlugin } from '../plugin.js';
import { addDefineWithTypeTransforms } from '../script/scriptSetup.js';
import { Boundary, synthesizedIgnore, type TsCode } from '../tsCode.js';
import { endOfLine, newLine, typeAliasRef } from '../writers/index.js';
import { generatePropertyKey } from '../writers/stringLiteralKey.js';

/**
 * The slots of the component, decided here once for every kind of component: the slots that it declares
 * (`defineSlots`, which the slot outlets of the template are checked against, or the `slots` option of its `<script>`,
 * which Vue types), else the slots that its template renders or reads by a static name (`{}` when none), else none when
 * the component uses its slots in a way that does not list them (no template, a dynamic read of `$slots`, `useSlots()`,
 * a `render` option...), and the component takes any slot, as in Vue. `$slots` is `{}` in a template that renders none.
 */
export function createSlotsPlugin(
	{ ir, analysis, template, name }: VueCodegenFile,
): VueCodegenFilePlugin<TsCode> {
	const Slots = name('Slots');
	const slots = name('slots');
	const getDefineSlots = () => analysis.getScriptSetupRanges()?.defineSlots;
	// the template types its slot outlets only when no plugin declares the slots
	const getTemplateSlots = computed(() => {
		if (!ir.template || getDefineSlots()) {
			return;
		}
		const options = analysis.getScriptRanges()?.exportDefault?.options;
		if (
			options?.slots
			|| options?.readsBeyondTemplate
			|| options?.hasSpread
			|| (ir.script && !ir.scriptSetup && !options)
			|| analysis.getScriptRanges()?.usesSlots
		) {
			return;
		}
		// with `inferTemplateDollarSlots`, `$slots` and `useSlots()` are typed by the slots of the template, so that they
		// read none but those
		const inferDollarSlots = analysis.getResolvedOptions().inferTemplateDollarSlots;
		const { slots, dynamicSlots, slotReads, readsSlotsDynamically } = analysis.getTemplateScope();
		if (!inferDollarSlots && (readsSlotsDynamically || analysis.getScriptSetupRanges()?.useSlots.length)) {
			return;
		}
		const outlet = dynamicSlots[0] ?? slots[0]?.node;
		if (outlet && !template.slotOutletTypes(outlet)) {
			return;
		}
		const outletNames = new Set(slots.map(slot => slot.name));
		const reads = inferDollarSlots
			? []
			: slotReads.filter(({ name }) => !outletNames.has(name) && outletNames.add(name));
		return { slots, dynamicSlots, reads };
	});
	const getSlotsType = () =>
		getDefineSlots() || getTemplateSlots() ? typeAliasRef(Slots, getScriptLang(ir)) : undefined;
	return {
		templateReads: () => ({ slotOutlets: true }),
		rewrite({ scriptSetup }) {
			const defineSlots = getDefineSlots();
			if (!scriptSetup || !defineSlots) {
				return;
			}
			const { name, statement, callExp, typeArg } = defineSlots;
			addDefineWithTypeTransforms(scriptSetup, statement, callExp, typeArg, name, slots, Slots);
			if (!name) {
				scriptSetup.insertBefore(statement.end, `${newLine}void ${slots}${endOfLine}`);
			}
		},
		declaredSlots: () => {
			const defineSlots = getDefineSlots();
			return defineSlots && (defineSlots.name ?? slots);
		},
		componentSlots: () => {
			const type = getSlotsType();
			return type ? [type] : [];
		},
		templateTypes: () => {
			const templateSlots = getTemplateSlots();
			if (!templateSlots) {
				return [];
			}
			const templateBlock = ir.template!;
			const { slots, dynamicSlots, reads } = templateSlots;
			return [{
				name: Slots,
				code: [...(function*(): Generator<TsCode> {
					yield `{}`;
					for (const node of dynamicSlots) {
						const { name, props } = template.slotOutletTypes(node)!;
						yield `${newLine}& { [K in ${name}]?: (props: ${props}) => any }`;
					}
					for (const slot of slots) {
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
						yield `?: (props: ${template.slotOutletTypes(slot.node)!.props}) => any }`;
					}
					for (const read of reads) {
						yield `${newLine}& { `;
						const ignore = yield* Boundary.start(templateBlock, 0, 0, synthesizedIgnore);
						yield* generatePropertyKey(read.name, templateBlock, read.offset, { features: navigationFeatures });
						yield ignore.end();
						yield `?: (...args: any[]) => any }`;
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
