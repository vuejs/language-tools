import { getScriptLang } from '../../ir/scriptAnalysis';
import type { VueCodegenFile, VueCodegenFilePlugin } from '../plugin';
import type { TsCode } from '../tsCode';
import { typeAliasRef } from '../writers';

/**
 * The attributes that fall through to the root of the template: the component takes them as props, and names what
 * receives them (`__VLS_fallthrough`), which a reader of that link follows level by level.
 */
export function createInheritedAttrsPlugin(
	{ ir, analysis, template, name }: VueCodegenFile,
): VueCodegenFilePlugin<TsCode> {
	const InheritedAttrs = name('InheritedAttrs');
	const FallthroughTarget = name('FallthroughTarget');
	const hasInheritedAttrs = () => !!template.fallthroughAttrsType();
	const hasTarget = () => !!template.fallthroughTargetType();
	return {
		// with required fallthrough attributes, the parent passes what the root lacks, which the root then misses no more
		templateReads: () => {
			const { fallthroughAttributes, checkRequiredFallthroughAttributes } = analysis.getResolvedOptions();
			return fallthroughAttributes ? { fallthroughAttrs: checkRequiredFallthroughAttributes ? 'required' : true } : {};
		},
		templateTypes: () => {
			const types = [];
			if (hasTarget()) {
				types.push({ name: FallthroughTarget, code: [template.fallthroughTargetType()!] });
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
		fallthroughProps: () => hasInheritedAttrs() ? [typeAliasRef(InheritedAttrs, getScriptLang(ir))] : [],
		fallthroughLink: () =>
			hasTarget()
				? [template.fallthroughLinkType(`(${typeAliasRef(FallthroughTarget, getScriptLang(ir))})`)!]
				: [],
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
