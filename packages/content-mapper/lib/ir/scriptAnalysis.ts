import * as CompilerDOM from '@vue/compiler-dom';
import { camelize, capitalize, isBuiltInDirective } from '@vue/shared';
import { computed } from 'alien-signals';
import path from 'path-browserify';
import { getAssetKeys, getBaseNameWithoutExtension, getFileComponentName, normalizeComponentName } from '../names.js';
import { parseVueCompilerOptions } from '../options/commentOptions.js';
import { CompilerOptionsResolver } from '../options/compilerOptions.js';
import { isScriptLang, type ScriptLang } from '../script/compileScript.js';
import { collectPropNames } from '../script/propNames.js';
import { BindingFlag } from '../script/scriptBindings.js';
import { parseScriptRanges } from '../script/scriptRanges.js';
import { parseScriptSetupRanges } from '../script/scriptSetupRanges.js';
import { forEachElementNode } from '../template/forEachTemplateNode.js';
import { collectTemplateScope, type InlayHintInfo } from '../template/templateScope.js';
import type { IR, TypeScript, VueCompilerOptions } from '../types.js';
import { computedArray, computedSet } from './signals.js';

export type ScriptAnalysis = ReturnType<typeof createScriptAnalysis>;

/** The language of a Vue file's script blocks together. */
export function getScriptLang(ir: IR): ScriptLang {
	let lang = ir.scriptSetup?.lang ?? ir.script?.lang;
	if (ir.script && ir.scriptSetup) {
		if (ir.scriptSetup.lang !== 'js') {
			lang = ir.scriptSetup.lang;
		}
		else {
			lang = ir.script.lang;
		}
	}
	if (isScriptLang(lang)) {
		return lang;
	}
	return 'ts';
}

/**
 * What the script blocks of a Vue file declare, read from their syntax trees at the offsets of the blocks, without
 * generating code. Owned by the `VueSource` of the IR, and shared by the code generation and the language service.
 */
export function createScriptAnalysis(
	ts: TypeScript,
	vueCompilerOptions: VueCompilerOptions,
	fileName: string,
	ir: IR,
) {
	// not their offsets, which an edit before a comment moves: the options stay the same object
	const getCommentContents = computedArray(() => ir.comments.map(({ content }) => content));
	const getResolvedOptions = computed(() => {
		const options = parseVueCompilerOptions(getCommentContents());
		if (options) {
			const resolver = new CompilerOptionsResolver(() => undefined /* does not support resolving target="auto" */);
			resolver.addConfig(options, path.dirname(fileName));
			// No plugins, by intent: a file comment must not load or enable plugins. It keeps the macros that the
			// project's plugins added, as `vueCompilerOptions` gives them, unless it sets their lists.
			return resolver.build(vueCompilerOptions);
		}
		return vueCompilerOptions;
	});

	const getScriptRanges = computed(() =>
		ir.script && isScriptLang(ir.script.lang)
			? parseScriptRanges(ts, ir.script.ast, getResolvedOptions())
			: undefined
	);

	const getScriptSetupRanges = computed(() =>
		ir.scriptSetup && isScriptLang(ir.scriptSetup.lang)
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

	const getSetupBindings = computedSet(() => new Set(getBindingFlags().keys()));

	/** The names of the props that the syntax shows (`collectPropNames`). */
	const getPropNames = computedSet(() => {
		const ranges = getScriptSetupRanges();
		if (!ranges) {
			return new Set<string>();
		}
		const asts = [ir.scriptSetup, ir.script].filter(block => !!block && isScriptLang(block.lang));
		return collectPropNames(ts, ranges, asts.map(block => block!.ast));
	});

	const getImportBindings = computedSet(() => {
		const names = new Set<string>();
		for (const [name, flags] of getBindingFlags()) {
			if (flags & BindingFlag.Import) {
				names.add(name);
			}
		}
		return names;
	});

	const getOwnNames = computedSet(() =>
		new Set([getFileComponentName(fileName), getComponentName()].map(normalizeComponentName))
	);

	/** Whether what is called `name` may be the component of this file, as far as the name tells. */
	const isOwnName = (name: string) => getOwnNames().has(normalizeComponentName(name));

	// The imports that may be the component of this file, by the binding, with the module they name: the binding, the
	// imported name or the last part of the path is the name of the component. Not the relative path of another file
	// with the extension of this one. Any other may lead back here: an alias, a package, a module that exports the
	// component again. An import that has the name nowhere is not seen here, as asking the type of every import would
	// cost every component of a library.
	const getMaybeSelfImports = computed(() => {
		const imports = new Map<string, string>();
		for (const block of [ir.script, ir.scriptSetup]) {
			if (!block || !isScriptLang(block.lang)) {
				continue;
			}
			block.ast.forEachChild(node => {
				if (
					!ts.isImportDeclaration(node) || !node.importClause || !ts.isStringLiteral(node.moduleSpecifier)
					|| node.importClause.phaseModifier === ts.SyntaxKind.TypeKeyword
				) {
					return;
				}
				const specifier = node.moduleSpecifier.text;
				const isRelative = /^\.\.?(\/|$)/.test(specifier);
				const target = isRelative ? path.resolve(path.dirname(fileName), specifier) : specifier;
				if (
					isRelative
					&& path.extname(target).toLowerCase() === path.extname(fileName).toLowerCase()
					// a file system may ignore the case of a name
					&& target.toLowerCase() !== path.resolve(fileName).toLowerCase()
				) {
					return;
				}
				const isOwnPath = isOwnName(getFileComponentName(target)) || isOwnName(path.basename(target));
				const add = (binding: string, importedName = binding) => {
					if (isOwnPath || isOwnName(binding) || isOwnName(importedName)) {
						imports.set(binding, specifier);
					}
				};
				const { name, namedBindings } = node.importClause;
				if (name) {
					add(name.text);
				}
				if (namedBindings && ts.isNamespaceImport(namedBindings)) {
					add(namedBindings.name.text);
				}
				else if (namedBindings) {
					for (const element of namedBindings.elements) {
						if (!element.isTypeOnly) {
							add(element.name.text, element.propertyName?.text);
						}
					}
				}
			});
		}
		return imports;
	});

	const getSetupConsts = computedSet(() => {
		const names = new Set<string>();
		for (const [name, flags] of getBindingFlags()) {
			if (flags & BindingFlag.Const) {
				names.add(name);
			}
		}
		// The objects of `defineProps` and `defineSlots` are no refs: the template and the styles read them as they are.
		const { defineProps, defineSlots } = getScriptSetupRanges() ?? {};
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

	const getIsVapor = computed(() => getResolvedOptions().vapor || ir.vapor);

	/** The names that `<script setup>` alone declares, without the ones of `<script>`. */
	const getScriptSetupBindingNames = computedSet(() => new Set(getScriptSetupRanges()?.bindings.keys()));

	const getInheritAttrs = computed(() => {
		const value = getScriptSetupRanges()?.defineOptions?.inheritAttrs
			?? getScriptRanges()?.exportDefault?.options?.inheritAttrs;
		return value !== 'false';
	});

	/** The name of the component: its `defineOptions` name, its `name` option, or the name of the file. */
	const getComponentName = computed(() => {
		let name: string;
		const { defineOptions } = getScriptSetupRanges() ?? {};
		const componentOptions = getScriptRanges()?.exportDefault?.options;
		// Vue spreads the options of `defineOptions` after those of `<script>`
		if (ir.scriptSetup && defineOptions?.name) {
			name = defineOptions.name;
		}
		else if (ir.script && componentOptions?.name) {
			name = ir.script.content.slice(
				componentOptions.name.start + 1,
				componentOptions.name.end - 1,
			);
		}
		else {
			name = getBaseNameWithoutExtension(fileName);
		}
		return capitalize(camelize(name));
	});

	const getTemplateScope = computed(() => {
		const scriptSetupRanges = getScriptSetupRanges();
		return collectTemplateScope(ts, ir, {
			vueCompilerOptions: getResolvedOptions(),
			isVapor: getIsVapor(),
			setupBindings: getSetupBindings(),
			setupConsts: getSetupConsts(),
			setupRefs: getSetupRefs(),
			localDirectives: getLocalDirectives(),
			hasDefineSlots: !!scriptSetupRanges?.defineSlots,
		});
	});

	/** The setup bindings and consts that the template scope lists, as the template and the styles reference them. */
	const getScopeBindings = computedSet(() => {
		const bindings = getSetupBindings();
		const consts = getSetupConsts();
		const { templateNames, styleNames } = getTemplateScope();
		return new Set([...templateNames, ...styleNames].filter(name => bindings.has(name) || consts.has(name)));
	});

	/** The props that a setup binding hides, as far as the syntax shows them: Vue reads the binding. */
	const getHiddenPropNames = computedSet(() => {
		const bindings = getSetupBindings();
		return new Set([...getPropNames()].filter(name => bindings.has(name)));
	});

	/**
	 * The names that the scope around the block scopes lists, as far as the syntax shows them, which a local may hide. A
	 * setup binding is among them once the template or the styles reference it.
	 */
	const getScopeNames = computedSet(() => {
		const hidden = getHiddenPropNames();
		return new Set([...getScopeBindings(), ...[...getPropNames()].filter(name => !hidden.has(name))]);
	});

	/**
	 * The setup bindings that the template or the styles narrow or query the type of at least once: the code
	 * generation reads their `.value` at every reference, so that the narrowing applies to the same reference chain.
	 */
	const getDotValueBindings = computedSet(() => getTemplateScope().dotValueBindings);

	const getInlayHints = computed(() => {
		const hints: InlayHintInfo[] = [...getTemplateScope().inlayHints];
		const { script } = ir;
		const exportDefault = getScriptRanges()?.exportDefault;
		const { optionsWrapper } = getResolvedOptions();
		if (script && typeof script.src !== 'object' && exportDefault) {
			const { expression, isObjectLiteral } = exportDefault.options ?? exportDefault;
			if (isObjectLiteral && optionsWrapper.length) {
				const [wrapLeft, wrapRight] = optionsWrapper;
				hints.push({
					blockName: script.name,
					offset: expression.start,
					setting: 'vue.inlayHints.optionsWrapper',
					label: wrapLeft || '[Missing optionsWrapper[0]]',
					tooltip: [
						'This is virtual code that is automatically wrapped for type support, it does not affect your runtime behavior, you can customize it via `vueCompilerOptions.optionsWrapper` option in tsconfig / jsconfig.',
						'To hide it, you can set `"vue.inlayHints.optionsWrapper": false` in IDE settings.',
					].join('\n\n'),
				}, {
					blockName: script.name,
					offset: expression.end,
					setting: 'vue.inlayHints.optionsWrapper',
					label: wrapRight || '[Missing optionsWrapper[1]]',
				});
			}
		}
		return hints;
	});

	/**
	 * Whether the default export of `<script>` may register components and directives that its syntax tree does not
	 * show: the script is external (`<script src>`), its default export is not an object literal or a call on one, or
	 * that object spreads other options. The template reads the options that the syntax tree does not show from the
	 * type of the component.
	 */
	const getUnlistedOptions = computed(() => {
		if (typeof ir.script?.src === 'object') {
			return true;
		}
		const exportDefault = getScriptRanges()?.exportDefault;
		return !!exportDefault && (!exportDefault.options || exportDefault.options.hasSpread);
	});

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

	/**
	 * How the template directives that are not setup bindings resolve in the `directives` option, by the name that the
	 * template refers to them by (`vMyDir` for `v-my-dir`). `keys` holds the directives that resolve to a key the option
	 * lists, like `myDir` or `MyDir` for `v-my-dir`. When the option has entries whose keys its syntax does not show (a
	 * spread, a computed key, or an initializer that is not an object literal), or when the syntax tree does not show
	 * the option at all although the default export may set it (`getUnlistedOptions`), `unlisted` holds the keys
	 * searched for each other directive, for the type of the option to resolve.
	 */
	const getOptionDirectives = computed(() => {
		const keys = new Map<string, string>();
		const unlisted = new Map<string, string[]>();
		const option = getScriptRanges()?.exportDefault?.options?.directives;
		if (!option && !getUnlistedOptions()) {
			return { keys, unlisted };
		}
		const listed = new Set<string>();
		let listsAll = !!option && ts.isObjectLiteralExpression(option.node);
		if (option && ts.isObjectLiteralExpression(option.node)) {
			for (const property of option.node.properties) {
				const name = ts.isSpreadAssignment(property) ? undefined : property.name;
				if (name && (ts.isIdentifier(name) || ts.isStringLiteral(name))) {
					listed.add(name.text);
				}
				else {
					listsAll = false;
				}
			}
		}
		const localDirectives = getLocalDirectives();
		const names = new Set<string>();
		if (ir.template?.ast) {
			for (const node of forEachElementNode(ir.template.ast)) {
				for (const prop of node.props) {
					if (prop.type === CompilerDOM.NodeTypes.DIRECTIVE && !isBuiltInDirective(prop.name)) {
						names.add(prop.name);
					}
				}
			}
		}
		for (const name of names) {
			const directiveName = camelize('v-' + name);
			if (localDirectives.has(directiveName)) {
				continue;
			}
			const searched = getAssetKeys(name);
			for (const key of searched) {
				if (listed.has(key)) {
					keys.set(directiveName, key);
					break;
				}
				if (!listsAll) {
					unlisted.set(directiveName, searched);
					break;
				}
			}
		}
		return { keys, unlisted };
	});

	return {
		getResolvedOptions,
		getScriptRanges,
		getScriptSetupRanges,
		getBindingFlags,
		getImportBindings,
		isOwnName,
		getMaybeSelfImports,
		getSetupBindings,
		getPropNames,
		getSetupConsts,
		getSetupRefs,
		getIsVapor,
		getScriptSetupBindingNames,
		getInheritAttrs,
		getComponentName,
		getUnlistedOptions,
		getLocalComponents,
		getLocalDirectives,
		getOptionDirectives,
		getTemplateScope,
		getScopeBindings,
		getHiddenPropNames,
		getScopeNames,
		getDotValueBindings,
		getInlayHints,
	};
}
