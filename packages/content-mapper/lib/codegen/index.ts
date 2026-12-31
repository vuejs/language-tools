import { computed } from 'alien-signals';
import { getScriptLang, type ScriptAnalysis } from '../ir/scriptAnalysis.js';
import type { VueSource } from '../ir/vueSource.js';
import { getSelfComponentName } from '../names.js';
import type { ScriptLang } from '../script/compileScript.js';
import { getDeclaredEventKeys, getEmitVariables } from '../script/eventNames.js';
import { endsWithComma, parseTypeParameters } from '../script/typeParameters.js';
import type { IR, TypeScript } from '../types.js';
import { attribute, type FilePlugin, getPluginOfError, mergeSlots } from './filePlugin.js';
import { createPluginNames, names } from './names.js';
import {
	type CodegenPlugin,
	recordEdits,
	rewriteScripts,
	type VueCodegenFile,
	type VueCodegenTemplate,
} from './plugin.js';
import { createEmitsPlugin } from './plugins/emits.js';
import { createInheritedAttrsPlugin } from './plugins/inheritedAttrs.js';
import { createModelPlugin } from './plugins/model.js';
import { createPropsPlugin } from './plugins/props.js';
import { createRefsPlugin } from './plugins/refs.js';
import { createRootElPlugin } from './plugins/rootEl.js';
import { createSlotsPlugin } from './plugins/slots.js';
import { generateScript, getImportedSelf } from './script/index.js';
import { isGenericSetup } from './script/scriptSetup.js';
import { getSelfMark } from './selfMark.js';
import { createStylePlugin } from './style/index.js';
import { generateTemplate } from './template/index.js';
import { createTemplateReuse } from './template/reuse.js';
import type { CodeRenderer, PlacedCode, TsPiece } from './tsCode.js';

/** The generated TypeScript / JavaScript code of a Vue file, and the language TypeScript should see it as. */
export interface ServiceScript<Code = TsPiece> {
	lang: ScriptLang;
	codes: Code[];
}

/** The built-in codegen plugins, in the order that their code takes in each slot, before the other plugins. */
export const builtinPlugins: readonly CodegenPlugin[] = [
	{ name: 'vue:slots', create: createSlotsPlugin },
	{ name: 'vue:inherited-attrs', create: createInheritedAttrsPlugin },
	{ name: 'vue:refs', create: createRefsPlugin },
	{ name: 'vue:root-el', create: createRootElPlugin },
	{ name: 'vue:style', create: createStylePlugin },
	{ name: 'vue:emits', create: createEmitsPlugin },
	{ name: 'vue:props', create: createPropsPlugin },
	{ name: 'vue:model', create: createModelPlugin },
];

export function generateServiceScript(
	ts: TypeScript,
	fileName: string,
	ir: IR,
	analysis: ScriptAnalysis,
	plugins: readonly CodegenPlugin[] = [],
	identity = fileName,
): ServiceScript {
	return useCodegen(ts, fileName, identity, ir, analysis, [...builtinPlugins, ...plugins], undefined)();
}

/**
 * The code generation of a Vue file as a graph of computed sections over its IR and script analysis, so that a
 * change of the source regenerates only the sections that read it. With `render`, the code of the elements of the template
 * is rendered by it.
 */
export function useServiceScript(
	ts: TypeScript,
	source: VueSource,
	plugins: readonly CodegenPlugin[],
): () => ServiceScript;
export function useServiceScript(
	ts: TypeScript,
	source: VueSource,
	plugins: readonly CodegenPlugin[],
	render: CodeRenderer,
): () => ServiceScript<TsPiece | PlacedCode>;
export function useServiceScript(
	ts: TypeScript,
	source: VueSource,
	plugins: readonly CodegenPlugin[],
	render?: CodeRenderer,
): () => ServiceScript<TsPiece | PlacedCode> {
	return useCodegen(
		ts,
		source.fileName,
		source.identity,
		source.ir,
		source.analysis,
		[...builtinPlugins, ...plugins],
		render,
	);
}

/**
 * The code of a Vue file whose generation with `plugins` threw `error`, so that the failure reaches the user as an error
 * of the file (#6456): without each plugin that throws, which contributes nothing, as what it gave before it threw
 * cannot be told from what it would have given, and with a statement that reports each failure as a type error at the
 * start of the file. A failure of no plugin, as a value thrown that is not an object, leaves no other code. The type
 * errors of a JavaScript file show with `checkJs` only, so its failures are `unreported`. Each generation runs on a
 * source that `createSource` gives, as a computed section that threw holds no value until its inputs change.
 */
export function generateAfterFailure(
	ts: TypeScript,
	createSource: () => VueSource,
	plugins: readonly CodegenPlugin[],
	error: unknown,
): { source: VueSource; script: ServiceScript; unreported: readonly string[] } {
	const allPlugins = [...builtinPlugins, ...plugins];
	const failed = new Set<CodegenPlugin>();
	const messages: string[] = [];
	while (true) {
		const source = createSource();
		const lang = getScriptLang(source.ir);
		const withFailures = (codes: readonly TsPiece[]) =>
			lang === 'ts' || lang === 'tsx'
				? { source, script: { lang, codes: [...codes, ...generateFailures(source.ir, messages)] }, unreported: [] }
				: { source, script: { lang, codes: [...codes] }, unreported: messages };
		messages.push(`Failed to generate the virtual code: ${error instanceof Error ? error.message : String(error)}`);
		const plugin = getPluginOfError(error);
		if (!plugin) {
			return withFailures([]);
		}
		failed.add(plugin);
		try {
			const { codes } = useCodegen(
				ts,
				source.fileName,
				source.identity,
				source.ir,
				source.analysis,
				allPlugins.filter(plugin => !failed.has(plugin)),
				undefined,
			)();
			return withFailures(codes);
		}
		catch (next) {
			error = next;
		}
	}
}

/** Statements that each report a failure of the code generation of `ir` as a type error at the start of the file. */
function* generateFailures(ir: IR, messages: readonly string[]): Generator<TsPiece> {
	for (const message of messages) {
		yield `\n`;
		yield {
			source: ir,
			start: 0,
			end: 0,
			data: { features: 0 },
			text: `${JSON.stringify(`[Vue] ${message}`)} satisfies never`,
		};
		yield `;\n`;
	}
}

function useCodegen(
	ts: TypeScript,
	fileName: string,
	identity: string,
	ir: IR,
	analysis: ScriptAnalysis,
	plugins: readonly CodegenPlugin[],
	render: undefined,
): () => ServiceScript;
function useCodegen(
	ts: TypeScript,
	fileName: string,
	identity: string,
	ir: IR,
	analysis: ScriptAnalysis,
	plugins: readonly CodegenPlugin[],
	render: CodeRenderer | undefined,
): () => ServiceScript<TsPiece | PlacedCode>;
function useCodegen(
	ts: TypeScript,
	fileName: string,
	identity: string,
	ir: IR,
	analysis: ScriptAnalysis,
	plugins: readonly CodegenPlugin[],
	render: CodeRenderer | undefined,
): () => ServiceScript<TsPiece | PlacedCode> {
	const {
		getResolvedOptions,
		getScriptRanges,
		getScriptSetupRanges,
		getSetupBindings,
		getSetupConsts,
		getSetupRefs,
		getLocalComponents,
		getLocalDirectives,
		getOptionDirectives,
		getUnlistedOptions,
		getTemplateScope,
		getScopeBindings,
		getDotValueBindings,
		getIsVapor,
		getInheritAttrs,
		getComponentName,
	} = analysis;

	const getTemplateVars = () => getGeneratedTemplate()?.vars;
	const template: VueCodegenTemplate = {
		instanceType(node) {
			const instance = getTemplateVars()?.componentInstanceVars.get(node);
			return instance && `typeof ${instance.hoistedVar ?? instance.instanceVar}`;
		},
		elementType: tag => `typeof ${names.Elements}['${tag}']`,
		slotOutletTypes(node) {
			const outlet = getTemplateVars()?.slotVars.get(node);
			return outlet && {
				props: `typeof ${outlet.propsVar}`,
				name: outlet.expVar && `NonNullable<typeof ${outlet.expVar}>`,
			};
		},
		fallthroughTargetType() {
			const targets = [...getTemplateVars()?.fallthroughTargets ?? []];
			return targets.length ? `[${targets.map(([type]) => type).join(`, `)}]` : undefined;
		},
		fallthroughLinkType(passedOut) {
			// Of the roots of the template one renders: alternatives, a union. Each element that binds `$attrs` receives
			// the attributes besides: with several receivers, they must fit all of them.
			const targets = [...getTemplateVars()?.fallthroughTargets ?? []].map(([, { root, name, maybeSelf }], i) => ({
				root,
				maybeSelf,
				type: `${name ? `${name} | ` : ``}${passedOut}[${i}]`,
			}));
			const roots = targets.filter(({ root }) => root);
			const receivers = [
				...roots.length
					? [{ type: roots.map(({ type }) => type).join(` | `), maybeSelf: roots.every(({ maybeSelf }) => maybeSelf) }]
					: [],
				...targets.filter(({ root }) => !root),
			];
			return receivers.length > 1
				? `{ __VLS_ftAll: [${
					receivers.map(({ type, maybeSelf }) =>
						// the component itself is no target (`never`), which here is one that asks nothing of the attributes
						maybeSelf ? `[${type}] extends [never] ? ((props: {}) => void) : ${type}` : type
					).join(`, `)
				}] }`
				: receivers[0]?.type;
		},
		fallthroughAttrsType() {
			const attrTypes = [...getTemplateVars()?.inheritedAttrTypes ?? []];
			return attrTypes.length ? attrTypes.join(` & `) : undefined;
		},
	};
	// each snapshot creates the plugins of the file in order, so that they take the same names
	const getFilePlugins = computed(() => {
		const pluginNames = createPluginNames();
		let naming = true;
		const filePlugins = plugins.map((codegenPlugin): FilePlugin => {
			const { name, create } = codegenPlugin;
			const nameOf = pluginNames(name);
			const names = new Set<string>();
			const file: VueCodegenFile = {
				ts,
				fileName,
				ir,
				analysis,
				template,
				name(hint) {
					if (!naming) {
						throw new TypeError(`The codegen plugin '${name}' named ${JSON.stringify(hint)} after its codegen.`);
					}
					const pluginName = nameOf(hint);
					names.add(pluginName);
					return pluginName;
				},
			};
			const plugin = attribute(codegenPlugin, () => create(file, names));
			const getEdits = computed(() =>
				attribute(codegenPlugin, () => recordEdits(name, ir, plugin.rewrite?.bind(plugin)))
			);
			return { ...plugin, name, plugin: codegenPlugin, getEdits };
		});
		naming = false;
		return filePlugins;
	});
	const slots = mergeSlots(getFilePlugins, ir);
	const getIsGeneric = computed(() =>
		!!ir.scriptSetup && isGenericSetup(ir.scriptSetup, slots.generic(), getScriptLang(ir), getResolvedOptions())
	);

	const getMark = computed(() => getSelfMark(identity));

	const rendering = render && { render, reuse: createTemplateReuse(analysis.getNodeMatcher()) };

	const getGeneratedTemplate = computed(() => {
		if (!ir.template) {
			return;
		}
		const {
			dollarVars,
			blockScopes,
			scopeParts,
			handlerForms,
			vForAliases,
			slotParameters,
			classBindings,
			singleRootNodes,
		} = getTemplateScope();
		return generateTemplate({
			typescript: ts,
			vueCompilerOptions: getResolvedOptions(),
			template: ir.template,
			isVapor: getIsVapor(),
			scriptLang: getScriptLang(ir),
			componentName: getComponentName(),
			fileComponentName: getSelfComponentName(fileName),
			setupRefs: getSetupRefs(),
			setupConsts: getSetupConsts(),
			setupBindings: getSetupBindings(),
			importBindings: analysis.getImportBindings(),
			maybeSelfImports: analysis.getMaybeSelfImports(),
			ownNames: analysis.getOwnNames(),
			selfMark: getMark(),
			importedSelf: getImportedSelf(fileName, slots.exports()),
			localDirectives: getLocalDirectives(),
			optionDirectives: getOptionDirectives().keys,
			unlistedOptionDirectives: getOptionDirectives().unlisted,
			dotValueBindings: getDotValueBindings(),
			emitVariables: getEmitVariables(getScriptSetupRanges()?.defineEmits),
			declaredEventKeys: getDeclaredEventKeys(getScriptSetupRanges()?.defineEmits),
			dollarVars,
			inheritAttrs: getInheritAttrs(),
			isGeneric: getIsGeneric(),
			scope: { blockScopes, scopeParts },
			facts: {
				handlerForms,
				vForAliases,
				slotParameters,
				classBindings,
				singleRootNodes,
				elementEnd: slots.elementEnd(),
				instances: slots.instances(),
			},
			slots: {
				fallthroughAttrs: slots.fallthroughAttrs(),
				declaredSlots: slots.declaredSlots(),
				slotOutlets: slots.slotOutlets(),
			},
		}, rendering);
	});

	// those of the `generic` attribute, then those of the codegen plugins
	const getTypeParameters = computed(() => {
		const generic = ir.scriptSetup?.generic;
		return [...typeof generic === 'object' ? [generic.text] : [], ...slots.generic()]
			.flatMap(list => parseTypeParameters(ts, list));
	});

	const getGenericEndsWithComma = computed(() => {
		const generic = ir.scriptSetup?.generic;
		return typeof generic === 'object' && endsWithComma(ts, generic.text);
	});

	const getGeneratedScript = computed(() => {
		return generateScript({
			typescript: ts,
			vueCompilerOptions: getResolvedOptions(),
			ir,
			fileName,
			script: ir.script,
			scriptSetup: ir.scriptSetup,
			isVapor: getIsVapor(),
			scriptLang: getScriptLang(ir),
			setupBindings: getSetupBindings(),
			localComponents: getLocalComponents(),
			localDirectives: getLocalDirectives(),
			unlistedOptionDirectives: getOptionDirectives().unlisted,
			unlistedOptions: getUnlistedOptions(),
			dotValueBindings: getDotValueBindings(),
			scopeBindings: getScopeBindings(),
			templateBindings: getSetupBindings(),
			scriptRanges: getScriptRanges(),
			scriptSetupRanges: getScriptSetupRanges(),
			typeParameters: getTypeParameters(),
			genericEndsWithComma: getGenericEndsWithComma(),
			selfMark: getMark(),
			// a component among what the attributes fall through to may lead back to this one
			markLink: [...getTemplateVars()?.fallthroughTargets.values() ?? []].some(({ component }) => component),
			// the template may render the component itself, and tells it by the mark
			hasSelfMark: getGeneratedTemplate()?.readsSelfMark ?? false,
			templateCodes: getGeneratedTemplate()?.codes ?? [],
			templateBindingReferences: getGeneratedTemplate()?.bindingReferences ?? [],
			dollarVars: getGeneratedTemplate() ? getTemplateScope().dollarVars : new Set(),
			slots: {
				declarations: slots.declarations(),
				elements: slots.elements(),
				exports: slots.exports(),
				templateContext: slots.templateContext(),
				templateBody: slots.templateBody(),
				scopeTypes: slots.scopeTypes(),
				templateTypes: slots.templateTypes(),
				templateDollars: slots.templateDollars(),
				componentOptions: slots.componentOptions(),
				fallthroughLink: slots.fallthroughLink(),
				setupBody: slots.setupBody(),
				props: slots.props(),
				emits: slots.emits(),
				expose: slots.expose(),
				generic: slots.generic(),
				componentSlots: slots.componentSlots(),
				declaredSlots: slots.declaredSlots(),
				exposedInstanceTypes: slots.exposedInstanceTypes(),
			},
			rewriteScripts: rewrites => rewriteScripts(getFilePlugins(), rewrites),
		});
	});

	return computed(() => ({
		lang: getScriptLang(ir),
		codes: getGeneratedScript().codes,
	}));
}
