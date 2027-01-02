import type * as ts from 'typescript';
import type { Code, IRTemplate, VueCompilerOptions } from '../../types';
import { codeFeatures } from '../codeFeatures';
import { names } from '../names';
import { endOfLine, generateTypeAlias, generateTypedVar, newLine, typeAliasRef } from '../utils';
import { Boundary } from '../utils/boundary';
import { createTemplateCodegenContext, type TemplateCodegenContext } from './context';
import { generateObjectProperty } from './objectProperty';
import { generateTemplateChild } from './templateChild';

export interface TemplateCodegenOptions {
	typescript: typeof ts;
	vueCompilerOptions: VueCompilerOptions;
	fileName: string;
	template: IRTemplate;
	isVapor: boolean;
	scriptLang: string;
	importedComponents: Set<string>;
	/** The imports of the file itself. */
	selfImports: Set<string>;
	setupRefs: Set<string>;
	setupConsts: Set<string>;
	setupBindings: Set<string>;
	// The setup bindings that a template directive refers to by its name, like `vFoo` for `v-foo`.
	localDirectives: Set<string>;
	// The keys that the syntax of the `directives` option lists, and whether they are all of its keys.
	directivesOptionKeys: { keys: Set<string>; complete: boolean } | undefined;
	// Bindings narrowed at least once anywhere in the template/styles; every
	// access of these is emitted with `.value`. Collected by a first codegen pass.
	dotValueBindings: Set<string>;
	hasDefineSlots?: boolean;
	slotsAssignName?: string;
	inheritAttrs: boolean;
	/** The `name` option of the component. */
	componentName: string | undefined;
	/** The name that Vue gives the component by its file, in PascalCase. */
	fileComponentName: string;
}

export { generate as generateTemplate };

function generate(options: TemplateCodegenOptions) {
	const ctx = createTemplateCodegenContext();
	const codeGenerator = generateWorker(options, ctx);
	const codes: Code[] = [];
	for (const code of codeGenerator) {
		if (typeof code === 'object') {
			code[3] = ctx.resolveCodeFeatures(code[3]);
		}
		codes.push(code);
	}
	// Its elements are those of the tree, which the next edit can change.
	const { singleRootNodes: _, ...result } = ctx;
	return { ...result, codes };
}

function* generateWorker(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
): Generator<Code> {
	const scope = ctx.scope();
	const {
		vueCompilerOptions,
		template,
	} = options;

	if (vueCompilerOptions.inferTemplateDollarSlots) {
		ctx.dollarVars.add('$slots');
	}
	if (vueCompilerOptions.inferTemplateDollarAttrs) {
		ctx.dollarVars.add('$attrs');
	}
	if (vueCompilerOptions.inferTemplateDollarRefs) {
		ctx.dollarVars.add('$refs');
	}
	if (vueCompilerOptions.inferTemplateDollarEl) {
		ctx.dollarVars.add('$el');
	}
	if (template.ast) {
		yield* generateTemplateChild(options, ctx, template.ast);
	}
	yield* ctx.generateHoistVariables(options.scriptLang);
	yield* generateSlotsType(options, ctx);
	yield* generateInheritedAttrsType(options, ctx);
	yield* generateTemplateRefsType(options, ctx);
	yield* generateRootElType(options, ctx);
	yield* generateElementsType(options, ctx);

	if (ctx.dollarVars.size) {
		ctx.generatedTypes.add(names.dollars);
		yield* generateTypedVar('var', names.dollars, options.scriptLang, function*() {
			yield `{${newLine}`;
			if (ctx.dollarVars.has('$slots')) {
				const type = ctx.generatedTypes.has(names.Slots) ? typeAliasRef(names.Slots, options.scriptLang) : `{}`;
				yield `$slots: ${type}${endOfLine}`;
			}
			if (ctx.dollarVars.has('$attrs')) {
				yield `$attrs: import('${vueCompilerOptions.lib}').ComponentPublicInstance['$attrs']`;
				if (ctx.generatedTypes.has(names.InheritedAttrs)) {
					yield ` & ${typeAliasRef(names.InheritedAttrs, options.scriptLang)}`;
				}
				yield endOfLine;
			}
			if (ctx.dollarVars.has('$refs')) {
				const type = ctx.generatedTypes.has(names.TemplateRefs)
					? typeAliasRef(names.TemplateRefs, options.scriptLang)
					: `{}`;
				yield `$refs: ${type}${endOfLine}`;
			}
			if (ctx.dollarVars.has('$el')) {
				const type = ctx.generatedTypes.has(names.RootEl) ? typeAliasRef(names.RootEl, options.scriptLang) : `any`;
				yield `$el: ${type}${endOfLine}`;
			}
			yield `} & { [K in keyof import('${vueCompilerOptions.lib}').ComponentPublicInstance]: unknown }`;
		});
	}

	yield* scope.end();
}

function* generateSlotsType(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
): Generator<Code> {
	if (options.hasDefineSlots) {
		ctx.generatedTypes.add(names.Slots);
		return;
	}
	if (!ctx.slots.length && !ctx.dynamicSlots.length) {
		return;
	}
	ctx.generatedTypes.add(names.Slots);

	const passedOnTypes = yield* generatePassedOnTypes(options, ctx);
	const getSlotType = (slot: { propsVar: string }) =>
		passedOnTypes.get(slot.propsVar)?.type ?? `(props: typeof ${slot.propsVar}) => any`;
	// of the outlets of one slot, its content has the props of the last
	const outlets = [...ctx.dynamicSlots, ...ctx.slots]
		.map(slot => ({ slot, isLast: !!passedOnTypes.get(slot.propsVar)?.givesMore }))
		.sort((a, b) => Number(a.isLast) - Number(b.isLast));

	yield* generateTypeAlias(names.Slots, options.scriptLang, function*() {
		yield `{}`;
		for (const { slot } of outlets) {
			if ('expVar' in slot) {
				yield `${newLine}& { [K in NonNullable<typeof ${slot.expVar}>]?: ${getSlotType(slot)} }`;
				continue;
			}
			yield `${newLine}& { `;
			if (slot.name && slot.offset !== undefined) {
				yield* generateObjectProperty(
					slot.name,
					slot.offset,
					codeFeatures.navigation,
				);
			}
			else {
				const boundary = yield* Boundary.start('template', ...slot.tagRange, codeFeatures.navigation);
				yield `default`;
				yield boundary.end();
			}
			yield `?: ${getSlotType(slot)} }`;
		}
	});
}

/**
 * The types that the slots of the component have from the outlets that pass on what these slots are given, to the
 * component itself, by the variable of the props of each outlet:
 *
 *     <slot :item="item" />
 *     <Tree v-for="child in item.children" :item="child" v-slot="props"><slot v-bind="props" /></Tree>
 *
 * The slot is given `item` by the first outlet, and by the second what it is given: a type that leads back to itself,
 * which TypeScript does not infer (TS7022). The other outlets say what the slot is given. Where there is no other, or
 * where an outlet gives something of its own besides, as `<slot v-bind="props" :parent="item" />`, the props are `any`.
 * Where another component is registered by the name of the file, the tags of that name are that component,
 * and the outlet is one like any other.
 */
function* generatePassedOnTypes(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
): Generator<Code, Map<string, { type: string; givesMore: boolean }>> {
	type Outlet = Omit<typeof ctx.dynamicSlots[number], 'expVar'> & { name?: string };
	const outlets: Outlet[] = [...ctx.dynamicSlots, ...ctx.slots];
	const isSame = (a: string | undefined, b: string | undefined) => a === undefined || b === undefined || a === b;
	/** Whether what the outlet is given is among what the slot `name` is given. */
	const leadsTo = (outlet: Outlet, name: string | undefined, seen: Set<Outlet>): boolean =>
		!seen.has(outlet) && !!seen.add(outlet) && outlet.selfSlots.some(slot =>
			isSame(slot.name, name)
			|| outlets.some(outlet => isSame(outlet.name, slot.name) && leadsTo(outlet, name, seen))
		);
	/** Whether the outlet gives more than what the slot `name` is given, also by the slots that lead to it. */
	const hasMore = (outlet: Outlet, name: string | undefined, seen: Set<Outlet>): boolean =>
		!seen.has(outlet) && !!seen.add(outlet) && (
			!outlet.isPassedOn
			|| outlet.selfSlots.some(slot =>
				slot.name !== name
				&& outlets.some(outlet => isSame(outlet.name, slot.name) && hasMore(outlet, name, seen))
			)
		);
	const passedOn = new Set(outlets.filter(outlet => leadsTo(outlet, outlet.name, new Set())));
	const types = new Map<string, { type: string; givesMore: boolean }>();

	for (const outlet of passedOn) {
		const { name, propsVar, selfSlots } = outlet;
		const givesMore = hasMore(outlet, name, new Set());
		const isGiven = !givesMore
			&& name !== undefined
			&& outlets.some(outlet => outlet.name === name && !passedOn.has(outlet));
		const registeredNames = [...new Set(selfSlots.map(slot => slot.registeredNames))].join(` | `);
		// a variable has the type: a declaration file prints the condition where the slots have it
		const typeVar = ctx.getInternalVariable();
		yield* generateTypedVar('let', typeVar, options.scriptLang, function*() {
			yield `[${registeredNames}] extends [never] ? ${isGiven ? `unknown` : `(props: any) => any`}`;
			yield ` : (props: typeof ${propsVar}) => any`;
		});
		types.set(propsVar, { type: `typeof ${typeVar}`, givesMore });
	}
	return types;
}

function* generateInheritedAttrsType(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
): Generator<Code> {
	if (!ctx.inheritedAttrVars.size) {
		return;
	}
	ctx.generatedTypes.add(names.InheritedAttrs);

	const type = [...ctx.inheritedAttrVars].map(name => `typeof ${name}`).join(` & `);

	yield* generateTypeAlias(names.InheritedAttrs, options.scriptLang, function*() {
		yield options.vueCompilerOptions.checkRequiredFallthroughAttributes
			? type
			: `Partial<${type}>`;
	});
}

function* generateTemplateRefsType(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
): Generator<Code> {
	if (
		!ctx.templateRefs.size
		|| !(
			options.vueCompilerOptions.inferTemplateDollarRefs
			|| options.vueCompilerOptions.inferComponentDollarRefs
			|| options.setupRefs.size
		)
	) {
		return;
	}
	ctx.generatedTypes.add(names.TemplateRefs);

	yield* generateTypeAlias(names.TemplateRefs, options.scriptLang, function*() {
		yield `{}`;
		for (const [name, refs] of ctx.templateRefs) {
			yield `${newLine}& `;
			if (refs.length >= 2) {
				yield `(`;
			}
			for (let i = 0; i < refs.length; i++) {
				const { typeExp, offset } = refs[i]!;
				if (i) {
					yield ` | `;
				}
				yield `{ `;
				yield* generateObjectProperty(
					name,
					offset,
					codeFeatures.navigation,
				);
				yield `: ${typeExp} }`;
			}
			if (refs.length >= 2) {
				yield `)`;
			}
		}
	});
}

function* generateRootElType(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
): Generator<Code> {
	if (!ctx.singleRootElTypes.size || ctx.singleRootNodes.has(null)) {
		return;
	}
	ctx.generatedTypes.add(names.RootEl);

	yield* generateTypeAlias(names.RootEl, options.scriptLang, function*() {
		for (const type of ctx.singleRootElTypes) {
			yield `${newLine}| ${type}`;
		}
	});
}

function* generateElementsType(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
): Generator<Code> {
	const types: string[] = [];
	if (ctx.generatedTypes.has(names.TemplateRefs)) {
		types.push(...[...ctx.templateRefs.values()].flat().map(ref => ref.typeExp));
	}
	if (ctx.generatedTypes.has(names.RootEl)) {
		types.push(...ctx.singleRootElTypes);
	}
	if (!types.some(type => type.startsWith(typeAliasRef(names.Elements, options.scriptLang)))) {
		return;
	}

	// Declared in the template function so the emitted d.ts inlines the element types.
	yield* generateTypeAlias(names.Elements, options.scriptLang, function*() {
		yield `${names.SpreadMerge}<SVGElementTagNameMap, HTMLElementTagNameMap>`;
	});
}
