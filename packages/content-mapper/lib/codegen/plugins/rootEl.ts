import { computed } from 'alien-signals';
import { getScriptLang } from '../../ir/scriptAnalysis.js';
import type { VueCodegenFile, VueCodegenFilePlugin } from '../plugin.js';
import type { TsCode } from '../tsCode.js';
import { asType, newLine, typeAliasRef } from '../writers/index.js';

/** The type of the root element of the template, which the component exposes as `$el`. */
export function createRootElPlugin({ ir, analysis, template, name }: VueCodegenFile): VueCodegenFilePlugin<TsCode> {
	const RootEl = name('RootEl');
	/** The root elements of a template with a single root element in each branch. */
	const getRootElements = computed(() => {
		const { rootElements, singleRootNodes, dollarVars } = analysis.getTemplateScope();
		if (
			ir.template
			&& !singleRootNodes.has(null)
			&& (dollarVars.has('$el') || analysis.getResolvedOptions().inferComponentDollarEl)
		) {
			return rootElements;
		}
	});
	const getRootElTypes = computed(() => {
		const rootElements = getRootElements();
		if (!rootElements) {
			return;
		}
		const types = new Set<string>();
		for (const node of rootElements) {
			const instance = template.instanceType(node);
			types.add(instance ? `NonNullable<${instance}>['$el']` : template.elementType(node.tag));
		}
		return types.size ? types : undefined;
	});
	const hasRootEl = () => !!getRootElTypes();
	return {
		// a root element is in the scope of the end of the template
		templateReads: () => ({
			instances: new Map(getRootElements()?.map(node => [node, { hoisted: false }])),
		}),
		templateTypes: () => {
			const types = getRootElTypes();
			return types ? [{ name: RootEl, code: [...types].map(type => `${newLine}| ${type}`) }] : [];
		},
		templateDollars: () =>
			analysis.getTemplateScope().dollarVars.has('$el')
				? [[`{ $el: ${hasRootEl() ? typeAliasRef(RootEl, getScriptLang(ir)) : `any`} }`]]
				: [],
		componentOptions: () => {
			const { target, inferComponentDollarEl } = analysis.getResolvedOptions();
			const scriptLang = getScriptLang(ir);
			return target >= 3.5 && inferComponentDollarEl && hasRootEl()
				? [`__typeEl: ${asType(typeAliasRef(RootEl, scriptLang), scriptLang)}`]
				: [];
		},
		exposedInstanceTypes: () =>
			analysis.getResolvedOptions().inferComponentDollarEl && hasRootEl()
				? [`{ $el: ${typeAliasRef(RootEl, getScriptLang(ir))}; }`]
				: [],
	};
}
