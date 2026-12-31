import type { TemplateScope } from '../../template/templateScope.js';
import { AskedNames, trackOptions } from '../../template/tracked.js';
import type { IRTemplate, TemplateSource, TypeScript, VueCompilerOptions } from '../../types.js';
import type { ImportedSelf } from '../script/index.js';
import type { CodeRenderer } from '../tsCode.js';
import {
	createTemplateCodegenContext,
	flattenCodes,
	type TemplateCode,
	type TemplateCodegenContext,
	type TemplateDeclarations,
} from './context.js';
import type { ElementNodeSlots, ElementSlots } from './element.js';
import type { createTemplateReuse } from './reuse.js';
import type { SlotOutletSlots } from './slotOutlet.js';
import { generateNode, generateTemplateChild } from './templateChild.js';

/** What the code of the elements is generated from that is one for all of them. */
export interface TemplateCodegenOptions {
	typescript: TypeScript;
	vueCompilerOptions: VueCompilerOptions;
	template: TemplateSource;
	isVapor: boolean;
	scriptLang: string;
	setupRefs: ReadonlySet<string>;
	setupConsts: ReadonlySet<string>;
	setupBindings: ReadonlySet<string>;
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
	localDirectives: ReadonlySet<string>;
	// The keys of the `directives` option that template directives resolve to, by the name the template refers to them by.
	optionDirectives: ReadonlyMap<string, string>;
	/** The keys searched for each template directive that the `directives` option resolves only by its type. */
	unlistedOptionDirectives: ReadonlyMap<string, string[]>;
	// Bindings narrowed at least once anywhere in the template/styles; every
	// access of these is emitted with `.value`.
	dotValueBindings: ReadonlySet<string>;
	/** The variables that emit the events of `defineEmits`. */
	emitVariables: ReadonlySet<string>;
	/** The keys of the events that `defineEmits` declares in place (`getEventKey`). */
	declaredEventKeys: ReadonlySet<string>;
	/** The `$` names that the template reads from the variable of the code generation rather than the context. */
	dollarVars: ReadonlySet<string>;
	inheritAttrs: boolean;
	/** Whether the component is generic: its template is in its setup function, with its type parameters. */
	isGeneric: boolean;
	/** The `name` option of the component. */
	componentName: string | undefined;
	/** The name that Vue gives the component by its file. */
	fileComponentName: string;
	/** The scope analysis: `scopeParts` has one object for each element, which is another one if anything in it is. */
	scope: NodeFacts<TemplateScope, 'blockScopes' | 'scopeParts'>;
	facts: TemplateNodeFacts;
	slots: ElementSlots & SlotOutletSlots;
}

/**
 * What the scope analysis and the codegen plugins have for the nodes of the template. The code of an element asks them for
 * its nodes. A node that is moved has the same: an offset is from the start of the node, but for one of a piece of code.
 */
export type TemplateNodeFacts =
	& NodeFacts<TemplateScope, 'handlerForms' | 'vForAliases' | 'slotParameters' | 'classBindings' | 'singleRootNodes'>
	& NodeFacts<ElementNodeSlots, keyof ElementNodeSlots>;

type NodeFacts<T, K extends keyof T> = {
	[P in K]: T[P] extends ReadonlyMap<unknown, unknown> ? Pick<T[P], 'get' | 'has'>
		: T[P] extends ReadonlySet<unknown> ? Pick<T[P], 'has'>
		: never;
};

export interface TemplateOptions extends Omit<TemplateCodegenOptions, 'template'> {
	template: IRTemplate;
}

export interface TemplateRendering {
	/** Renders the code of each element. */
	render: CodeRenderer;
	/** Keeps the rendered code of the elements for the next version of the template. */
	reuse: ReturnType<typeof createTemplateReuse>;
}

export { generate as generateTemplate };

/**
 * The code of the template, in the scope of the template. Without `rendering`, the code is its pieces.
 */
function generate(untracked: TemplateOptions, rendering: TemplateRendering | undefined) {
	const { template } = untracked;
	const asked = new AskedNames();
	const elements = rendering?.reuse.start(untracked);
	// the code of the elements has no other way to the options
	const options: TemplateCodegenOptions = {
		...trackOptions(untracked, asked),
		template: template as unknown as TemplateSource,
	};
	const ctx = createTemplateCodegenContext(options.scriptLang, options.scope, template, {
		generate: (ctx, node, treatTemplateAsFragment) => generateNode(options, ctx, node, treatTemplateAsFragment),
		asked,
		rendering: rendering && { render: rendering.render, sourceText: getMappableText(template), elements },
	});
	const templateCodes = ctx.collectCodes(generateWorker(options, ctx, template));
	const members = ctx.exitBlockScope();
	const vars: TemplateDeclarations = ctx;
	elements?.end();
	return {
		codes: flattenCodes([members, templateCodes]),
		bindingReferences: ctx.bindingReferences,
		readsSelfMark: ctx.readsSelfMark(),
		vars,
	};
}

function* generateWorker(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	template: IRTemplate,
): Generator<TemplateCode> {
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
