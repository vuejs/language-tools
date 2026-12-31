import { camelize, capitalize } from '@vue/shared';
import { computed } from 'alien-signals';
import * as path from 'path-browserify';
import { generateScript } from '../codegen/script';
import { generateStyle } from '../codegen/style';
import { generateTemplate } from '../codegen/template';
import { CompilerOptionsResolver } from '../compilerOptions';
import { parseScriptRanges } from '../parsers/scriptRanges';
import { parseScriptSetupRanges } from '../parsers/scriptSetupRanges';
import { BindingFlag } from '../parsers/utils';
import { parseVueCompilerOptions } from '../parsers/vueCompilerOptions';
import type { IR, VueCompilerOptions, VueLanguagePlugin } from '../types';
import { computedSet } from '../utils/signals';

export const serviceScriptRE = /^script_(?:js|jsx|ts|tsx)$/;
/**
 * Of the `ir` of a file (`VueVirtualCode`): what its code was generated from, which stays as it is.
 * Of the `ir` that a plugin gets to generate codes: the same for the text at that time, and later for that after an edit.
 */
export const tsCodegen = new WeakMap<IR, ReturnType<typeof useCodegen>>();

const validLangs = new Set(['js', 'jsx', 'ts', 'tsx']);

const plugin: VueLanguagePlugin = ({
	modules: { typescript: ts },
	vueCompilerOptions,
}) => {
	return {
		version: 2.2,

		getEmbeddedCodes(_fileName, ir) {
			const lang = computeLang(ir);
			return [{ lang, id: 'script_' + lang }];
		},

		resolveEmbeddedCode(fileName, ir, embeddedFile) {
			if (serviceScriptRE.test(embeddedFile.id)) {
				let codegen = tsCodegen.get(ir);
				if (!codegen) {
					tsCodegen.set(ir, codegen = useCodegen(ts, vueCompilerOptions, fileName, ir));
				}
				const generatedScript = codegen.getGeneratedScript();
				embeddedFile.content = [...generatedScript.codes];
			}
		},
	};
};

function computeLang(ir: IR) {
	let lang = ir.scriptSetup?.lang ?? ir.script?.lang;
	if (ir.script && ir.scriptSetup) {
		if (ir.scriptSetup.lang !== 'js') {
			lang = ir.scriptSetup.lang;
		}
		else {
			lang = ir.script.lang;
		}
	}
	if (lang && validLangs.has(lang)) {
		return lang;
	}
	return 'ts';
}

export default plugin;

function useCodegen(
	ts: typeof import('typescript'),
	vueCompilerOptions: VueCompilerOptions,
	fileName: string,
	ir: IR,
) {
	const getResolvedOptions = computed(() => {
		const options = parseVueCompilerOptions(ir.comments);
		if (options) {
			const resolver = new CompilerOptionsResolver(ts, () => undefined /* does not support resolving target="auto" */);
			resolver.addConfig(options, path.dirname(fileName));
			return resolver.build(vueCompilerOptions);
		}
		return vueCompilerOptions;
	});

	const getIsVapor = computed(() => getResolvedOptions().vapor || ir.vapor);

	const getScriptRanges = computed(() =>
		ir.script && validLangs.has(ir.script.lang)
			? parseScriptRanges(ts, ir.script.ast, getResolvedOptions())
			: undefined
	);

	const getScriptSetupRanges = computed(() =>
		ir.scriptSetup && validLangs.has(ir.scriptSetup.lang)
			? parseScriptSetupRanges(ts, ir.scriptSetup.ast, getResolvedOptions())
			: undefined
	);

	const getBindingFlags = computed(() => {
		const flags = new Map<string, BindingFlag>(getScriptSetupRanges()?.bindings);
		const scriptRanges = getScriptRanges();
		if (ir.scriptSetup && scriptRanges) {
			for (const [name, flag] of scriptRanges.bindings) {
				if (!flags.has(name)) {
					flags.set(name, flag);
				}
			}
		}
		return flags;
	});

	const getImportedComponents = computedSet(() => {
		const names = new Set<string>();
		for (const [name, flags] of getBindingFlags()) {
			if (flags & BindingFlag.Component) {
				names.add(name);
			}
		}
		return names;
	});

	const getSelfImports = computedSet(() => {
		const names = new Set<string>();
		for (const block of [ir.script, ir.scriptSetup]) {
			for (const node of block?.ast.statements ?? []) {
				if (
					ts.isImportDeclaration(node)
					&& node.importClause?.name
					&& ts.isStringLiteral(node.moduleSpecifier)
					&& path.resolve(path.dirname(fileName), node.moduleSpecifier.text) === path.resolve(fileName)
				) {
					names.add(ts.idText(node.importClause.name));
				}
			}
		}
		return names;
	});

	const getSetupBindings = computedSet(() => new Set(getBindingFlags().keys()));

	const getSetupConsts = computedSet(() => {
		const names = new Set<string>();
		for (const [name, flags] of getBindingFlags()) {
			if (flags & BindingFlag.Const) {
				names.add(name);
			}
		}
		const { defineProps, defineSlots } = getScriptSetupRanges() ?? {};
		// The objects that `defineProps` and `defineSlots` return are never refs: every
		// block reads them as they are, so none of them narrows them through a `.value` wrapper.
		if (defineProps?.name) {
			names.add(defineProps.name);
		}
		if (defineSlots?.name) {
			names.add(defineSlots.name);
		}
		if (defineProps?.destructured) {
			for (const name of defineProps.destructured.keys()) {
				names.add(name);
			}
			if (defineProps.destructuredRest) {
				names.add(defineProps.destructuredRest);
			}
		}
		return names;
	});

	const getSetupRefs = computedSet(() => {
		return new Set(
			getScriptSetupRanges()?.useTemplateRef
				.map(({ name }) => name)
				.filter(name => name !== undefined),
		);
	});

	const hasDefineSlots = computed(() => !!getScriptSetupRanges()?.defineSlots);
	const getEmitVariables = computedSet(() => {
		const { defineEmits } = getScriptSetupRanges() ?? {};
		return new Set(defineEmits ? ['$emit', ...defineEmits.name ? [defineEmits.name] : []] : []);
	});
	const getDeclaredEvents = computedSet(() =>
		new Set(
			getScriptSetupRanges()?.defineEmits?.declaredNames
				.map(({ start, end }) => ir.scriptSetup!.content.slice(start, end)),
		)
	);

	const getSetupSlotsAssignName = computed(() => getScriptSetupRanges()?.defineSlots?.name);

	const getInheritAttrs = computed(() => {
		const value = getScriptSetupRanges()?.defineOptions?.inheritAttrs
			?? getScriptRanges()?.exportDefault?.options?.inheritAttrs;
		return value !== 'false';
	});

	/** The `name` option of the component. */
	const getComponentName = computed(() => {
		// Vue spreads the options of `defineOptions` after those of `<script>`
		return ir.scriptSetup && getScriptSetupRanges()?.defineOptions?.name
			|| ir.script && getScriptRanges()?.exportDefault?.options?.name?.node.text
			|| undefined;
	});

	/** The name that Vue gives the component by its file. */
	const getFileComponentName = () => {
		const baseName = path.basename(fileName);
		return capitalize(camelize(baseName.slice(0, baseName.lastIndexOf('.'))));
	};

	// Whether the default export may register components and directives that the syntax of `<script>` does not show: the
	// script is external (`<script src>`), its default export is neither an object literal nor a call on one, or that
	// object spreads other options.
	const getHasUnlistedOptions = computed(() => {
		if (typeof ir.script?.src === 'object') {
			return true;
		}
		const exportDefault = getScriptRanges()?.exportDefault;
		return !!exportDefault && (!exportDefault.options || exportDefault.options.spreads.length > 0);
	});

	// The keys that the syntax of the `directives` option lists, and whether they are all of its keys: not when it
	// has a spread or a computed key, or is not an object literal, nor when the syntax does not show the option.
	const getDirectivesOptionKeys = computed(() => {
		const option = getScriptRanges()?.exportDefault?.options?.directives;
		if (!option) {
			return getHasUnlistedOptions() ? { keys: new Set<string>(), complete: false } : undefined;
		}
		const keys = new Set<string>();
		let complete = ts.isObjectLiteralExpression(option.node);
		if (ts.isObjectLiteralExpression(option.node)) {
			for (const property of option.node.properties) {
				const name = ts.isSpreadAssignment(property) ? undefined : property.name;
				if (name && ts.isIdentifier(name)) {
					keys.add(ts.idText(name));
				}
				else if (name && ts.isStringLiteral(name)) {
					keys.add(name.text);
				}
				else {
					complete = false;
				}
			}
		}
		return { keys, complete };
	});

	const generateTemplatePass = (dotValueBindings: Set<string>) => {
		if (getResolvedOptions().skipTemplateCodegen || !ir.template) {
			return;
		}
		return generateTemplate({
			typescript: ts,
			vueCompilerOptions: getResolvedOptions(),
			fileName,
			template: ir.template,
			isVapor: getIsVapor(),
			scriptLang: computeLang(ir),
			componentName: getComponentName(),
			fileComponentName: getFileComponentName(),
			importedComponents: getImportedComponents(),
			selfImports: getSelfImports(),
			setupRefs: getSetupRefs(),
			setupConsts: getSetupConsts(),
			setupBindings: getSetupBindings(),
			localDirectives: getLocalDirectives(),
			directivesOptionKeys: getDirectivesOptionKeys(),
			dotValueBindings,
			emitVariables: getEmitVariables(),
			declaredEvents: getDeclaredEvents(),
			hasDefineSlots: hasDefineSlots(),
			slotsAssignName: getSetupSlotsAssignName(),
			inheritAttrs: getInheritAttrs(),
		});
	};

	const generateStylePass = (dotValueBindings: Set<string>) => {
		if (!ir.styles.length) {
			return;
		}
		return generateStyle({
			typescript: ts,
			vueCompilerOptions: getResolvedOptions(),
			styles: ir.styles,
			scriptLang: computeLang(ir),
			setupRefs: getSetupRefs(),
			setupConsts: getSetupConsts(),
			setupBindings: getSetupBindings(),
			dotValueBindings,
		});
	};

	const getLocalComponents = computedSet(() => {
		const bindings = getSetupBindings();
		if (!bindings.size) {
			return bindings;
		}
		return new Set(
			ir.template?.ast?.components
				.flatMap(name => [camelize(name), capitalize(camelize(name))])
				.filter(name => bindings.has(name)),
		);
	});

	const getLocalDirectives = computedSet(() => {
		const bindings = getSetupBindings();
		if (!bindings.size) {
			return bindings;
		}
		// `v[A-Z]` is a naming heuristic: without type analysis there is no
		// reliable signal to tell a directive from a same-named value binding.
		// This feeds the local-directive type / completion, where false positives
		// are harmless (they only surface as extra completion candidates), and the
		// template, where `v-foo` refers to `vFoo` like `@vue/compiler-sfc` resolves it.
		return new Set([...bindings].filter(name => /^v[A-Z]/.test(name)));
	});

	// The bindings used in narrowing positions are read by `.value` at every access, and a pass over the template finds them.
	// It is made with those of the last version, which an edit seldom changes: its output is the result if it finds the same.
	const getFirstPass = computed<{
		dotValueBindings: Set<string>;
		result?: { template: ReturnType<typeof generateTemplatePass>; style: ReturnType<typeof generateStylePass> };
	}>(last => {
		const expected = last?.dotValueBindings ?? new Set<string>();
		const template = generateTemplatePass(expected);
		const style = generateStylePass(expected);
		const dotValueBindings = new Set([...template?.dotValueAccesses ?? [], ...style?.dotValueAccesses ?? []]);
		return dotValueBindings.size === expected.size && [...dotValueBindings].every(name => expected.has(name))
			? { dotValueBindings, result: { template, style } }
			: { dotValueBindings };
	});

	const getDotValueBindings = computedSet(() => getFirstPass().dotValueBindings);

	const getGeneratedTemplate = computed(() => {
		const { result } = getFirstPass();
		return result ? result.template : generateTemplatePass(getDotValueBindings());
	});

	const getGeneratedStyle = computed(() => {
		const { result } = getFirstPass();
		return result ? result.style : generateStylePass(getDotValueBindings());
	});

	const getReferencedBindings = computedSet(() => {
		const bindings = getSetupBindings();
		if (!bindings.size) {
			return bindings;
		}
		return new Set([
			...getGeneratedTemplate()?.contextAccesses.keys() ?? [],
			...getGeneratedStyle()?.contextAccesses.keys() ?? [],
		].filter(name => bindings.has(name)));
	});

	const getUsedSetupBindings = computedSet(() => {
		return new Set([
			...getReferencedBindings(),
			...getLocalComponents(),
		]);
	});

	const getGeneratedScript = computed(() => {
		return generateScript({
			typescript: ts,
			vueCompilerOptions: getResolvedOptions(),
			fileName,
			script: ir.script,
			scriptSetup: ir.scriptSetup,
			isVapor: getIsVapor(),
			scriptLang: computeLang(ir),
			setupBindings: getSetupBindings(),
			localComponents: getLocalComponents(),
			localDirectives: getLocalDirectives(),
			dotValueBindings: getDotValueBindings(),
			scriptRanges: getScriptRanges(),
			scriptSetupRanges: getScriptSetupRanges(),
			templateAndStyleTypes: new Set([
				...getGeneratedTemplate()?.generatedTypes ?? [],
				...getGeneratedStyle()?.generatedTypes ?? [],
			]),
			styleModulesCodes: getGeneratedStyle()?.styleModulesCodes ?? [],
			templateAndStyleCodes: [
				...getGeneratedStyle()?.codes ?? [],
				...getGeneratedTemplate()?.codes ?? [],
			],
			templateUnlistedDirectives: getGeneratedTemplate()?.unlistedDirectives ?? new Map(),
			hasUnlistedOptions: getHasUnlistedOptions(),
			templateAndStyleBindingReferences: [
				...getGeneratedStyle()?.bindingReferences ?? [],
				...getGeneratedTemplate()?.bindingReferences ?? [],
			],
		});
	});

	return {
		getResolvedOptions,
		getScriptRanges,
		getScriptSetupRanges,
		getGeneratedScript,
		getGeneratedTemplate,
		getImportedComponents,
		getSetupBindings,
		getLocalComponents,
		getUsedSetupBindings,
	};
}
