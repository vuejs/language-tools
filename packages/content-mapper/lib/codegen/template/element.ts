import * as CompilerDOM from '@vue/compiler-dom';
import { camelize, capitalize, isHTMLTag, isMathMLTag, isSVGTag } from '@vue/shared';
import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import { completionFeatures, navigationFeatures, scriptFeatures, semanticFeatures } from '../../mappings/features';
import { hyphenateTag } from '../../names';
import { getComponentIsAttribute, getComponentIsBinding, normalizeAttributeValue } from '../../template/elements';
import { getElementTagOffsets, getWrittenTagOffsets } from '../../template/elementTag';
import { codeToString } from '../../types';
import { getTypeScriptAST } from '../../typescript/typescriptAST';
import { names } from '../names';
import { generateExportDeclareEqual } from '../script';
import { Boundary, mapped, synthesizedIgnore, type TsCode, type TsPiece } from '../tsCode';
import { asType, endOfLine, generateTypedVar, identifierRE, newLine, typeAliasRef } from '../writers';
import { generateCamelized } from '../writers/camelized';
import { generateStringLiteralKey } from '../writers/stringLiteralKey';
import type { TemplateCode, TemplateCodegenContext } from './context';
import { generateElementDirectives } from './elementDirectives';
import { generateElementEvents } from './elementEvents';
import {
	type FailedPropExpressions,
	generateElementProps,
	generateHyphenatedPropReferences,
	generateOtherForms,
	getWrittenNameForms,
} from './elementProps';
import type { TemplateCodegenOptions } from './index';
import { generateIdentifier, generateInterpolation } from './interpolation';
import { generatePropertyAccess } from './propertyAccess';
import { generateTemplateChild } from './templateChild';
import { generateVSlot } from './vSlot';

/** The slots of the code of the elements of the template. */
export interface ElementSlots {
	/** Code after the props of a component or a native element, before its children. */
	elementEnd: Map<CompilerDOM.ElementNode, TsCode[]>;
	/** The components whose instance a plugin reads, which the template declares, hoisted for a read out of its scope. */
	instances: ReadonlyMap<CompilerDOM.ElementNode, { hoisted: boolean }>;
	/** Whether a plugin reads the type of the attributes that fall through to the root, which the template declares. */
	fallthroughAttrs: boolean;
}

export function* generateComponent(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.ElementNode,
): Generator<TemplateCode> {
	let { tag, props } = node;
	let [startTagOffset, endTagOffset] = getWrittenTagOffsets(node, options.template);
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
	// A root that may be the component itself, by the name of its file: what it is, the types decide
	// (`__VLS_WithComponent`), and the component as it is then is marked as itself (`__VLS_Exported`).
	let maybeSelfRoot = false;
	// the import the tag resolved to: the name by which the declaration of this component can refer to its root
	let importName: string | undefined;
	// An import of the component's own file by a relative path: what falls through to it arrives at the other roots of
	// the component, so it is no target of its own. Known from the spelling, before any type is asked: the type of a
	// component that renders itself depends on what its template passes out, and a target typed from the component
	// itself would be part of that (for a generic component, circular). Another spelling (a path alias) is left to the
	// types, as is the name of the file (`maybeSelf`).
	let isSelfImport = false;
	const shouldInheritAttrs = hasVBindAttrs(options, node);
	// The attributes that fall through to a `<component :is>` root are those of what it renders, as Vue's
	// `resolveDynamicComponent` resolves its value. Elsewhere the value is taken as it is: checking the attributes of
	// every such element against what it may render costs every file, for a check nobody asked for.
	const resolvesIs = (isDynamicComponent || staticIs !== undefined) && shouldInheritAttrs
		&& !!options.slots.fallthroughAttrs;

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
				? { features: semanticFeatures | navigationFeatures }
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
			isSelfImport = options.selfImports.has(matchedBinding);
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
			// The component as its users see it, with what its attributes fall through to. Only a root needs the mark;
			// elsewhere the tag has the type of the default export, by which the language server knows it.
			const isSelfName = originalNames.has(options.componentName);
			maybeSelfRoot = isSelfName && shouldInheritAttrs && !!options.slots.fallthroughAttrs;
			if (maybeSelfRoot) {
				ctx.generatedTypes.add(names.Exported);
			}
			yield* generateTypedVar('let', componentVar, options.scriptLang, function*() {
				yield `${names.WithComponent}<'${tag}', ${typeAliasRef(names.LocalComponents, options.scriptLang)}, ${
					typeAliasRef(names.GlobalComponents, options.scriptLang)
				}`;
				yield maybeSelfRoot
					? `, ${typeAliasRef(names.Exported, options.scriptLang)}`
					: isSelfName
					? `, typeof ${names.export}`
					: `, void`;
				for (const name of originalNames) {
					yield `, '${name}'`;
				}
				yield `>[`;
				yield* generateStringLiteralKey(
					tag,
					options.template,
					startTagOffset,
					{ features: semanticFeatures },
				);
				yield `]`;
			});

			if (identifierRE.test(camelize(tag))) {
				// navigation support; TypeScript does not check the type of a JSDoc on an expression statement
				yield `/** @type {`;
				for (const offset of [startTagOffset, endTagOffset]) {
					if (offset === undefined) {
						continue;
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

	let isCtxVarUsed = false;
	let isPropsVarUsed = false;

	const getCtxVar = () => (isCtxVarUsed = true, ctxVar);
	const getPropsVar = () => (isPropsVarUsed = true, propsVar);
	ctx.components.push(getCtxVar);

	const functionalVar = ctx.getInternalVariable();
	const vnodeVar = ctx.getInternalVariable();
	const ctxVar = ctx.getInternalVariable();
	const propsVar = ctx.getInternalVariable();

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
	)];
	const propsStr = nameMissingNames(options, props, codeToString(propCodes as TsPiece[]));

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
			}, {${newLine}${propsStr}})${endOfLine}`,
			`const ${formsVar} = ${names.ftForms}(${namesVar})${endOfLine}`,
		);
	}
	else if (keys.length) {
		writtenNamesArgs.push(asType(knownNamesType, options.scriptLang));
		if (formsType) {
			writtenNamesArgs.push(asType(formsType, options.scriptLang));
		}
	}
	// What receives the attributes of the component is asked what it needs from whoever renders it and the tag does
	// not write: its required props, and what its own root needs. Of those the component may not declare some: they
	// are the attributes its user writes, which the call below takes as given, and names for the user. Not asked:
	// - the component itself, and a component the attributes pass through to its child (`fallthroughComponentNames`):
	//   they take what the other roots take, and the component itself is given what its user writes;
	// - a tag that may be the component itself by the name of its file, and `<component :is>`, whose value says what
	//   renders: what they need is not known here, so nothing is asked of the user, and what the tag misses is
	//   reported at the tag.
	const receivesAttrs = shouldInheritAttrs && !!options.slots.fallthroughAttrs;
	const isRoot = receivesAttrs && isFallthroughRoot(options, node);
	const passesThrough = isRoot
		&& options.vueCompilerOptions.fallthroughComponentNames.includes(hyphenateTag(node.tag));
	const needsVar = receivesAttrs && !isSelfImport && !passesThrough && !maybeSelfRoot && !resolvesIs
		? ctx.getInternalVariable()
		: undefined;
	if (isRoot && (needsVar || isSelfImport || passesThrough)) {
		ctx.fallthroughRequired.rootCount++;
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
	if (needsVar) {
		yield* generateTypedVar('var', needsVar, options.scriptLang, function*() {
			// with an object of the names the tag writes
			yield `${names.FtNeeds}<typeof ${componentVar}, typeof ${instanceVar}, ${
				writtenNamesType === `never`
					? `{}`
					: `Record<${writtenNamesType}${otherFormsType ? ` | ${otherFormsType}` : ``}, any>`
			}>`;
		});
		if (isRoot) {
			ctx.fallthroughRequired.roots.push(`typeof ${needsVar}`);
		}
		else if (options.templateScope.alwaysRendered.has(node)) {
			ctx.fallthroughRequired.others.push(`typeof ${needsVar}`);
		}
	}

	yield* generateExportDeclareEqual(options.template, vnodeVar, node.loc.start.offset, node.loc.end.offset);
	// a generic call as the argument would infer its type parameters there, not in this call
	yield `${names.withAttrs}(${componentVar}, ${functionalVar})`;

	const commentInfo = ctx.getCommentInfo();
	if (commentInfo.generic) {
		const { content, offset } = commentInfo.generic;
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
	}

	yield `(`;
	const boundary2 = yield* Boundary.start(options.template, startTagOffset, startTagOffset + tag.length, {
		features: 0,
	});
	yield `{${newLine}`;
	if (needsVar || receivesAttrs && isSelfImport) {
		// Before the props of the tag, which are checked as they are. The props of a generic component are read from
		// its setup function: those of the context of its template have its type parameters in their names.
		const own = `typeof ${options.isGeneric ? names.setup : names.ctx}`;
		yield `...${
			asType(
				needsVar
					? `${names.FtGiven}<typeof ${needsVar}, ${own}>`
					: `${names.FtGivenSelf}<typeof ${componentVar}, ${own}>`,
				options.scriptLang,
			)
		},${newLine}`;
	}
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

	yield* generateFailedExpressions(options, ctx, failedPropExps);
	yield* generateElementEvents(
		options,
		ctx,
		node,
		componentVar,
		getCtxVar,
		getPropsVar,
	);
	yield* generateElementDirectives(options, ctx, node);

	const instance = options.slots.instances.get(node);
	if (instance) {
		const instanceVar = ctx.getInternalVariable();
		yield* generateTypedVar('var', instanceVar, options.scriptLang, function*() {
			yield `Parameters<NonNullable<typeof ${getCtxVar()}['expose']>>[0]`;
		});
		ctx.componentInstanceVars.set(node, {
			instanceVar,
			hoistedVar: instance.hoisted ? ctx.getHoistVariable(instanceVar) : undefined,
		});
	}

	if (shouldInheritAttrs && options.slots.fallthroughAttrs && !isSelfImport) {
		// the root takes its props, and what it takes besides them: any attribute when its type does not declare them
		const attrsType = `${names.Attrs}<typeof ${componentVar}>`;
		// the type of `$attrs`, for a template that reads it
		if (ctx.dollarVars.has('$attrs')) {
			ctx.inheritedAttrTypes.add(`typeof ${getPropsVar()} & ${attrsType}`);
		}
		// A root that is an import is named by it where the component is declared: a declaration file keeps a written
		// name, and prints an inferred type member by member. The template passes out only what a name cannot say: the
		// call of a component that is not a constructor (a generic one, with the type arguments this call inferred).
		// A `var`: the root may be in the block of a `v-if` branch, which the types of the template are outside of.
		const targetVar = ctx.getInternalVariable();
		yield* generateTypedVar('var', targetVar, options.scriptLang, function*() {
			yield importName
				? `${names.FtCallOf}<typeof ${componentVar}, { v: typeof ${vnodeVar} }, typeof ${importName}>`
				: maybeSelfRoot
				? `${names.FtNotSelf}<typeof ${componentVar}, { v: typeof ${vnodeVar} }>`
				: `${names.FtTarget}<typeof ${componentVar}, typeof ${vnodeVar}>`;
		});
		ctx.fallthroughTargets.set(`typeof ${targetVar}`, {
			root: isFallthroughRoot(options, node),
			name: importName && `Extract<typeof ${importName}, new (...args: any) => any>`,
		});
	}

	yield* options.slots.elementEnd.get(node) ?? [];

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
	ctx.components.pop();
}

export function* generateElement(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.ElementNode,
): Generator<TemplateCode> {
	const [tagOffset, endTagOffset] = getElementTagOffsets(node, options.template);
	// the source does not write the tag, as the `div` that Pug adds to `.foo`: its code maps nowhere, and what is
	// reported at the tag maps to the point where the element starts
	const startTagOffset = tagOffset ?? node.loc.start.offset;
	const startTagEndOffset = tagOffset === undefined ? startTagOffset : startTagOffset + node.tag.length;
	const failedPropExps: FailedPropExpressions[] = [];
	// `.prop` bindings set DOM properties, not attributes: they are checked against the type of the element
	const domProps = isHTMLTag(node.tag) || isSVGTag(node.tag) || isMathMLTag(node.tag)
		? node.props.filter(isDomPropBinding)
		: [];

	yield `${names.asFunctionalElement0}(${names.intrinsics}`;
	if (tagOffset === undefined) {
		yield identifierRE.test(node.tag) ? `.${node.tag}` : `[${JSON.stringify(node.tag)}]`;
	}
	else {
		yield* generatePropertyAccess(
			options,
			node.tag,
			tagOffset,
			{ features: semanticFeatures | navigationFeatures },
		);
	}
	if (endTagOffset !== undefined) {
		yield `, `;
		yield names.intrinsics;
		yield* generatePropertyAccess(
			options,
			node.tag,
			endTagOffset,
			{ features: semanticFeatures | navigationFeatures },
		);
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
		const element = node.ns === CompilerDOM.Namespaces.SVG
			? 'SVGElement'
			: node.ns === CompilerDOM.Namespaces.MATH_ML
			? 'MathMLElement'
			: 'HTMLElement';
		const type = `${names.NativeElementProps}<'${node.tag}', ${element}TagNameMap, ${element}>`;
		yield `${names.asFunctionalElement0}(${asType(type, options.scriptLang)})({${newLine}`;
		yield* generateElementProps(options, ctx, node, domProps, failedPropExps, undefined, true);
		yield `})${endOfLine}`;
	}

	yield* generateFailedExpressions(options, ctx, failedPropExps);
	yield* generateElementDirectives(options, ctx, node);

	if (options.slots.fallthroughAttrs && hasVBindAttrs(options, node)) {
		ctx.inheritedAttrTypes.add(`typeof ${names.intrinsics}.${node.tag}`);
		ctx.fallthroughTargets.set(`((props: typeof ${names.intrinsics}.${node.tag}) => void)`, {
			root: isFallthroughRoot(options, node),
		});
	}

	yield* options.slots.elementEnd.get(node) ?? [];

	yield* ctx.generateDiagnosticDirectiveEnd();
	for (const child of node.children) {
		yield* generateTemplateChild(options, ctx, child);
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
	const [startTagOffset] = getWrittenTagOffsets(node, options.template);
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

		yield* generateFailedExpressions(options, ctx, failedPropExps);
	}

	yield* ctx.generateDiagnosticDirectiveEnd();
	for (const child of node.children) {
		yield* generateTemplateChild(options, ctx, child);
	}
}

/**
 * The code of the props for the unmapped copies, with a name where TypeScript misses one (`foo.`, `a +`): the syntax
 * error of a copy has no place in the template (TS18080 at the start of the file), and the call reports the missing
 * name already. The name is unknown, so it has the error type that the missing name has in the call, and the copy
 * infers what the call would. The code of other values that do not parse is copied as it is.
 */
function nameMissingNames(
	options: TemplateCodegenOptions,
	props: CompilerDOM.ElementNode['props'],
	code: string,
) {
	const expressions = options.templateScope.expressions.get(options.template);
	if (
		!props.some(prop =>
			prop.type === CompilerDOM.NodeTypes.DIRECTIVE
			&& prop.exp
			&& expressions?.get(prop.exp.loc.start.offset)?.hasError
		)
	) {
		return code;
	}
	const prefix = `({`;
	const offsets: number[] = [];
	const visit = (node: ts.Node): undefined => {
		if (options.typescript.isIdentifier(node) && node.pos === node.end) {
			offsets.push(node.pos - prefix.length);
		}
		node.forEachChild(visit);
	};
	getTypeScriptAST(options.typescript, options.template, prefix + code + `})`).forEachChild(visit);
	let named = ``;
	let last = 0;
	for (const offset of offsets.sort((a, b) => a - b)) {
		named += code.slice(last, offset) + names.missing;
		last = offset;
	}
	named += code.slice(last);
	// a missing name may come with a missing token, like the made-up `c` of `a ? b` with no `:`, where a name would
	// make a second expression: those are copied as they are
	const ast = getTypeScriptAST(options.typescript, options.template, prefix + named + `})`);
	return ast.statements.some(statement => statement.flags & options.typescript.NodeFlags.ThisNodeOrAnySubNodesHasError)
		? code
		: named;
}

function* generateFailedExpressions(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	failedPropExps: FailedPropExpressions[],
): Generator<TsCode> {
	for (const { code, offset, prefix, suffix } of failedPropExps) {
		yield* generateInterpolation(
			options,
			ctx,
			options.template,
			{ features: scriptFeatures },
			code,
			offset,
			prefix,
			suffix,
		);
		yield endOfLine;
	}
}

function isFallthroughRoot(options: TemplateCodegenOptions, node: CompilerDOM.ElementNode) {
	return options.inheritAttrs && options.templateScope.singleRootNodes.has(node);
}

function hasVBindAttrs(options: TemplateCodegenOptions, node: CompilerDOM.ElementNode) {
	return isFallthroughRoot(options, node)
		|| node.props.some(prop =>
			prop.type === CompilerDOM.NodeTypes.DIRECTIVE
			&& prop.name === 'bind'
			&& prop.exp?.loc.source === '$attrs'
		);
}
