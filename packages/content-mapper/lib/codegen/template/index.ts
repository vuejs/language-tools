import type * as CompilerDOM from '@vue/compiler-dom';
import type { TemplateScope } from '../../template/templateScope.js';
import type { IRTemplate, TypeScript, VueCompilerOptions } from '../../types.js';
import { CodeSlot, createTemplateCodegenContext, type TemplateCode, type TemplateCodegenContext } from './context.js';
import type { ElementSlots } from './element.js';
import type { SlotOutletSlots } from './slotOutlet.js';
import { generateTemplateChild } from './templateChild.js';

/** The variables that the code of the template declares for its nodes, as the code at its end reads them. */
export interface TemplateVars {
	/** The instances of the components with a ref or a single root, and the hoisted one of a component with a ref. */
	componentInstanceVars: ReadonlyMap<CompilerDOM.ElementNode, { instanceVar: string; hoistedVar?: string }>;
	/** The props of the slot outlets when no slots are declared, and the name of one with a dynamic name, hoisted. */
	slotVars: ReadonlyMap<CompilerDOM.ElementNode, { propsVar: string; expVar?: string }>;
	/** The types that the attributes that fall through to the root take. */
	inheritedAttrTypes: ReadonlySet<string>;
	/**
	 * What the attributes that fall through are passed to, by the type the template passes out for it. `root`: a root
	 * of the template, of which one renders (the branches of a `v-if` chain); otherwise an element that binds `$attrs`,
	 * each of which receives the attributes. `name`: the type that names it where the component is declared, for a
	 * root that is an import. `maybeSelf`: both are `never` when it turns out to be the component itself.
	 */
	fallthroughTargets: ReadonlyMap<
		string,
		{ root: boolean; name?: string; maybeSelf?: boolean; component?: boolean }
	>;
	/**
	 * Types of the names that what receives the attributes needs and the template does not set on it. `roots`: of the
	 * roots of the template, of which one renders; empty when one of them needs nothing, or the template may render
	 * none of them. `others`: of the components that bind `$attrs` and render whatever the state of the component.
	 */
	fallthroughRequired: { roots: readonly string[]; others: readonly string[] };
}

export interface TemplateCodegenOptions {
	typescript: TypeScript;
	vueCompilerOptions: VueCompilerOptions;
	template: IRTemplate;
	isVapor: boolean;
	scriptLang: string;
	setupRefs: Set<string>;
	setupConsts: Set<string>;
	setupBindings: Set<string>;
	// The setup bindings that are imports: names of the top level in every shape of the generated code.
	importBindings: ReadonlySet<string>;
	/** The imports that may be the component of this file, by what they are called. */
	maybeSelfImports: ReadonlyMap<string, string>;
	/** Whether what is called `name` may be the component of this file, as far as the name tells. */
	isOwnName: (name: string) => boolean;
	/** The mark of the component of this file, see `getSelfMark`. */
	selfMark: string;
	/** The type of the component of this file as another file imports it (`getImportedSelfType`). */
	importedSelfType: string | undefined;
	// The setup bindings that a template directive refers to by its name, like `vFoo` for `v-foo`.
	localDirectives: Set<string>;
	// The keys of the `directives` option that template directives resolve to, by the name the template refers to them by.
	optionDirectives: Map<string, string>;
	/** The keys searched for each template directive that the `directives` option resolves only by its type. */
	unlistedOptionDirectives: Map<string, string[]>;
	// Bindings narrowed at least once anywhere in the template/styles; every
	// access of these is emitted with `.value`.
	dotValueBindings: Set<string>;
	/** The names that the scope around the block scopes lists, as far as the syntax shows them. */
	scopeNames: Set<string>;
	inheritAttrs: boolean;
	/** Whether the component is generic: its template is in its setup function, with its type parameters. */
	isGeneric: boolean;
	componentName: string;
	templateScope: TemplateScope;
	slots: ElementSlots & SlotOutletSlots;
}

export { generate as generateTemplate };

/**
 * The code of the template, in the scope of the template, and the code that ends the scope: the code at the end of
 * the template goes between them.
 */
function generate(options: TemplateCodegenOptions) {
	const ctx = createTemplateCodegenContext(
		options.scriptLang,
		options.templateScope,
		options.scopeNames,
		options.template,
	);
	const templateCodes: TemplateCode[] = [];
	for (const code of generateWorker(options, ctx)) {
		if (code instanceof CodeSlot) {
			templateCodes.push(code);
		}
		else {
			templateCodes.push(...ctx.generateWithDiagnosticDirectiveRanges(code));
		}
	}
	templateCodes.push(...ctx.generateDiagnosticDirectiveRangesEnd());
	const { ends, starts: scopeEnd } = ctx.exitBlockScope();
	const codes = [...ends, ...ctx.renderCodeSlots(templateCodes)];
	const vars: TemplateVars = {
		componentInstanceVars: ctx.componentInstanceVars,
		slotVars: ctx.slotVars,
		inheritedAttrTypes: ctx.inheritedAttrTypes,
		fallthroughTargets: ctx.fallthroughTargets,
		fallthroughRequired: {
			roots: options.inheritAttrs
					&& options.templateScope.alwaysSingleRoot
					&& ctx.fallthroughRequired.rootCount === options.templateScope.singleRootNodes.size
				? ctx.fallthroughRequired.roots
				: [],
			others: ctx.fallthroughRequired.others,
		},
	};
	return {
		codes,
		scopeEnd,
		bindingReferences: ctx.bindingReferences,
		readsSelfMark: ctx.readsSelfMark(),
		vars,
	};
}

function* generateWorker(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
): Generator<TemplateCode> {
	const { template } = options;
	ctx.enterBlockScope(template);
	if (template.ast) {
		yield* generateTemplateChild(options, ctx, template.ast);
	}
	yield* ctx.syntaxReports;
	yield* ctx.generateHoistVariables(options.scriptLang);
}
