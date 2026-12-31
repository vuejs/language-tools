import * as CompilerDOM from '@vue/compiler-dom';
import { camelize, isBooleanAttr } from '@vue/shared';
import { navigationFeatures, scriptFeatures, semanticFeatures } from '../../mappings/features.js';
import { hyphenateAttr } from '../../names.js';
import { SpanMapFeature, SpanMapKind } from '../../protocol.js';
import { forEachPropStyleScopedClassReference } from '../../style/scopedClassReferences.js';
import { DecodedOffsets, decodeHTMLAttribute } from '../../template/characterReferences.js';
import {
	getDynamicArgKey,
	getModelPropName,
	hasDataAttributes,
	normalizeAttributeValue,
} from '../../template/elements.js';
import type { TemplateSource, VueCodeMarker } from '../../types.js';
import { names } from '../names.js';
import { Boundary, mapped, synthesizedIgnore, type TsCode } from '../tsCode.js';
import { generateCamelized } from '../writers/camelized.js';
import type { FeatureRange } from '../writers/eventNames.js';
import { asType, endOfLine, generateSatisfies, identifierRE, isTsLang, newLine } from '../writers/index.js';
import { generateStringLiteralKey, toStringLiteral } from '../writers/stringLiteral.js';
import { generateUnicode } from '../writers/unicode.js';
import type { TemplateCodegenContext } from './context.js';
import { generateModifiers } from './elementDirectives.js';
import {
	generateEventArg,
	generateEventExpression,
	generateVNodeHook,
	getEventArgName,
	getModelListenerKey,
} from './elementEvents.js';
import type { TemplateCodegenOptions } from './index.js';
import { generateIdentifier, generateInterpolation } from './interpolation.js';
import { generateDynamicObjectProperty, generateObjectProperty } from './objectProperty.js';

const starGlobRE = /^[-\w:.*]+$/;
const starsRE = /\*+/g;

/** The code of an expression that is generated after the element, where it takes no type from it. */
export type FailedPropExpressions = Iterable<TsCode>;

export function* generateElementProps(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.ElementNode,
	props: CompilerDOM.ElementNode['props'],
	failedPropExps?: FailedPropExpressions[],
	// type of the object the props are passed to, if any
	attrsType?: string,
	// the DOM properties of a native element (`.prop` bindings), not its attributes
	isDom = false,
	// Receives the names of the props written here, as they are written, whose keys are camelized; `undefined` for names
	// that only the type of an expression knows (a dynamic argument, a `v-bind` object).
	writtenNames?: (string | undefined)[],
	// the component that takes the props, if any
	componentVar?: string,
): Generator<TsCode> {
	const isComponent = node.tagType === CompilerDOM.ElementTypes.COMPONENT;
	const isInferredSlot = node.tagType === CompilerDOM.ElementTypes.SLOT && attrsType === undefined;

	for (const prop of props) {
		if (
			prop.type === CompilerDOM.NodeTypes.DIRECTIVE
			&& prop.name === 'on'
		) {
			if (
				prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
				&& prop.arg.isStatic
			) {
				if (node.tagType === CompilerDOM.ElementTypes.ELEMENT && prop.arg.loc.source.startsWith('vue:')) {
					// a hook of the vnode of the element, not one of its attributes
					failedPropExps?.push(generateVNodeHook(options, ctx, prop, prop.arg));
				}
				else if (!isComponent) {
					yield `...{ `;
					yield* generateEventArg(prop.arg.loc.source, options.template, prop.arg.loc.start.offset);
					yield `: `;
					yield* generateEventExpression(
						options,
						ctx,
						prop,
						attrsType
							? `${names.EventArgs}<${attrsType}, ${toStringLiteral(getEventArgName(prop.arg.loc.source))}>`
							: `any[]`,
					);
					yield `},`;
				}
				else {
					const key = camelize('on-' + prop.arg.loc.source);
					writtenNames?.push(key);
					yield `...{ ${toStringLiteral(key)}: ${asType('any', options.scriptLang)} },`;
				}
				yield newLine;
			}
			else if (
				prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
				&& prop.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
				&& !prop.arg.isStatic
			) {
				const [key, closer] = getDynamicArgKey(prop.arg);
				failedPropExps?.push(
					generateInterpolation(
						options,
						ctx,
						options.template,
						{ features: scriptFeatures },
						key,
						prop.arg.loc.start.offset,
						`(`,
						`${closer})`,
					),
					// Which event it is, is not known here: its arguments are `any`, and so are the parameters of a function.
					generateSatisfies(
						generateEventExpression(options, ctx, prop, `any[]`),
						`((...args: any[]) => any) | {} | null | undefined`,
						options.scriptLang,
					),
				);
			}
			else if (
				!prop.arg
				&& prop.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
			) {
				failedPropExps?.push(
					generateInterpolation(
						options,
						ctx,
						options.template,
						{ features: scriptFeatures },
						prop.exp.content,
						prop.exp.loc.start.offset,
						`(`,
						`)`,
					),
				);
			}
		}
		// `v-model` on a component writes its update listener as `@update:x` does: a name that the component may pass on
		else if (
			prop.type === CompilerDOM.NodeTypes.DIRECTIVE
			&& prop.name === 'model'
			&& isComponent
		) {
			const key = getModelListenerKey(node, prop, options.vueCompilerOptions);
			if (key !== undefined) {
				writtenNames?.push(key);
				yield `...{ ${toStringLiteral(key)}: ${asType('any', options.scriptLang)} },${newLine}`;
			}
		}
	}

	// The `v-model` of an element writes its property over an attribute of the same name, like `value`, which HTML and
	// Vue allow beside it: the attribute goes before it, in a spread, as an object has each name once. A `:value` there
	// is an error of Vue, and stays one here.
	const modelPropName = !isComponent && CompilerDOM.findDir(node, 'model')
		? getModelPropName(node, options.vueCompilerOptions)
		: undefined;
	const isOverwritten = (prop: CompilerDOM.ElementNode['props'][number]) =>
		prop.type === CompilerDOM.NodeTypes.ATTRIBUTE && prop.name === modelPropName;

	for (const prop of [...props.filter(isOverwritten), ...props.filter(prop => !isOverwritten(prop))]) {
		if (
			prop.type === CompilerDOM.NodeTypes.DIRECTIVE
			&& (
				(prop.name === 'bind' && prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION)
				|| prop.name === 'model'
			)
			&& (!prop.exp || prop.exp.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION)
		) {
			let propName: string | undefined;

			if (prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
				propName = prop.arg.constType === CompilerDOM.ConstantTypes.CAN_STRINGIFY
					? prop.arg.content
					: prop.arg.loc.source;
			}
			else {
				propName = getModelPropName(node, options.vueCompilerOptions);
			}

			if (
				propName === undefined
				|| (hasDataAttributes(node) && options.vueCompilerOptions.isDataAttribute(propName))
			) {
				if (prop.exp && prop.exp.constType !== CompilerDOM.ConstantTypes.CAN_STRINGIFY) {
					failedPropExps?.push(generatePropExp(options, ctx, prop, prop.exp));
				}
				continue;
			}

			const staticArg = prop.arg && CompilerDOM.isStaticExp(prop.arg) ? prop.arg : undefined;
			// the compiler prefixes the name of a static argument with `.` or `^`; a dynamic one is read from the source
			if (
				prop.name === 'bind'
				&& staticArg
				&& prop.modifiers.some(m => m.content === 'prop' || m.content === 'attr')
			) {
				propName = propName.slice(1);
			}

			const shouldSpread = !isDom && shouldSpreadProp(propName);
			// a property written in kebab-case with `.camel` is named by the source, camelized
			const isCamelModified = !!staticArg
				&& staticArg.loc.source !== propName
				&& camelize(staticArg.loc.source) === propName;
			const shouldCamelize = isCamelModified || getShouldCamelize(node, prop, propName);
			const features = getPropsCodeFeatures();

			if (shouldSpread) {
				yield `...{ `;
			}
			const boundary = yield* Boundary.start(
				options.template,
				prop.loc.start.offset,
				prop.loc.end.offset,
				{ features: 0 },
			);
			writtenNames?.push(prop.arg && !staticArg ? undefined : propName);
			if (prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION && !prop.arg.isStatic) {
				// a name of `dataAttributes` that only the type of the argument knows is kept out as a written one is, except
				// where the props of a slot are inferred from what its outlet passes
				yield* generateDynamicObjectProperty(
					options,
					ctx,
					prop.arg,
					false,
					!isDom && !isInferredSlot && options.vueCompilerOptions.dataAttributes.length
						? asType(getDataAttributesType(options), options.scriptLang)
						: undefined,
				);
			}
			else if (prop.arg) {
				// the key of a same-name shorthand maps to the name its value maps to
				const isShorthandName = prop.exp?.loc.start.offset === prop.arg.loc.start.offset
					&& propName === prop.arg.loc.source
					&& identifierRE.test(propName);
				yield* generateObjectProperty(
					options,
					isCamelModified && staticArg ? staticArg.loc.source : propName,
					prop.arg.loc.start.offset,
					isShorthandName ? { ...features, kind: SpanMapKind.Atom } : features,
					shouldCamelize,
				);
			}
			else {
				const boundary2 = yield* Boundary.start(
					options.template,
					prop.loc.start.offset,
					prop.loc.start.offset + 'v-model'.length,
					{ features: semanticFeatures | navigationFeatures },
				);
				yield propName;
				yield boundary2.end();
			}
			yield `: `;
			const argLoc = prop.arg?.loc ?? prop.loc;
			const boundary3 = yield* Boundary.start(
				options.template,
				argLoc.start.offset,
				argLoc.end.offset,
				{ features: 0 },
			);
			yield* generatePropExp(options, ctx, prop, prop.exp);
			yield boundary3.end();
			yield boundary.end();
			if (shouldSpread) {
				yield ` }`;
			}
			yield `,${newLine}`;

			if (isComponent && prop.name === 'model' && prop.modifiers.length) {
				let propertyName = `modelModifiers`;
				if (prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
					const staticName = camelize(propName) + `Modifiers`;
					propertyName = !prop.arg.isStatic
						? `[${names.tryAsConstant}(\`\${${prop.arg.content}}Modifiers\`)]`
						: identifierRE.test(staticName)
						? staticName
						: toStringLiteral(staticName);
				}
				// the vnode props carry the modifiers whether or not the component declares them: a spread property takes
				// no excess property check, while the modifiers of a declared one are still checked against its type
				yield `...{ `;
				yield* generateModifiers(options, prop, propertyName);
				yield `},${newLine}`;
			}
		}
		else if (prop.type === CompilerDOM.NodeTypes.ATTRIBUTE) {
			if (hasDataAttributes(node) && options.vueCompilerOptions.isDataAttribute(prop.name)) {
				continue;
			}

			const shouldSpread = isOverwritten(prop) || shouldSpreadProp(prop.name);
			const shouldCamelize = getShouldCamelize(node, prop, prop.name);
			writtenNames?.push(prop.name);
			const features = getPropsCodeFeatures();

			if (shouldSpread) {
				yield `...{ `;
			}
			const boundary = yield* Boundary.start(
				options.template,
				prop.loc.start.offset,
				prop.loc.end.offset,
				{ features: 0 },
			);
			const prefix = ctx.text.content.slice(prop.loc.start.offset, prop.loc.start.offset + 1);
			if (prefix === '.' || prefix === '#') {
				// Pug shorthand syntax
				for (const char of prop.name) {
					yield mapped(char, options.template, prop.loc.start.offset, features);
				}
			}
			else {
				yield* generateObjectProperty(
					options,
					prop.name,
					prop.loc.start.offset,
					features,
					shouldCamelize,
				);
			}
			yield `: `;
			if (prop.name === 'style') {
				yield `{}`;
			}
			else if (prop.value) {
				yield* generateAttrValue(options.template, ctx.text.lang, prop.value, {
					features: scriptFeatures & ~navigationFeatures,
				});
			}
			else if (attrsType && node.tagType === CompilerDOM.ElementTypes.ELEMENT && !isBooleanAttr(prop.name)) {
				// Vue sets an attribute without a value to `''`, as `alt` or `crossorigin`
				yield asType(
					`${names.ValuelessAttribute}<${attrsType}, ${JSON.stringify(prop.name)}>`,
					options.scriptLang,
				);
			}
			else if (componentVar) {
				const { keys: [key], formsType } = getWrittenNameForms([prop.name]);
				yield asType(
					`${names.ValuelessProp}<typeof ${componentVar}, ${toStringLiteral(key!)}${formsType && `, ${formsType}`}>`,
					options.scriptLang,
				);
			}
			else {
				yield `true`;
			}
			yield boundary.end();
			if (shouldSpread) {
				yield ` }`;
			}
			yield `,${newLine}`;
		}
		else if (
			prop.name === 'bind'
			&& !prop.arg
			&& prop.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
		) {
			if (prop.exp.loc.source === '$attrs') {
				failedPropExps?.push(
					generateInterpolation(
						options,
						ctx,
						options.template,
						{ features: scriptFeatures },
						prop.exp.content,
						prop.exp.loc.start.offset,
						`(`,
						`)`,
					),
				);
			}
			else {
				writtenNames?.push(undefined);
				const boundary = yield* Boundary.start(
					options.template,
					prop.exp.loc.start.offset,
					prop.exp.loc.end.offset,
					{ features: 0 },
				);
				yield `...`;
				const exp = generatePropExp(options, ctx, prop, prop.exp);
				if (
					attrsType
					&& node.tagType === CompilerDOM.ElementTypes.ELEMENT
					&& options.vueCompilerOptions.dataAttributes.length
				) {
					yield* generateWithDataAttributes(options, exp, attrsType);
				}
				else {
					yield* exp;
				}
				yield boundary.end();
				yield `,${newLine}`;
			}
		}
	}

	function shouldSpreadProp(name: string) {
		// Spreading fallthrough attributes still checks their values against declared props.
		return name === 'style' || name === 'class'
			|| (!hasDataAttributes(node) && options.vueCompilerOptions.isDataAttribute(name))
			// Vue takes the `key` of a `<slot>` for the fragment that it renders.
			|| (node.tagType === CompilerDOM.ElementTypes.SLOT && name === 'key');
	}
}

/**
 * The object of a `v-bind`, whose names of `dataAttributes` count as attributes of the element. The attributes stay its
 * contextual type, from which the editor reads the keys of an object literal.
 */
function* generateWithDataAttributes(
	options: TemplateCodegenOptions,
	exp: Iterable<TsCode>,
	attrsType: string,
): Generator<TsCode> {
	const { scriptLang } = options;
	yield `${names.withDataAttributes}(${asType(getDataAttributesType(options), scriptLang)}, `;
	// spread as without the helper, so that the same type is inferred
	yield* generateSatisfies([`{ ...`, ...exp, ` }`], `{} | ${attrsType}`, scriptLang);
	yield `)`;
}

/** The names of `dataAttributes` as a type. */
function getDataAttributesType({ vueCompilerOptions }: TemplateCodegenOptions) {
	// a glob with more than `*` has no type: it stands for any name, so that no name it matches is reported
	return vueCompilerOptions.dataAttributes
		.map(glob => starGlobRE.test(glob) ? `\`${glob.replace(starsRE, '${string}')}\`` : 'string')
		.join(' | ');
}

export function* generatePropExp(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	prop: CompilerDOM.DirectiveNode,
	exp: CompilerDOM.SimpleExpressionNode | undefined,
): Generator<TsCode> {
	if (!exp) {
		yield `{}`;
	}
	else if (prop.arg?.loc.start.offset !== prop.exp?.loc.start.offset) {
		yield* generateInterpolation(
			options,
			ctx,
			options.template,
			{ features: scriptFeatures },
			exp.content,
			exp.loc.start.offset,
			`(`,
			`)`,
			[],
			getClassNameRanges(options, prop),
		);
	}
	else {
		const propVariableName = camelize(exp.loc.source);

		if (identifierRE.test(propVariableName)) {
			const codes = generateCamelized(
				exp.loc.source,
				options.template,
				exp.loc.start.offset,
				{ features: semanticFeatures | navigationFeatures, kind: SpanMapKind.Atom },
			);
			yield* generateIdentifier(
				options,
				ctx,
				codes,
				ctx.getExpression(options.template, exp.loc.start.offset, propVariableName).references[0]!,
				options.template,
				exp.loc.start.offset,
				exp.loc.end.offset,
			);
		}
		else {
			yield `{}`;
		}
	}
}

function* generateAttrValue(
	template: TemplateSource,
	lang: string,
	node: CompilerDOM.TextNode,
	features: VueCodeMarker,
): Generator<TsCode> {
	const quote = node.loc.source.startsWith("'") ? "'" : '"';
	const [content, offset] = normalizeAttributeValue(node);
	yield quote;
	// Pug escapes the `&` of a character reference, so there the component gets the reference itself
	const text = lang === 'pug' ? content : decodeHTMLAttribute(content);
	yield* generateUnicode(content, template, offset, features, text);
	yield quote;
}

/**
 * Vue camelizes the names of the props of a component and of a slot outlet. The name of an attribute that a component
 * does not declare is camelized too: which names it declares, in either form, only the types know.
 */
function getShouldCamelize(
	node: CompilerDOM.ElementNode,
	prop: CompilerDOM.AttributeNode | CompilerDOM.DirectiveNode,
	propName: string,
) {
	return (
		node.tagType === CompilerDOM.ElementTypes.COMPONENT
		|| node.tagType === CompilerDOM.ElementTypes.SLOT
	) && (
		prop.type !== CompilerDOM.NodeTypes.DIRECTIVE
		|| prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION && prop.arg.isStatic
	)
		&& hyphenateAttr(propName) === propName;
}

/** The attributes whose prop a component may declare hyphenated, by that form. */
function getHyphenatedProps(props: CompilerDOM.ElementNode['props']) {
	const hyphenatedProps = new Map<string, { name: string; offset: number }[]>();
	for (const prop of props) {
		const loc = prop.type === CompilerDOM.NodeTypes.ATTRIBUTE
			? prop.nameLoc
			: (prop.name === 'bind' || prop.name === 'model')
					&& prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
					&& prop.arg.isStatic
			? prop.arg.loc
			: undefined;
		if (!loc) {
			continue;
		}
		const hyphenated = hyphenateAttr(loc.source);
		if (camelize(loc.source) !== hyphenated) {
			const uses = hyphenatedProps.get(hyphenated);
			const use = { name: loc.source, offset: loc.start.offset };
			if (uses) {
				uses.push(use);
			}
			else {
				hyphenatedProps.set(hyphenated, [use]);
			}
		}
	}
	return hyphenatedProps;
}

function* generateHyphenatedName(
	options: TemplateCodegenOptions,
	hyphenated: string,
	{ name, offset }: { name: string; offset: number },
	features: number,
): Generator<TsCode> {
	if (name === hyphenated) {
		yield* generateStringLiteralKey(name, options.template, offset, { features });
	}
	else {
		const boundary = yield* Boundary.start(options.template, offset, offset + name.length, {
			features,
			kind: SpanMapKind.Atom,
		});
		yield toStringLiteral(hyphenated);
		yield boundary.end();
	}
}

/**
 * The keys of the props of a component as it is written, and the other forms of those names, each with its key
 * (`__VLS_FtLevelIn`). An event is not a prop that a component declares hyphenated. The same names give the same type:
 * TypeScript makes a new type of every object literal type, and each tag would be looked up anew.
 */
export function getWrittenNameForms(writtenNames: (string | undefined)[]) {
	const keys = new Set<string>();
	const forms = new Map<string, string>();
	for (const name of writtenNames) {
		if (name === undefined) {
			continue;
		}
		const hyphenated = hyphenateAttr(name);
		const key = hyphenated === name ? camelize(name) : name;
		keys.add(key);
		if (hyphenated !== key && !/^on[^a-z]/.test(key)) {
			const [hyphenatedKey, literalKey] = [hyphenated, key].map(toStringLiteral);
			forms.set(
				hyphenated,
				`Record<${hyphenatedKey}, ${literalKey}${
					hyphenated === name ? `` : ` | 1`
				}> & Record<${literalKey}, ${hyphenatedKey}>`,
			);
		}
	}
	return { keys: [...keys], otherForms: [...forms.keys()], formsType: [...forms.values()].sort().join(` & `) };
}

/**
 * The attributes under their hyphenated names, those that the component declares so: the keys of the props are
 * camelized. A reference to the declaration of such a prop is one of these keys; a key that is not declared refers to
 * nothing but itself.
 */
export function* generateOtherForms(
	options: TemplateCodegenOptions,
	props: CompilerDOM.ElementNode['props'],
	type: string,
): Generator<TsCode> {
	const hyphenatedProps = getHyphenatedProps(props);
	const isTs = isTsLang(options.scriptLang);
	yield isTs ? `...{ ` : `.../** @type {${type}} */ ({ `;
	for (const [hyphenated, [use]] of hyphenatedProps) {
		yield* generateHyphenatedName(
			options,
			hyphenated,
			use!,
			SpanMapFeature.References | SpanMapFeature.DocumentHighlights,
		);
		yield `: ${asType('any', options.scriptLang)}, `;
	}
	yield isTs ? `} as ${type},${newLine}` : `}),${newLine}`;
}

/**
 * Definition and hover of the props that the component declares hyphenated. Apart from the keys above, which
 * would lead to themselves where the component does not declare them. TypeScript does not check the type of a JSDoc on
 * an expression statement.
 */
export function* generateHyphenatedPropReferences(
	options: TemplateCodegenOptions,
	props: CompilerDOM.ElementNode['props'],
	componentVar: string,
): Generator<TsCode> {
	for (const [hyphenated, uses] of getHyphenatedProps(props)) {
		for (const use of uses) {
			yield `/** @type {${names.FtDeclaredProps}<typeof ${componentVar}>[`;
			const ignore = yield* Boundary.start(options.template, 0, 0, synthesizedIgnore);
			yield* generateHyphenatedName(
				options,
				hyphenated,
				use,
				SpanMapFeature.Hover
					| SpanMapFeature.Definition
					| SpanMapFeature.TypeDefinition
					| SpanMapFeature.Implementation,
			);
			yield ignore.end();
			yield `]} */${newLine}`;
			yield `${componentVar}${endOfLine}`;
		}
	}
}

function getPropsCodeFeatures(): VueCodeMarker {
	return { features: semanticFeatures | navigationFeatures };
}

/**
 * The ranges, at offsets of the code of the expression, of the class names of a `:class` binding and the chars that
 * share their offsets. A class name there is a CSS class, not code to rename: the expression copy takes no rename, so
 * that a rename starts at the reference to the class.
 */
function getClassNameRanges(
	options: TemplateCodegenOptions,
	prop: CompilerDOM.DirectiveNode,
): FeatureRange[] {
	const runs = options.facts.classBindings.get(prop)?.runs;
	if (!runs) {
		return [];
	}
	const offsets = new DecodedOffsets(runs, prop.exp!.loc.start.offset);
	return [...forEachPropStyleScopedClassReference(options.typescript, options.facts, prop)]
		.map(([className, offset]) => ({
			start: offsets.toCode(offset) - 1,
			end: offsets.toCode(offset + className.length) + 1,
			removed: SpanMapFeature.Rename,
		}));
}
