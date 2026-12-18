import { getScriptLang } from '../../ir/scriptAnalysis.js';
import type { VueCodegenFile, VueCodegenFilePlugin } from '../plugin.js';
import type { TsCode } from '../tsCode.js';
import { typeAliasRef } from '../writers/index.js';

/**
 * What the attributes of the component fall through to, which the component names on its type; a user of the
 * component looks up there the attributes it writes that the component does not declare. The type of the attributes
 * themselves is built only for a template that reads `$attrs`.
 *
 * With it the component names the attributes its user must write: the names that what receives them needs (a
 * required prop of the root, and what that root names in turn) and the template does not set there. They are not
 * reported in the component, which a user who writes them makes work; a name the component declares as a prop does
 * not fall through, and stays reported at the root that misses it.
 *
 * Decided here once for every component, in three answers:
 * - what receives them: the root of the template (one of the roots of its `v-if` branches), and each element that
 *   binds `$attrs`;
 * - nothing (`never`), when the template has no such element and every read of the attributes is in view: Vue passes
 *   them to nothing, and an attribute the component does not declare is an error;
 * - no answer, when the component may read them where it is not shown (no template, `$attrs` in an expression of the
 *   template, `useAttrs()`, a `<script>` with `$attrs`, a `render` option, a `setup` that takes the context, `mixins`,
 *   `extends` or options that are not an object in view): the component takes any attribute, as it does in Vue.
 *
 * A listener is an attribute that the component itself may call: Vue's `emit` calls the listener of an event whether
 * the component declares the event or not. A component that declares no emits at all and may emit (`$emit` in its
 * template, or a `<script>` with component options, where `this.$emit` and the `emit` of `setup` are not ruled out)
 * is one more receiver, of every listener: one that nothing else declares is taken as `unknown`, and one that the
 * root declares keeps the type of the root, as the attribute must fit every receiver.
 */
// plain data, as a declaration file prints it: a function of the props it takes
const listenersReceiver = '((props: { [name: `on${Capitalize<string>}`]: unknown }) => void)';

export function createInheritedAttrsPlugin(
	{ ir, analysis, template, name }: VueCodegenFile,
): VueCodegenFilePlugin<TsCode> {
	const InheritedAttrs = name('InheritedAttrs');
	const FallthroughTarget = name('FallthroughTarget');
	const FallthroughRequired = name('FallthroughRequired');
	const usesAttrs = () => analysis.getTemplateScope().dollarVars.has('$attrs');
	const hasInheritedAttrs = () => usesAttrs() && !!template.fallthroughAttrsType();
	const hasTarget = () => !!template.fallthroughTargetType();
	const hasRequired = () => hasTarget() && !!template.fallthroughNeedsType();
	const mayEmitUndeclared = () => {
		const scriptRanges = analysis.getScriptRanges();
		return !!ir.template?.ast
			&& !analysis.getScriptSetupRanges()?.defineEmits
			&& !scriptRanges?.exportDefault?.options?.emits
			&& (!!scriptRanges?.exportDefault || analysis.getTemplateScope().templateNames.has('$emit'));
	};
	const readsAttrsElsewhere = () => {
		const scriptRanges = analysis.getScriptRanges();
		const options = scriptRanges?.exportDefault?.options;
		const { templateNames } = analysis.getTemplateScope();
		return !ir.template?.ast
			// read from the context, or from the variable of the code generation (`inferTemplateDollarAttrs`)
			|| templateNames.has('$attrs')
			|| usesAttrs()
			|| !!analysis.getScriptSetupRanges()?.useAttrs.length
			|| !!scriptRanges?.usesAttrs
			|| !!options?.readsBeyondTemplate
			|| !!options?.hasSpread
			|| (!!ir.script && !ir.scriptSetup && !options);
	};
	return {
		templateReads: () => ({
			fallthroughAttrs: true,
		}),
		templateTypes: () => {
			const types = [];
			if (hasTarget()) {
				types.push({ name: FallthroughTarget, code: [template.fallthroughTargetType()!] });
			}
			if (hasRequired()) {
				types.push({ name: FallthroughRequired, code: [template.fallthroughNeedsType()!] });
			}
			if (hasInheritedAttrs()) {
				types.push({ name: InheritedAttrs, code: [`Partial<${template.fallthroughAttrsType()!}>`] });
			}
			return types;
		},
		fallthroughLink: () => {
			const target = hasTarget()
				? template.fallthroughLinkType(`(${typeAliasRef(FallthroughTarget, getScriptLang(ir))})`)!
				: undefined;
			if (!target && readsAttrsElsewhere()) {
				return [];
			}
			const listeners = mayEmitUndeclared() ? listenersReceiver : undefined;
			return [target && listeners ? `{ __VLS_ftAll: [${target}, ${listeners}] }` : target ?? listeners ?? `never`];
		},
		fallthroughRequired: () =>
			hasRequired()
				? [template.fallthroughRequiredType(`(${typeAliasRef(FallthroughRequired, getScriptLang(ir))})`)!]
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
