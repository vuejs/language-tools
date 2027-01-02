import * as CompilerDOM from '@vue/compiler-dom';
import { camelize, capitalize } from '@vue/shared';
import { toString } from 'muggle-string';
import * as path from 'path-browserify';
import type { Code } from '../../types';
import {
	getElementTagOffsets,
	getWrittenTagOffsets,
	hyphenateTag,
	isNativeTag,
	normalizeAttributeValue,
} from '../../utils/shared';
import { codeFeatures } from '../codeFeatures';
import { createVBindShorthandInlayHintInfo } from '../inlayHints';
import { names } from '../names';
import { asType, endOfLine, generateTypedVar, identifierRE, newLine, typeAliasRef } from '../utils';
import { Boundary, generateNameOf } from '../utils/boundary';
import { generateCamelized } from '../utils/camelized';
import { ignoreEachLine } from '../utils/ignore';
import { generateStringLiteralKey, toStringLiteral } from '../utils/stringLiteral';
import type { TemplateCodegenContext } from './context';
import { generateElementDirectives } from './elementDirectives';
import { generateElementEvents } from './elementEvents';
import { type FailedPropExpressions, generateElementProps } from './elementProps';
import type { TemplateCodegenOptions } from './index';
import { generateInterpolation } from './interpolation';
import { generatePropertyAccess } from './propertyAccess';
import { generateStyleScopedClassReferences } from './styleScopedClasses';
import { generateTemplateChild } from './templateChild';
import { generateVSlot } from './vSlot';

// Vue 3.6 moved the `Namespaces` enum to `@vue/shared`, so `@vue/compiler-dom` no longer exports it.
// Compare against the values that the parser writes to `ns`, which Vue 3.5 and 3.6 share.
const SVG_NAMESPACE = 1;
const MATH_ML_NAMESPACE = 2;

export function* generateComponent(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.ElementNode,
): Generator<Code> {
	let { tag, props } = node;
	let [startTagOffset, endTagOffset] = getWrittenTagOffsets(node, options.template);
	let isExpression = false;
	let isIsShorthand = false;
	let staticIs: string | undefined;

	if (tag.includes('.')) {
		isExpression = true;
	}
	// the dynamic component, as `isComponentTag` of Vue takes it
	else if (tag === 'component' || tag === 'Component') {
		for (const prop of node.props) {
			// a static `is` renders as a binding of its value does: Vue's compiler passes both to `resolveDynamicComponent`
			if (prop.type === CompilerDOM.NodeTypes.ATTRIBUTE && prop.name === 'is' && prop.value) {
				staticIs = prop.value.content;
				props = props.filter(p => p !== prop);
				break;
			}
			if (
				prop.type === CompilerDOM.NodeTypes.DIRECTIVE
				&& prop.name === 'bind'
				&& prop.arg?.loc.source === 'is'
				&& prop.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
			) {
				isIsShorthand = prop.arg.loc.end.offset === prop.exp.loc.end.offset;
				if (isIsShorthand) {
					ctx.inlayHints.push(createVBindShorthandInlayHintInfo(prop.exp.loc, 'is'));
				}
				isExpression = true;
				tag = prop.exp.content;
				startTagOffset = prop.exp.loc.start.offset;
				endTagOffset = undefined;
				props = props.filter(p => p !== prop);
				break;
			}
		}
	}

	const componentVar = ctx.getInternalVariable();
	// for a tag that names this component itself: the type of the names by which it is another one, `never` if it is none
	let registeredNames: string | undefined;
	// by the name of its file, where it has another `name`
	let isOwnFileName = false;

	if (staticIs !== undefined) {
		yield `const ${componentVar} = ${JSON.stringify(staticIs)}${endOfLine}`;
	}
	else if (isExpression) {
		yield `const ${componentVar} = `;
		yield* generateInterpolation(
			options,
			ctx,
			options.template,
			isIsShorthand
				? codeFeatures.withoutHighlightAndCompletion
				: codeFeatures.all,
			tag,
			startTagOffset,
			`(`,
			`)`,
		);
		if (endTagOffset !== undefined) {
			yield ` || `;
			yield* generateInterpolation(
				options,
				ctx,
				options.template,
				codeFeatures.withoutCompletion,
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
		const matchedImportedComponent = [...originalNames].find(name => options.importedComponents.has(name));
		if (matchedImportedComponent) {
			if (options.selfImports.has(matchedImportedComponent)) {
				registeredNames = `never`;
			}
			// navigation & auto import support
			yield `const ${componentVar} = `;
			yield* generateCamelized(
				matchedImportedComponent[0]! + tag.slice(1),
				'template',
				startTagOffset,
				{
					...codeFeatures.withoutHighlightAndCompletion,
					...codeFeatures.importCompletionOnly,
				},
			);
			if (endTagOffset !== undefined) {
				yield ` || `;
				yield* generateCamelized(
					matchedImportedComponent[0]! + tag.slice(1),
					'template',
					endTagOffset,
					codeFeatures.withoutHighlightAndCompletion,
				);
			}
			yield endOfLine;
		}
		else {
			// As Vue resolves it, a tag is the component itself by its `name`, whatever is registered by that name, and by
			// the name of its file where nothing is.
			let localComponents = typeAliasRef(names.LocalComponents, options.scriptLang);
			let localNames = `typeof ${names.localComponentNames}`;
			let globalComponents = typeAliasRef(names.GlobalComponents, options.scriptLang);
			const isOwnName = options.componentName !== undefined && originalNames.has(options.componentName);
			if (isOwnName) {
				localComponents = globalComponents = `{}`;
				localNames = registeredNames = `never`;
			}
			else if (originalNames.has(options.fileComponentName)) {
				isOwnFileName = options.componentName !== undefined;
				registeredNames = `(${[...originalNames].map(toStringLiteral).join(` | `)})`
					+ ` & (${localNames} | keyof ${globalComponents})`;
			}
			yield* generateTypedVar('let', componentVar, options.scriptLang, function*() {
				yield `${names.WithComponent}<${toStringLiteral(tag)}, ${localComponents}, ${localNames}, ${globalComponents}`;
				yield registeredNames
					? `, { type: typeof ${names.export} }`
					: `, void`;
				yield `, ${options.vueCompilerOptions.checkUnknownComponents}`;
				for (const name of originalNames) {
					yield `, ${toStringLiteral(name)}`;
				}
				yield `>[`;
				yield* generateStringLiteralKey(
					tag,
					startTagOffset,
					{
						...codeFeatures.semanticWithoutHighlight,
						...codeFeatures.verification,
					},
				);
				yield `]`;
			});

			if (identifierRE.test(camelize(tag))) {
				// The module of this file where the tag is this component itself: by its default export the tag leads to where
				// an import of the component leads, and is found with the imports. TypeScript finds the import only in a
				// variable, as it reads none in the JSDoc of a TS file.
				let selfModuleVar: string | undefined;
				if (registeredNames) {
					selfModuleVar = ctx.getInternalVariable();
					const selfModule = `typeof import(${JSON.stringify(`./${path.basename(options.fileName)}`)})`;
					const type = `[${registeredNames}] extends [never] ? ${selfModule} : {}`;
					yield* generateTypedVar('let', selfModuleVar, options.scriptLang, function*() {
						yield type;
					});
					// the JSDoc is no use of it
					yield `void ${selfModuleVar}${endOfLine}`;
				}

				// navigation support
				yield `/** @ts-ignore @type {`;
				for (const offset of [startTagOffset, endTagOffset]) {
					if (offset === undefined) {
						continue;
					}
					if (selfModuleVar !== undefined) {
						yield ` | typeof ${selfModuleVar}.`;
						yield* generateNameOf(
							`default`,
							'template',
							offset,
							offset + tag.length,
							codeFeatures.navigationWithoutRename,
						);
						if (isOwnName) {
							continue;
						}
					}
					for (const name of new Set([tag, capitalize(tag)])) {
						yield ` | typeof ${options.setupBindings.has(camelize(name)) ? '' : `${names.components}.`}`;
						yield* generateCamelized(name, 'template', offset, codeFeatures.navigation);
					}
					if (tag.includes('-')) {
						yield ` | typeof ${names.components}[`;
						yield* generateStringLiteralKey(tag, offset, codeFeatures.navigation);
						yield `]`;
					}
				}
				yield `} */${newLine}`;
				// auto import support
				yield* generateCamelized(tag, 'template', startTagOffset, codeFeatures.importCompletionOnly);
				yield endOfLine;
			}
		}
	}

	let isCtxVarUsed = false;
	let isPropsVarUsed = false;

	const getCtxVar = () => (isCtxVarUsed = true, ctxVar);
	const getPropsVar = () => (isPropsVarUsed = true, propsVar);

	const functionalVar = ctx.getInternalVariable();
	const vnodeVar = ctx.getInternalVariable();
	const ctxVar = ctx.getInternalVariable();
	const propsVar = ctx.getInternalVariable();

	const failedPropExps: FailedPropExpressions[] = [];
	const getSelfSlots = ctx.trackSelfSlots();
	const propCodes = [...generateElementProps(
		options,
		ctx,
		node,
		props,
		options.vueCompilerOptions.checkUnknownProps,
		failedPropExps,
		undefined,
		false,
		componentVar,
	)];
	const propsStr = toString(propCodes);
	// a generic component infers the types of its slots from its props
	const selfSlots = getSelfSlots();
	const component: TemplateCodegenContext['components'][number] = {
		getCtxVar,
		getSelfSlots: name => registeredNames ? [{ name, registeredNames }] : selfSlots,
	};
	ctx.components.push(component);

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
	// Only the constructable members of the component are constructed: one that is not (a tag name, a functional
	// component, a plain object) would fail the call for the whole union, and its `any` would reach the instance.
	// `asFunctionalComponent` types the other members from the component itself.
	yield `// @ts-ignore${newLine}`;
	yield `const ${functionalVar} = ${
		options.vueCompilerOptions.checkUnknownProps ? names.asFunctionalComponent0 : names.asFunctionalComponent1
	}(${componentVar}, new (${asType(`${names.Constructable}<typeof ${componentVar}>`, options.scriptLang)})({${newLine}`;
	yield ignoreEachLine(options.typescript, options.template, propsStr);
	yield `}))${endOfLine}`;

	yield `const `;
	const boundary = yield* Boundary.start(
		'template',
		node.loc.start.offset,
		node.loc.end.offset,
		codeFeatures.doNotReportTs6133,
	);
	yield vnodeVar;
	yield boundary.end();
	yield ` = ${functionalVar}`;

	const commentInfo = ctx.getCommentInfo();
	if (commentInfo.generic) {
		const { content, offset } = commentInfo.generic;
		const boundary = yield* Boundary.start(
			'template',
			offset,
			offset + content.length,
			codeFeatures.verification,
		);
		yield `<`;
		yield [content, 'template', offset, codeFeatures.all];
		yield `>`;
		yield boundary.end();
	}

	const shouldInheritAttrs = hasVBindAttrs(options, ctx, node);

	yield `(`;
	// What a component does not declare falls through to its root element: a tag with only such attributes is valid, while
	// TypeScript reports an object that has none of the props where all of them are optional, as in a functional component.
	const boundary2 = yield* Boundary.start(
		'template',
		startTagOffset,
		startTagOffset + tag.length,
		shouldInheritAttrs && options.vueCompilerOptions.checkRequiredFallthroughAttributes
			? {}
			: codeFeatures.doNotReportTs2559,
	);
	yield `{`;
	yield [``, 'template', node.loc.start.offset, { __propsCompletion: true }];
	yield newLine;
	yield* propCodes;
	yield `}`;
	yield boundary2.end();
	yield `, ...${names.functionalComponentArgsRest}(${functionalVar}))${endOfLine}`;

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

	const templateRef = getTemplateRef(node);
	const isSingleRoot = ctx.singleRootNodes.has(node)
		&& !options.vueCompilerOptions.fallthroughComponentNames.includes(hyphenateTag(tag));
	const inferRootEl = ctx.dollarVars.has('$el') || options.vueCompilerOptions.inferComponentDollarEl;
	const inferTemplateRefs = options.vueCompilerOptions.inferTemplateDollarRefs
		|| options.vueCompilerOptions.inferComponentDollarRefs
		|| options.setupRefs.size > 0;

	// What the component has from its tags, it does not have from those that are this component itself: its type would be
	// circular. In place of `type`, it has `own` from them.
	const generateVarOfOther = function*(type: string, own: string): Generator<Code, string> {
		const otherVar = ctx.getInternalVariable();
		yield* generateTypedVar('var', otherVar, options.scriptLang, function*() {
			yield `[${registeredNames}] extends [never] ? ${own} : ${type}`;
		});
		return otherVar;
	};

	if ((templateRef && inferTemplateRefs) || (isSingleRoot && inferRootEl)) {
		const componentInstanceVar = ctx.getInternalVariable();
		yield* generateTypedVar('var', componentInstanceVar, options.scriptLang, function*() {
			yield `Parameters<NonNullable<typeof ${getCtxVar()}['expose']>>[0]`;
		});

		if (templateRef && inferTemplateRefs) {
			// A component that exposes the ref to itself would be circular, too. It still is where the tag is its `name`, or
			// where it has none: the ref has a type there, which the components that do not expose it read.
			const refVar = registeredNames && (options.vueCompilerOptions.inferComponentDollarRefs || isOwnFileName)
				? yield* generateVarOfOther(`typeof ${componentInstanceVar}`, `any`)
				: componentInstanceVar;
			let typeExp = `typeof ${ctx.getHoistVariable(refVar)} | null`;
			if (ctx.inVFor) {
				typeExp = `(${typeExp})[]`;
			}
			ctx.addTemplateRef(templateRef[0], typeExp, templateRef[1]);
		}
		if (isSingleRoot && inferRootEl) {
			const type = `NonNullable<typeof ${componentInstanceVar}>['$el']`;
			ctx.singleRootElTypes.add(registeredNames ? `typeof ${yield* generateVarOfOther(type, `never`)}` : type);
		}
	}

	if (shouldInheritAttrs) {
		let inheritedVar = ctx.getInternalVariable();
		yield* generateTypedVar('var', inheritedVar, options.scriptLang, function*() {
			yield `${names.ExtractInheritedProps}<typeof ${componentVar}, typeof ${vnodeVar}>`;
		});
		if (options.vueCompilerOptions.checkRequiredFallthroughAttributes) {
			const restsVar = ctx.getInternalVariable();
			// only the keys of the copy are read; like the copy above, it is not mapped to the template and its
			// own diagnostics are ignored: it has no contextual type, so function expressions report implicit `any`
			yield `var ${restsVar} = ${names.withSetProps}(${inheritedVar}, {${newLine}`;
			yield ignoreEachLine(options.typescript, options.template, propsStr);
			yield `})${endOfLine}`;
			inheritedVar = restsVar;
		}
		if (registeredNames) {
			// what falls through to this component itself arrives at its other roots
			inheritedVar = yield* generateVarOfOther(`typeof ${inheritedVar}`, `{}`);
		}
		ctx.inheritedAttrVars.add(inheritedVar);
	}

	yield* generateStyleScopedClassReferences(options, ctx, node);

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

	if (hasSlots) {
		yield* generateVSlot(options, ctx, node, slotDir, component);
	}
	ctx.components.pop();
}

export function* generateElement(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.ElementNode,
): Generator<Code> {
	const [tagOffset, endTagOffset] = getElementTagOffsets(node, options.template);
	// the source does not write the tag, as the `div` that Pug adds to `.foo`: its code maps nowhere, and what is
	// reported at the tag maps to the point where the element starts
	const startTagOffset = tagOffset ?? node.loc.start.offset;
	const startTagEndOffset = tagOffset === undefined ? startTagOffset : startTagOffset + node.tag.length;
	const failedPropExps: FailedPropExpressions[] = [];
	const { checkUnknownProps } = options.vueCompilerOptions;
	const asFunctionalElement = checkUnknownProps ? names.asFunctionalElement0 : names.asFunctionalElement1;
	const domProps = isNativeTag(node.tag)
		? node.props.filter(isDomPropBinding)
		: [];

	yield `${asFunctionalElement}(${names.intrinsics}`;
	if (tagOffset === undefined) {
		yield identifierRE.test(node.tag) ? `.${node.tag}` : `[${JSON.stringify(node.tag)}]`;
	}
	else {
		yield* generatePropertyAccess(
			node.tag,
			tagOffset,
			codeFeatures.withoutHighlightAndCompletion,
		);
	}
	if (endTagOffset !== undefined) {
		yield `, `;
		yield names.intrinsics;
		yield* generatePropertyAccess(
			node.tag,
			endTagOffset,
			codeFeatures.withoutHighlightAndCompletion,
		);
	}
	yield `)(`;
	const boundary = yield* Boundary.start(
		'template',
		startTagOffset,
		startTagEndOffset,
		codeFeatures.verification,
	);
	yield `{${newLine}`;
	yield* generateElementProps(
		options,
		ctx,
		node,
		domProps.length ? node.props.filter(prop => !domProps.includes(prop)) : node.props,
		checkUnknownProps,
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
		yield `${asFunctionalElement}(${asType(type, options.scriptLang)})({${newLine}`;
		yield* generateElementProps(options, ctx, node, domProps, checkUnknownProps, failedPropExps, undefined, true);
		yield `})${endOfLine}`;
	}

	yield* generateFailedExpressions(failedPropExps);
	yield* generateElementDirectives(options, ctx, node);

	const templateRef = getTemplateRef(node);
	if (templateRef) {
		let typeExp = `${typeAliasRef(names.Elements, options.scriptLang)}['${node.tag}']`;
		if (ctx.inVFor) {
			typeExp += `[]`;
		}
		ctx.addTemplateRef(templateRef[0], typeExp, templateRef[1]);
	}
	if (
		ctx.singleRootNodes.has(node) && (ctx.dollarVars.has('$el') || options.vueCompilerOptions.inferComponentDollarEl)
	) {
		ctx.singleRootElTypes.add(`${typeAliasRef(names.Elements, options.scriptLang)}['${node.tag}']`);
	}

	if (hasVBindAttrs(options, ctx, node)) {
		ctx.inheritedAttrVars.add(`${names.intrinsics}.${node.tag}`);
	}

	yield* generateStyleScopedClassReferences(options, ctx, node);

	for (const child of node.children) {
		yield* generateTemplateChild(options, ctx, child);
	}
}

export function* generateFragment(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.ElementNode,
): Generator<Code> {
	const [startTagOffset] = getWrittenTagOffsets(node, options.template);
	const failedPropExps: FailedPropExpressions[] = [];

	// special case for <template v-for="..." :key="..." />
	if (node.props.length) {
		yield `${
			options.vueCompilerOptions.checkUnknownProps ? names.asFunctionalElement0 : names.asFunctionalElement1
		}(${names.intrinsics}.template)(`;
		const boundary = yield* Boundary.start(
			'template',
			startTagOffset,
			startTagOffset + node.tag.length,
			codeFeatures.verification,
		);
		yield `{${newLine}`;
		yield* generateElementProps(
			options,
			ctx,
			node,
			node.props,
			options.vueCompilerOptions.checkUnknownProps,
			failedPropExps,
			`typeof ${names.intrinsics}.template`,
		);
		yield `}`;
		yield boundary.end();
		yield `)${endOfLine}`;

		yield* generateFailedExpressions(failedPropExps);
	}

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

function* generateFailedExpressions(failedPropExps: FailedPropExpressions[]): Generator<Code> {
	for (const codes of failedPropExps) {
		yield* codes;
		yield endOfLine;
	}
}

function getTemplateRef(node: CompilerDOM.ElementNode) {
	for (const prop of node.props) {
		if (
			prop.type === CompilerDOM.NodeTypes.ATTRIBUTE
			&& prop.name === 'ref'
			&& prop.value
		) {
			return normalizeAttributeValue(prop.value);
		}
	}
}

function hasVBindAttrs(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.ElementNode,
) {
	return options.vueCompilerOptions.fallthroughAttributes && (
		(options.inheritAttrs && ctx.singleRootNodes.has(node))
		|| node.props.some(prop =>
			prop.type === CompilerDOM.NodeTypes.DIRECTIVE
			&& prop.name === 'bind'
			&& prop.exp?.loc.source === '$attrs'
		)
	);
}
