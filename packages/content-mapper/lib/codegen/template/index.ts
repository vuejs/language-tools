import type { IRTemplate, TypeScript, VueCompilerOptions } from '../../types.js';
import type { ImportedSelf } from '../script/index.js';
import type { CodeRenderer } from '../tsCode.js';
import {
	createTemplateCodegenContext,
	flattenCodes,
	type TemplateCode,
	type TemplateCodegenContext,
	type TemplateDeclarations,
} from './context.js';
import type { ElementSlots } from './element.js';
import type { createTemplateReuse, TemplateCodegenScope } from './reuse.js';
import type { SlotOutletSlots } from './slotOutlet.js';
import { generateTemplateChild } from './templateChild.js';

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
	/** The names that the component of this file may be called by, each as `normalizeComponentName` gives it. */
	ownNames: ReadonlySet<string>;
	/** The mark of the component of this file, see `getSelfMark`. */
	selfMark: string;
	/** The component of this file as another file imports it (`getImportedSelf`). */
	importedSelf: ImportedSelf | undefined;
	// The setup bindings that a template directive refers to by its name, like `vFoo` for `v-foo`.
	localDirectives: Set<string>;
	// The keys of the `directives` option that template directives resolve to, by the name the template refers to them by.
	optionDirectives: Map<string, string>;
	/** The keys searched for each template directive that the `directives` option resolves only by its type. */
	unlistedOptionDirectives: Map<string, string[]>;
	// Bindings narrowed at least once anywhere in the template/styles; every
	// access of these is emitted with `.value`.
	dotValueBindings: Set<string>;
	inheritAttrs: boolean;
	/** Whether the component is generic: its template is in its setup function, with its type parameters. */
	isGeneric: boolean;
	/** The `name` option of the component. */
	componentName: string | undefined;
	/** The name that Vue gives the component by its file. */
	fileComponentName: string;
	templateScope: TemplateCodegenScope;
	/** Renders the code of each element; without it, the code of the template is its pieces. */
	render: CodeRenderer | undefined;
	/** Keeps the rendered code of the elements for the next version of the template. */
	reuse: ReturnType<typeof createTemplateReuse> | undefined;
	slots: ElementSlots & SlotOutletSlots;
}

export { generate as generateTemplate };

/**
 * The code of the template, in the scope of the template, and the code that ends the scope: the code at the end of
 * the template goes between them.
 */
function generate(options: TemplateCodegenOptions) {
	const elements = options.render && options.reuse?.start(options);
	const ctx = createTemplateCodegenContext(
		options.scriptLang,
		options.templateScope,
		options.template,
		options.render && {
			render: options.render,
			sourceText: getMappableText(options.template),
			elements,
		},
	);
	const templateCodes = ctx.collectCodes(generateWorker(options, ctx));
	const { ends, starts } = ctx.exitBlockScope();
	const vars: TemplateDeclarations = ctx;
	elements?.end();
	return {
		codes: flattenCodes([ends, templateCodes]),
		scopeEnd: starts,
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
		yield generateTemplateChild(options, ctx, template.ast);
	}
	yield* ctx.syntaxReports;
	yield* ctx.generateHoistVariables(options.scriptLang);
}

/** The content of `template` without what the format wrote as blanks, which is no copy of the file. */
function getMappableText({ content, blanks = [] }: IRTemplate) {
	let text = '';
	let end = 0;
	for (const blank of blanks) {
		text += content.slice(end, blank.start) + '\0'.repeat(blank.end - blank.start);
		end = blank.end;
	}
	return end ? text + content.slice(end) : content;
}
