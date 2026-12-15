import { getScriptLang } from '../../ir/scriptAnalysis';
import type { VueCodegenFile, VueCodegenFilePlugin } from '../plugin';
import type { TsCode } from '../tsCode';
import { typeAliasRef } from '../writers';

/**
 * What the attributes of the component fall through to, which the component names on its type; a user of the
 * component looks up there the attributes it writes that the component does not declare. The type of the attributes
 * themselves is built only for a template that reads `$attrs`.
 */
export function createInheritedAttrsPlugin(
	{ ir, analysis, template, name }: VueCodegenFile,
): VueCodegenFilePlugin<TsCode> {
	const InheritedAttrs = name('InheritedAttrs');
	const FallthroughTarget = name('FallthroughTarget');
	const FallthroughRequired = name('FallthroughRequired');
	const usesAttrs = () => analysis.getTemplateScope().dollarVars.has('$attrs');
	const hasInheritedAttrs = () => usesAttrs() && !!template.fallthroughAttrsType();
	const hasTarget = () => !!template.fallthroughTargetType();
	const hasRequired = () => hasTarget() && !!template.fallthroughRequiredType();
	return {
		templateReads: () => {
			const { fallthroughAttributes, checkRequiredFallthroughAttributes } = analysis.getResolvedOptions();
			return fallthroughAttributes ? { fallthroughAttrs: checkRequiredFallthroughAttributes ? 'required' : true } : {};
		},
		templateTypes: () => {
			const types = [];
			if (hasTarget()) {
				types.push({ name: FallthroughTarget, code: [template.fallthroughTargetType()!] });
			}
			if (hasRequired()) {
				types.push({ name: FallthroughRequired, code: [template.fallthroughRequiredType()!] });
			}
			if (hasInheritedAttrs()) {
				const type = template.fallthroughAttrsType()!;
				const { checkRequiredFallthroughAttributes } = analysis.getResolvedOptions();
				types.push({
					name: InheritedAttrs,
					code: [checkRequiredFallthroughAttributes ? type : `Partial<${type}>`],
				});
			}
			return types;
		},
		fallthroughLink: () =>
			hasTarget()
				? [template.fallthroughLinkType(`(${typeAliasRef(FallthroughTarget, getScriptLang(ir))})`)!]
				: [],
		fallthroughRequired: () => hasRequired() ? [typeAliasRef(FallthroughRequired, getScriptLang(ir))] : [],
		templateDollars: () => {
			if (!analysis.getTemplateScope().dollarVars.has('$attrs')) {
				return [];
			}
			const type = `import('${analysis.getResolvedOptions().lib}').ComponentPublicInstance['$attrs']`;
			return [[
				`{ $attrs: ${type}`,
				hasInheritedAttrs() ? ` & ${typeAliasRef(InheritedAttrs, getScriptLang(ir))}` : ``,
				` }`,
			]];
		},
	};
}
