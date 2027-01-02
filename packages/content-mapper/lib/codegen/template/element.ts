import * as CompilerDOM from '@vue/compiler-dom';
import { camelize, capitalize } from '@vue/shared';
import { completionFeatures, navigationFeatures, scriptFeatures, semanticFeatures } from '../../mappings/features.js';
import { getAssetKeys, hyphenateTag, normalizeComponentName } from '../../names.js';
import { SpanMapFeature, SpanMapKind } from '../../protocol.js';
import {
	getComponentIsAttribute,
	getComponentIsBinding,
	getModelPropName,
	isNativeTag,
	normalizeAttributeValue,
} from '../../template/elements.js';
import { getElementTagOffsets, getWrittenTagOffsets } from '../../template/elementTag.js';
import { codeToString } from '../../types.js';
import { names } from '../names.js';
import { generateExportDeclareEqual } from '../script/index.js';
import { Boundary, mapped, synthesizedIgnore, type TsCode, type TsPiece } from '../tsCode.js';
import { generateCamelized } from '../writers/camelized.js';
import { asType, asTypeCode, endOfLine, generateTypedVar, identifierRE, newLine } from '../writers/index.js';
import { generateStringLiteralKey, toStringLiteral } from '../writers/stringLiteral.js';
import type { TemplateCode, TemplateCodegenContext } from './context.js';
import { generateElementDirectives } from './elementDirectives.js';
import { generateElementEvents, generateModelEventExpression } from './elementEvents.js';
import {
	type FailedPropExpressions,
	generateElementProps,
	generateHyphenatedPropReferences,
	generateOtherForms,
	getWrittenNameForms,
} from './elementProps.js';
import type { TemplateCodegenOptions } from './index.js';
import { generateIdentifier, generateInterpolation } from './interpolation.js';
import { generatePropertyAccess } from './propertyAccess.js';
import { generateTemplateChild } from './templateChild.js';
import { generateVSlot } from './vSlot.js';

// Vue 3.6 moved the `Namespaces` enum to `@vue/shared`, so `@vue/compiler-dom` no longer exports it.
// Compare against the values that the parser writes to `ns`, which Vue 3.5 and 3.6 share.
const SVG_NAMESPACE = 1;
const MATH_ML_NAMESPACE = 2;

/** The slots of the code of the elements of the template, by the node. */
export interface ElementNodeSlots {
	/** Code after the props of a component or a native element, before its children. */
	elementEnd: Map<CompilerDOM.ElementNode, TsCode[]>;
	/** The components whose instance a plugin reads, which the template declares, hoisted for a read out of its scope. */
	instances: ReadonlyMap<CompilerDOM.ElementNode, { hoisted: boolean }>;
}

/** Those that are one for all elements. */
export interface ElementSlots {
	/** Whether a plugin reads the type of the attributes that fall through to the root, which the template declares. */
	fallthroughAttrs: boolean;
}

/**
 * Whether `tag`, or the value of the expression `tag`, may be the component of the file itself, as far as names tell:
 * one of them is the name of the component, or an import that may be it. A value that the script computes may be any
 * import of the file.
 */
function mayBeSelf(options: TemplateCodegenOptions, tag: string, isExpression: boolean) {
	const isImport = (name: string) => options.importBindings.has(name);
	const isOwnName = (name: string) => options.ownNames.has(normalizeComponentName(name));
	if (!isExpression) {
		const binding = getAssetKeys(tag).find(name => options.setupBindings.has(name));
		return binding === undefined
			? isOwnName(tag)
			: options.maybeSelfImports.has(binding)
				|| !isImport(binding) && (isOwnName(binding) || options.maybeSelfImports.size > 0);
	}
	// the words of the expression: identifiers, names of members, names in strings
	const names = tag.match(/[\p{ID_Continue}$-]+/gu) ?? [];
	return names.some(name => options.maybeSelfImports.has(name) || !isImport(name) && isOwnName(name))
		|| options.maybeSelfImports.size > 0 && !names.every(isImport);
}

export function* generateComponent(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.ElementNode,
): Generator<TemplateCode> {
	let { tag, props } = node;
	let [startTagOffset, endTagOffset] = getWrittenTagOffsets(node, ctx.text);
	let isExpression = false;
	let isIsShorthand = false;
	let isDynamicComponent = false;
	let staticIs: string | undefined;

	if (tag.includes('.')) {
		isExpression = true;
	}
	else {
		const isBinding = getComponentIsBinding(node);
		if (isBinding) {
			const { prop, arg, exp } = isBinding;
			isIsShorthand = arg.loc.end.offset === exp.loc.end.offset;
			isExpression = true;
			isDynamicComponent = true;
			tag = exp.content;
			startTagOffset = exp.loc.start.offset;
			endTagOffset = undefined;
			props = props.filter(p => p !== prop);
		}
		else {
			// a static `is` names what renders the same way, and is not passed to it
			const isAttr = getComponentIsAttribute(node);
			if (isAttr) {
				staticIs = normalizeAttributeValue(isAttr.value)[0];
				props = props.filter(p => p !== isAttr);
			}
		}
	}

	const componentVar = ctx.getInternalVariable();
	// of a tag that names the component of the file: the type of the names by which it is another one, `never` if it is none
	let registeredNames: string | undefined;
	// the import the tag resolved to: the name by which the declaration of this component can refer to its root
	let importName: string | undefined;
	const shouldInheritAttrs = hasVBindAttrs(options, node);
	const receivesAttrs = shouldInheritAttrs && !!options.slots.fallthroughAttrs;
	const passesThrough = receivesAttrs
		&& isFallthroughRoot(options, node)
		&& options.vueCompilerOptions.fallthroughComponentNames.includes(hyphenateTag(node.tag));
	// Whether what receives the attributes may be the component itself: what falls through to it arrives at the other
	// roots of the component, so it is no target of its own. The names say who may be (`mayBeSelf`), and of those the
	// type says who is, by the mark of the component (`getSelfMark`).
	const maybeSelf = receivesAttrs && !passesThrough && mayBeSelf(options, staticIs ?? tag, isExpression);
	// The attributes that fall through to a `<component :is>` root are those of what it renders, as Vue's
	// `resolveDynamicComponent` resolves its value. Elsewhere the value is taken as it is: checking the attributes of
	// every such element against what it may render costs every file, for a check nobody asked for.
	const resolvesIs = (isDynamicComponent || staticIs !== undefined) && receivesAttrs;

	if (staticIs !== undefined) {
		yield `const ${componentVar} = `;
		yield resolvesIs
			? `${names.resolveDynamicComponent}(${names.components}, ${names.intrinsics}, ${JSON.stringify(staticIs)})`
			: JSON.stringify(staticIs);
		yield endOfLine;
	}
	else if (isExpression) {
		yield `const ${componentVar} = `;
		if (resolvesIs) {
			yield `${names.resolveDynamicComponent}(${names.components}, ${names.intrinsics}, `;
		}
		yield* generateInterpolation(
			options,
			ctx,
			options.template,
			isIsShorthand
				? { features: semanticFeatures | navigationFeatures, kind: SpanMapKind.Atom }
				: { features: scriptFeatures },
			tag,
			startTagOffset,
			`(`,
			`)`,
		);
		if (resolvesIs) {
			yield `)`;
		}
		if (endTagOffset !== undefined) {
			yield ` || `;
			yield* generateInterpolation(
				options,
				ctx,
				options.template,
				{ features: scriptFeatures & ~completionFeatures },
				tag,
				endTagOffset,
				`(`,
				`)`,
			);
		}
		yield `${endOfLine}`;
	}
	else {
		const originalNames = new Set([
			capitalize(camelize(tag)),
			camelize(tag),
			tag,
		]);
		// Like `@vue/compiler-sfc`, a tag refers to the setup binding of its name, whatever it is imported from;
		// referencing it like a template expression keeps navigation and auto import support.
		const matchedBinding = [...originalNames].find(name => options.setupBindings.has(name));
		if (matchedBinding) {
			// only an import: naming another binding would put its declaration, with its inferred type, into the
			// declaration file
			if (options.importBindings.has(matchedBinding)) {
				importName = matchedBinding;
			}
			const camelizedTag = matchedBinding[0]! + tag.slice(1);
			yield `const ${componentVar} = `;
			yield* generateIdentifier(
				options,
				ctx,
				generateCamelized(camelizedTag, options.template, startTagOffset, {
					features: semanticFeatures | navigationFeatures,
				}),
				ctx.getExpression(options.template, startTagOffset, matchedBinding).references[0]!,
				options.template,
				startTagOffset,
				startTagOffset + tag.length,
			);
			if (endTagOffset !== undefined) {
				yield ` || `;
				yield* generateIdentifier(
					options,
					ctx,
					generateCamelized(camelizedTag, options.template, endTagOffset, {
						features: semanticFeatures | navigationFeatures,
					}),
					ctx.getExpression(options.template, endTagOffset, matchedBinding).references[0]!,
					options.template,
					endTagOffset,
					endTagOffset + tag.length,
				);
			}
			yield endOfLine;
		}
		else {
			// The component as its users see it, with its mark and what its attributes fall through to, for what may
			// receive the attributes; elsewhere the component without them.
			// As Vue resolves it, a tag is this component by its `name`, whatever is registered by that name, and by the name
			// of its file where nothing is.
			const isOwnName = options.componentName !== undefined && originalNames.has(options.componentName);
			const [localComponents, localNames, globalComponents] = isOwnName
				? [`{}`, `never`, `{}`]
				: [
					`typeof ${names.LocalComponents}`,
					`typeof ${names.LocalComponentNames}`,
					`typeof ${names.GlobalComponents}`,
				];
			const isSelfName = isOwnName || originalNames.has(options.fileComponentName);
			const { importedSelf } = options;
			if (isSelfName) {
				registeredNames = isOwnName
					? `never`
					: `(${[...originalNames].map(toStringLiteral).join(` | `)}) & (${localNames} | keyof ${globalComponents})`;
			}
			yield* generateTypedVar('let', componentVar, options.scriptLang, function*() {
				const self = !isSelfName
					? `never`
					: maybeSelf && importedSelf
					? `${importedSelf.file}.${importedSelf.member}`
					: `typeof ${names.export}`;
				yield `${names.WithComponent}<${
					toStringLiteral(tag)
				}, ${localComponents}, ${localNames}, ${globalComponents}, ${self}${
					[...originalNames].map(name => `, ${toStringLiteral(name)}`).join(``)
				}>`;
				yield `[`;
				yield* generateStringLiteralKey(
					tag,
					options.template,
					startTagOffset,
					{ features: semanticFeatures },
				);
				yield `]`;
			});

			if (identifierRE.test(camelize(tag))) {
				// The file of the component where the tag is the component itself: by its export the tag leads to where an import
				// of the component leads, and is found with the imports. A variable, as TypeScript resolves no import in a JSDoc.
				let selfVar: string | undefined;
				if (isSelfName && importedSelf) {
					selfVar = ctx.getInternalVariable();
					yield* generateTypedVar('let', selfVar, options.scriptLang, function*() {
						yield isOwnName
							? importedSelf.file
							: `[${registeredNames}] extends [never] ? ${importedSelf.file} : {}`;
					});
				}

				// navigation support; TypeScript does not check the type of a JSDoc on an expression statement
				yield `/** @type {`;
				for (const offset of [startTagOffset, endTagOffset]) {
					if (offset === undefined) {
						continue;
					}
					if (selfVar !== undefined) {
						yield ` | typeof ${selfVar}.`;
						const boundary = yield* Boundary.start(options.template, offset, offset + tag.length, {
							features: navigationFeatures & ~SpanMapFeature.Rename,
						});
						yield importedSelf!.member;
						yield boundary.end();
						if (isOwnName) {
							continue;
						}
					}
					for (const name of new Set([tag, capitalize(tag)])) {
						yield ` | typeof ${options.setupBindings.has(camelize(name)) ? '' : `${names.components}.`}`;
						const ignore = yield* Boundary.start(options.template, 0, 0, synthesizedIgnore);
						yield* generateCamelized(name, options.template, offset, { features: navigationFeatures });
						yield ignore.end();
					}
					if (tag.includes('-')) {
						yield ` | typeof ${names.components}[`;
						const ignore = yield* Boundary.start(options.template, 0, 0, synthesizedIgnore);
						yield* generateStringLiteralKey(tag, options.template, offset, { features: navigationFeatures });
						yield ignore.end();
						yield `]`;
					}
				}
				yield `} */${newLine}`;
				yield `${componentVar}${endOfLine}`;
			}
		}
	}

	if (maybeSelf) {
		ctx.readSelfMark();
	}

	let isCtxVarUsed = false;
	let isPropsVarUsed = false;

	const getCtxVar = () => (isCtxVarUsed = true, ctxVar);
	const getPropsVar = () => (isPropsVarUsed = true, propsVar);
	const functionalVar = ctx.getInternalVariable();
	const vnodeVar = ctx.getInternalVariable();
	const ctxVar = ctx.getInternalVariable();
	const propsVar = ctx.getInternalVariable();
	const ctxVarAround = ctx.componentCtxVar;
	ctx.componentCtxVar = ctxVar;

	const failedPropExps: FailedPropExpressions[] = [];
	const writtenNames: (string | undefined)[] = [];
	const propCodes = [...generateElementProps(
		options,
		ctx,
		node,
		props,
		failedPropExps,
		undefined,
		false,
		writtenNames,
		componentVar,
	)];
	// the copies need code that parses: a name where a name is missing, which the call reports
	const propsStr = codeToString((propCodes as TsPiece[]).flatMap(ctx.fillMissingNames));

	// The instance type comes from a real construct call with a copy of the props: only a call resolves the
	// overloads of the component and infers its type parameters from the props, including intersections of
	// construct signatures such as `DefineComponent<...> & (new <T>(props: { items: T[] }, slots) => ...)` of
	// Vuetify's `genericComponent`. Inferring from the constructor type alone takes the last overload and loses
	// the type parameters of intersections. The `@ts-ignore`s cover what the call reports for valid templates:
	// - components that are not constructable (functional components, plain objects, `{}`) or abstract;
	// - construct signatures of other arities (`new () => ...`, Vuetify's `(props, slots)`);
	// - excess or weakly matching props, since attributes and events are passed along with the props;
	// - diagnostics of the copy itself: its expressions have the parameter types of the constructor as contextual
	//   type (`any` for `DefineComponent`), so function expressions report implicit `any`, and typing it like
	//   `$props` instead would report every props error a second time. The copy is not mapped to the template.
	// The copies are declared after the code of the tag, where no range of a directive over it or over a node around it
	// reaches (`copies`), and are read before through `typeof`: an error of a copy has no place in the template, so it
	// would use up an expect directive without the user seeing any error. After the code of the tag, a copy is still in
	// the blocks of its `v-if` and `v-for`, and outside of the block of its own slot, whose parameters it does not see.
	const copies: string[] = [];
	// The names of the attributes that the tag writes, as a union of literals: the component is asked for those it
	// does not declare, by name. Names that only a type knows (a `v-bind` object, a dynamic argument) are read from
	// another unmapped copy of the props.
	const { keys, otherForms, formsType: knownFormsType } = getWrittenNameForms(writtenNames);
	const knownNamesType = keys.length ? keys.map(name => JSON.stringify(name)).join(` | `) : `never`;
	// as types, and as the arguments that pass them
	let writtenNamesType = knownNamesType;
	let formsType = knownFormsType;
	let otherFormsType = otherForms.map(name => JSON.stringify(name)).join(` | `);
	const writtenNamesArgs: string[] = [];
	if (writtenNames.includes(undefined)) {
		const namesVar = ctx.getInternalVariable();
		const formsVar = ctx.getInternalVariable();
		writtenNamesType = `typeof ${namesVar}`;
		formsType = `typeof ${formsVar}`;
		otherFormsType = `Exclude<keyof ${formsType}, ${writtenNamesType}>`;
		writtenNamesArgs.push(asType(writtenNamesType, options.scriptLang), asType(formsType, options.scriptLang));
		copies.push(
			`// @ts-ignore${newLine}`,
			`const ${namesVar} = ${names.ftNames}(${
				asType(knownNamesType, options.scriptLang)
			}, ${names.ftKeys}({${newLine}${propsStr}})[0])${endOfLine}`,
			`const ${formsVar} = ${names.ftForms}(${namesVar})${endOfLine}`,
		);
	}
	else if (keys.length) {
		writtenNamesArgs.push(asType(knownNamesType, options.scriptLang));
		if (formsType) {
			writtenNamesArgs.push(asType(formsType, options.scriptLang));
		}
	}
	// unmapped copy for inference only
	const instanceVar = ctx.getInternalVariable();
	copies.push(
		`// @ts-ignore${newLine}`,
		`const ${instanceVar} = new (${
			asType(`${names.Constructable}<typeof ${componentVar}>`, options.scriptLang)
		})({${newLine}${propsStr}})${endOfLine}`,
	);
	yield `// @ts-ignore${newLine}`;
	yield `const ${functionalVar} = ${names.asFunctionalComponent0}(${componentVar}, ${
		asType(`typeof ${instanceVar}`, options.scriptLang)
	}${writtenNamesArgs.map(arg => `, ${arg}`).join(``)})${endOfLine}`;

	yield* generateExportDeclareEqual(options.template, vnodeVar, node.loc.start.offset, node.loc.end.offset);
	if (ctx.generic) {
		yield `${names.withTypeArguments}(`;
	}
	// a generic call as the argument would infer its type parameters there, not in this call
	yield `${names.withAttrs}(${componentVar}, ${functionalVar})`;
	if (ctx.generic) {
		const { content, offset } = ctx.generic;
		const boundary = yield* Boundary.start(
			options.template,
			offset,
			offset + content.length,
			{ features: 0 },
		);
		yield `<`;
		yield mapped(content, options.template, offset, { features: scriptFeatures });
		yield `>`;
		yield boundary.end();
		yield `${writtenNamesArgs.map(arg => `, ${arg}`).join(``)})`;
	}

	yield `(`;
	const boundary2 = yield* Boundary.start(options.template, startTagOffset, startTagOffset + tag.length, {
		features: 0,
	});
	yield `{${newLine}`;
	if (formsType) {
		yield* generateOtherForms(options, props, `${names.FtGivenForms}<typeof ${componentVar}, ${otherFormsType}>`);
	}
	yield* propCodes;
	yield `}`;
	yield boundary2.end();
	yield `, ...${names.functionalComponentArgsRest}(${functionalVar}${
		writtenNamesArgs.map(arg => `, ${arg}`).join(``)
	}))${endOfLine}`;
	yield `void ${vnodeVar}${endOfLine}`;
	yield* generateHyphenatedPropReferences(options, props, componentVar);

	yield* generateFailedExpressions(failedPropExps);
	yield* generateElementEvents(
		options,
		ctx,
		node,
		componentVar,
		getCtxVar,
		getPropsVar,
	);
	yield* generateElementDirectives(options, ctx, node);

	const instance = options.facts.instances.get(node);
	if (instance) {
		const instanceVar = ctx.getInternalVariable();
		yield* generateTypedVar('var', instanceVar, options.scriptLang, function*() {
			yield `Parameters<NonNullable<typeof ${getCtxVar()}['expose']>>[0]`;
		});
		const getVar = (variable: string) => instance.hoisted ? ctx.getHoistVariable(variable) : variable;
		const generateUnlessOwn = function*(own: 'any' | 'never'): Generator<TsCode, string> {
			const variable = ctx.getInternalVariable();
			yield* generateTypedVar('var', variable, options.scriptLang, function*() {
				yield `[${registeredNames}] extends [never] ? ${own} : typeof ${instanceVar}`;
			});
			return getVar(variable);
		};
		ctx.componentInstanceVars.set(node, {
			type: getVar(instanceVar),
			unlessOwn: registeredNames === undefined
				? undefined
				: { any: yield* generateUnlessOwn('any'), never: yield* generateUnlessOwn('never') },
		});
	}

	if (receivesAttrs) {
		// the root takes its props, and what it takes besides them: any attribute when its type does not declare them
		const attrsType = `${names.Attrs}<typeof ${componentVar}>`;
		// the type of `$attrs`, for a template that reads it
		if (options.dollarVars.has('$attrs')) {
			ctx.inheritedAttrTypes.add(`typeof ${getPropsVar()} & ${attrsType}`);
		}
		// A root that is an import is named by it where the component is declared: a declaration file keeps a written
		// name, and prints an inferred type member by member. The template passes out only what a name cannot say: the
		// call of a component that is not a constructor (a generic one, with the type arguments this call inferred).
		// A `var`: the root may be in the block of a `v-if` branch, which the types of the template are outside of.
		const targetVar = ctx.getInternalVariable();
		yield* generateTypedVar('var', targetVar, options.scriptLang, function*() {
			yield maybeSelf
				? `${names.FtNotSelf}<typeof ${componentVar}, { v: typeof ${vnodeVar} }, '${options.selfMark}'${
					importName ? `, typeof ${importName}` : ``
				}>`
				: importName
				? `${names.FtCallOf}<typeof ${componentVar}, { v: typeof ${vnodeVar} }, typeof ${importName}>`
				: `${names.FtTarget}<typeof ${componentVar}, typeof ${vnodeVar}>`;
		});
		ctx.fallthroughTargets.set(`typeof ${targetVar}`, {
			root: isFallthroughRoot(options, node),
			name: importName && (maybeSelf
				? `Exclude<Extract<typeof ${importName}, new (...args: any) => any>, { __VLS_self: '${options.selfMark}' }>`
				: `Extract<typeof ${importName}, new (...args: any) => any>`),
			maybeSelf,
			component: true,
		});
	}

	yield* options.facts.elementEnd.get(node) ?? [];

	const slotDir = node.props.find(CompilerDOM.isVSlot);
	const hasSlots = !!slotDir || node.children.length > 0;

	// declared ahead of the slot code that reads them: JS has no `var x!: T`,
	// so a later declaration would be read before assignment (TS2454)
	if (isCtxVarUsed || hasSlots) {
		yield* generateTypedVar('var', ctxVar, options.scriptLang, function*() {
			yield `${names.ExtractComponentContext}<typeof ${componentVar}, typeof ${vnodeVar}>`;
		});
	}
	if (isPropsVarUsed) {
		yield* generateTypedVar('var', propsVar, options.scriptLang, function*() {
			yield `${names.ExtractComponentProps}<typeof ${componentVar}, typeof ${vnodeVar}>`;
		});
	}

	// The range of a directive over the tag ends with the code of the tag, as the range of an element does: with the
	// parameters of its slot, or here. Open any longer, it would take in the branches of a `v-if` that follow.
	if (hasSlots) {
		yield* generateVSlot(options, ctx, node, slotDir, ctxVar);
	}
	else {
		yield* ctx.generateDiagnosticDirectiveEnd();
	}
	yield* copies;
	ctx.componentCtxVar = ctxVarAround;
}

export function* generateElement(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.ElementNode,
): Generator<TemplateCode> {
	const [tagOffset, endTagOffset] = getElementTagOffsets(node, ctx.text);
	// the source does not write the tag, as the `div` that Pug adds to `.foo`: its code maps nowhere, and what is
	// reported at the tag maps to the point where the element starts
	const startTagOffset = tagOffset ?? node.loc.start.offset;
	const startTagEndOffset = tagOffset === undefined ? startTagOffset : startTagOffset + node.tag.length;
	const failedPropExps: FailedPropExpressions[] = [];
	// `.prop` bindings set DOM properties, not attributes: they are checked against the type of the element
	const domProps = isNativeTag(node.tag)
		? node.props.filter(isDomPropBinding)
		: [];

	// The type of the tag as a type query: the source writes a name, and an access of it as a value is an error where only
	// an index signature has the name (TS4111), as in the JSX types of Vue for a tag that they do not list.
	yield `${names.asFunctionalElement0}(`;
	yield* asTypeCode([
		`typeof ${names.intrinsics}`,
		...tagOffset === undefined
			? [identifierRE.test(node.tag) ? `.${node.tag}` : `[${JSON.stringify(node.tag)}]`]
			: generatePropertyAccess(
				options,
				node.tag,
				tagOffset,
				{ features: semanticFeatures | navigationFeatures },
			),
	], options.scriptLang);
	if (endTagOffset !== undefined) {
		yield `, `;
		yield* asTypeCode([
			`typeof ${names.intrinsics}`,
			...generatePropertyAccess(
				options,
				node.tag,
				endTagOffset,
				{ features: semanticFeatures | navigationFeatures },
			),
		], options.scriptLang);
	}
	yield `)(`;
	const boundary = yield* Boundary.start(
		options.template,
		startTagOffset,
		startTagEndOffset,
		{ features: 0 },
	);
	yield `{${newLine}`;
	yield* generateElementProps(
		options,
		ctx,
		node,
		domProps.length ? node.props.filter(prop => !domProps.includes(prop)) : node.props,
		failedPropExps,
		`typeof ${names.intrinsics}['${node.tag}']`,
	);
	yield `}`;
	yield boundary.end();
	yield `)${endOfLine}`;

	if (domProps.length) {
		const element = node.ns === SVG_NAMESPACE
			? 'SVGElement'
			: node.ns === MATH_ML_NAMESPACE
			? 'MathMLElement'
			: 'HTMLElement';
		const type = `${names.NativeElementProps}<'${node.tag}', ${element}TagNameMap, ${element}>`;
		yield `${names.asFunctionalElement0}(${asType(type, options.scriptLang)})({${newLine}`;
		yield* generateElementProps(options, ctx, node, domProps, failedPropExps, undefined, true);
		yield `})${endOfLine}`;
	}

	yield* generateFailedExpressions(failedPropExps);
	yield* generateNativeModelWriteBack(options, ctx, node);
	yield* generateElementDirectives(options, ctx, node);

	if (options.slots.fallthroughAttrs && hasVBindAttrs(options, node)) {
		ctx.inheritedAttrTypes.add(`typeof ${names.intrinsics}.${node.tag}`);
		ctx.fallthroughTargets.set(`((props: typeof ${names.intrinsics}.${node.tag}) => void)`, {
			root: isFallthroughRoot(options, node),
		});
	}

	yield* options.facts.elementEnd.get(node) ?? [];

	yield* ctx.generateDiagnosticDirectiveEnd();
	for (const child of node.children) {
		yield generateTemplateChild(options, ctx, child);
	}
}

// What `vModelText` of `@vue/runtime-dom` writes back: `el.value`, a string, passed through `looseToNumber` with
// `.number` or `type="number"`. The browser keeps the value of a number input a valid number or `''`, and of a range
// input a valid number. A `<select>` writes the values of its options, which are not followed: it is not checked.
function* generateNativeModelWriteBack(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.ElementNode,
): Generator<TsCode> {
	if (node.tag !== 'input' && node.tag !== 'textarea') {
		return;
	}
	for (const prop of node.props) {
		if (
			prop.type !== CompilerDOM.NodeTypes.DIRECTIVE || prop.name !== 'model' || prop.arg
			|| getModelPropName(node, options.vueCompilerOptions) !== 'value'
		) {
			continue;
		}
		let valueType = 'string';
		let cast = prop.modifiers.some(modifier => modifier.content === 'number');
		if (node.tag === 'input') {
			const type = CompilerDOM.findProp(node, 'type', false, true);
			const inputType = type?.type === CompilerDOM.NodeTypes.ATTRIBUTE ? type.value?.content : undefined;
			if (inputType === 'number') {
				valueType = "'' | `${number}`";
				cast = true;
			}
			else if (inputType === 'range') {
				valueType = '`${number}`';
			}
		}
		const writeBackVar = ctx.getInternalVariable();
		yield `const ${writeBackVar} = `;
		yield* generateModelEventExpression(options, ctx, prop, `[${valueType}]`, cast);
		yield endOfLine;
		yield `void ${writeBackVar}${endOfLine}`;
	}
}

function isDomPropBinding(prop: CompilerDOM.ElementNode['props'][number]) {
	return prop.type === CompilerDOM.NodeTypes.DIRECTIVE
		&& prop.name === 'bind'
		&& prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
		&& prop.modifiers.some(modifier => modifier.content === 'prop')
		&& !prop.modifiers.some(modifier => modifier.content === 'attr');
}

export function* generateFragment(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.ElementNode,
): Generator<TemplateCode> {
	const [startTagOffset] = getWrittenTagOffsets(node, ctx.text);
	const failedPropExps: FailedPropExpressions[] = [];

	// special case for <template v-for="..." :key="..." />
	if (node.props.length) {
		yield `${names.asFunctionalElement0}(${names.intrinsics}.template)(`;
		const boundary = yield* Boundary.start(
			options.template,
			startTagOffset,
			startTagOffset + node.tag.length,
			{ features: 0 },
		);
		yield `{${newLine}`;
		yield* generateElementProps(
			options,
			ctx,
			node,
			node.props,
			failedPropExps,
			`typeof ${names.intrinsics}.template`,
		);
		yield `}`;
		yield boundary.end();
		yield `)${endOfLine}`;

		yield* generateFailedExpressions(failedPropExps);
	}

	yield* ctx.generateDiagnosticDirectiveEnd();
	for (const child of node.children) {
		yield generateTemplateChild(options, ctx, child);
	}
}

function* generateFailedExpressions(failedPropExps: FailedPropExpressions[]): Generator<TsCode> {
	for (const codes of failedPropExps) {
		yield* codes;
		yield endOfLine;
	}
}

function isFallthroughRoot(options: TemplateCodegenOptions, node: CompilerDOM.ElementNode) {
	return options.inheritAttrs && options.facts.singleRootNodes.has(node);
}

function hasVBindAttrs(options: TemplateCodegenOptions, node: CompilerDOM.ElementNode) {
	return isFallthroughRoot(options, node)
		|| node.props.some(prop =>
			prop.type === CompilerDOM.NodeTypes.DIRECTIVE
			&& prop.name === 'bind'
			&& prop.exp?.loc.source === '$attrs'
		);
}
