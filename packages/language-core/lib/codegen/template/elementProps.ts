import * as CompilerDOM from '@vue/compiler-dom';
import { camelize, isBooleanAttr } from '@vue/shared';
import { decodeHTMLAttribute } from 'entities/decode';
import type { Code, VueCodeInformation, VueCompilerOptions } from '../../types';
import { hyphenateAttr, hyphenateTag, isNativeTag, normalizeAttributeValue } from '../../utils/shared';
import { codeFeatures } from '../codeFeatures';
import { createVBindShorthandInlayHintInfo } from '../inlayHints';
import { names } from '../names';
import { asType, generateSatisfies, identifierRE, newLine } from '../utils';
import { Boundary } from '../utils/boundary';
import { generateCamelized } from '../utils/camelized';
import { toStringLiteral } from '../utils/stringLiteral';
import { generateUnicode } from '../utils/unicode';
import type { TemplateCodegenContext } from './context';
import { generateModifiers } from './elementDirectives';
import { generateEventArg, generateEventExpression, generateVNodeHook, getEventArgName } from './elementEvents';
import type { TemplateCodegenOptions } from './index';
import { generateIdentifier, generateInterpolation } from './interpolation';
import { generateDynamicObjectProperty, generateObjectProperty, getDynamicArgExpression } from './objectProperty';

const starGlobRE = /^[-\w:.*]+$/;
const starsRE = /\*+/g;

/** The code of an expression that is generated after the element, where it takes no type from it. */
export type FailedPropExpressions = Iterable<Code>;

export function* generateElementProps(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.ElementNode,
	props: CompilerDOM.ElementNode['props'],
	checkUnknownProps: boolean,
	failedPropExps?: FailedPropExpressions[],
	// type of the object the props are passed to, if any
	attrsType?: string,
	isDom = false,
	// the component that takes the props, if any
	componentVar?: string,
): Generator<Code> {
	const isComponent = node.tagType === CompilerDOM.ElementTypes.COMPONENT;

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
					yield* generateEventArg(options, prop.arg.loc.source, prop.arg.loc.start.offset);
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
					yield `...{ ${toStringLiteral(camelize('on-' + prop.arg.loc.source))}: ${
						asType('any', options.scriptLang)
					} },`;
				}
				yield newLine;
			}
			else if (
				prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
				&& prop.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
				&& !prop.arg.isStatic
			) {
				failedPropExps?.push(
					generateFailedExpression(`[${getDynamicArgExpression(prop.arg)}]`, prop.arg.loc.start.offset),
				);
				// Which event it is, is not known here: its arguments are `any`, and so are the parameters of a function.
				failedPropExps?.push(generateSatisfies(
					generateEventExpression(options, ctx, prop, `any[]`),
					`((...args: any[]) => any) | {} | null | undefined`,
					options.scriptLang,
				));
			}
			else if (
				!prop.arg
				&& prop.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
			) {
				failedPropExps?.push(generateFailedExpression(prop.exp.content, prop.exp.loc.start.offset));
			}
		}
	}

	for (const prop of props) {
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
				propName = getModelPropName(node, options.vueCompilerOptions).prop;
			}

			if (
				propName === undefined
				|| options.vueCompilerOptions.isDataAttribute(propName)
			) {
				if (prop.exp && prop.exp.constType !== CompilerDOM.ConstantTypes.CAN_STRINGIFY) {
					failedPropExps?.push(generateFailedExpression(prop.exp.content, prop.exp.loc.start.offset));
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

			const shouldSpread = !isDom && (propName === 'style' || propName === 'class' || isVNodeProp(propName));
			const shouldCamelizeDomProp = isDom
				&& staticArg
				&& staticArg.loc.source !== propName
				&& camelize(staticArg.loc.source) === propName;
			const shouldCamelize = shouldCamelizeDomProp || getShouldCamelize(options, node, prop, propName);
			const features = getPropsCodeFeatures(checkUnknownProps && !isFallthroughAttribute(propName));

			if (shouldSpread) {
				yield `...{ `;
			}
			const boundary = yield* Boundary.start(
				'template',
				prop.loc.start.offset,
				prop.loc.end.offset,
				// TypeScript 5.0 reports an unknown prop on the whole property
				{ verification: features.verification },
			);
			if (prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION && !prop.arg.isStatic) {
				yield* generateDynamicObjectProperty(options, ctx, prop.arg, features);
			}
			else if (prop.arg) {
				yield* generateObjectProperty(
					shouldCamelizeDomProp ? staticArg.loc.source : propName,
					prop.arg.loc.start.offset,
					features,
					shouldCamelize,
				);
			}
			else {
				const boundary2 = yield* Boundary.start(
					'template',
					prop.loc.start.offset,
					prop.loc.start.offset + 'v-model'.length,
					codeFeatures.withoutHighlightAndCompletion,
				);
				yield propName;
				yield boundary2.end();
			}
			yield `: `;
			const argLoc = prop.arg?.loc ?? prop.loc;
			const boundary3 = yield* Boundary.start(
				'template',
				argLoc.start.offset,
				argLoc.end.offset,
				codeFeatures.verification,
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
				yield* generateModifiers(prop, propertyName);
				yield `},${newLine}`;
			}
		}
		else if (prop.type === CompilerDOM.NodeTypes.ATTRIBUTE) {
			if (options.vueCompilerOptions.isDataAttribute(prop.name)) {
				continue;
			}

			const shouldSpread = prop.name === 'style' || prop.name === 'class' || isVNodeProp(prop.name);
			const shouldCamelize = getShouldCamelize(options, node, prop, prop.name);
			const features = getPropsCodeFeatures(checkUnknownProps && !isFallthroughAttribute(prop.name));

			if (shouldSpread) {
				yield `...{ `;
			}
			const boundary = yield* Boundary.start(
				'template',
				prop.loc.start.offset,
				prop.loc.end.offset,
				// TypeScript 5.0 reports an unknown prop on the whole property
				{ verification: features.verification },
			);
			const prefix = options.template.content.slice(prop.loc.start.offset, prop.loc.start.offset + 1);
			if (prefix === '.' || prefix === '#') {
				// Pug shorthand syntax
				for (const char of prop.name) {
					yield [char, 'template', prop.loc.start.offset, features];
				}
			}
			else {
				yield* generateObjectProperty(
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
				yield* generateAttrValue(prop.value, options.template.lang, codeFeatures.withoutNavigation);
			}
			else if (attrsType && node.tagType === CompilerDOM.ElementTypes.ELEMENT && !isBooleanAttr(prop.name)) {
				// Vue sets an attribute without a value to `''`, as `alt` or `crossorigin`
				yield asType(`${names.ValuelessAttribute}<${attrsType}, ${toStringLiteral(prop.name)}>`, options.scriptLang);
			}
			else if (componentVar) {
				const name = toStringLiteral(shouldCamelize ? camelize(prop.name) : prop.name);
				yield asType(`${names.ValuelessProp}<typeof ${componentVar}, ${name}>`, options.scriptLang);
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
				failedPropExps?.push(generateFailedExpression(prop.exp.content, prop.exp.loc.start.offset));
			}
			else {
				const boundary = yield* Boundary.start(
					'template',
					prop.exp.loc.start.offset,
					prop.exp.loc.end.offset,
					codeFeatures.verification,
				);
				yield `...`;
				const exp = generatePropExp(options, ctx, prop, prop.exp);
				if (
					checkUnknownProps
					&& attrsType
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

	function generateFailedExpression(code: string, offset: number) {
		return generateInterpolation(options, ctx, options.template, codeFeatures.all, code, offset, `(`, `)`);
	}

	// An HTML attribute (`htmlAttributes`) on a component falls through to its root element when the component
	// does not declare it, so it is not an unknown prop; a declared one is still checked against its type.
	function isFallthroughAttribute(name: string) {
		return isComponent && options.vueCompilerOptions.isHtmlAttribute(name);
	}

	// Vue takes the `key` of a `<slot>` for the fragment that it renders, and `key` and `ref` of a component for its
	// vnode, so they are not unknown props, and a spread leaves them unreported. A component's are spread only where
	// unknown props are checked: without the check a plain property keeps a wrong or a duplicate `key` reported.
	function isVNodeProp(name: string) {
		return node.tagType === CompilerDOM.ElementTypes.SLOT && name === 'key'
			|| checkUnknownProps && isComponent && (name === 'key' || name === 'ref');
	}
}

/**
 * The object of a `v-bind`, whose names of `dataAttributes` count as attributes of the element. The attributes stay its
 * contextual type, from which the editor reads the keys of an object literal.
 */
function* generateWithDataAttributes(
	{ vueCompilerOptions, scriptLang }: TemplateCodegenOptions,
	exp: Iterable<Code>,
	attrsType: string,
): Generator<Code> {
	// a glob with more than `*` has no type: it stands for any name, so that no name it matches is reported
	const dataAttributes = vueCompilerOptions.dataAttributes
		.map(glob => starGlobRE.test(glob) ? `\`${glob.replace(starsRE, '${string}')}\`` : 'string')
		.join(' | ');
	yield `${names.withDataAttributes}(${asType(dataAttributes, scriptLang)}, `;
	// spread as without the helper, so that the same type is inferred
	yield* generateSatisfies([`{ ...`, ...exp, ` }`], `{} | ${attrsType}`, scriptLang);
	yield `)`;
}

export function* generatePropExp(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	prop: CompilerDOM.DirectiveNode,
	exp: CompilerDOM.SimpleExpressionNode | undefined,
): Generator<Code> {
	if (!exp) {
		yield `{}`;
	}
	else if (prop.arg?.loc.start.offset !== prop.exp?.loc.start.offset) {
		yield* generateInterpolation(
			options,
			ctx,
			options.template,
			codeFeatures.all,
			exp.content,
			exp.loc.start.offset,
			`(`,
			`)`,
		);
	}
	else {
		const propVariableName = camelize(exp.loc.source);

		if (identifierRE.test(propVariableName)) {
			const codes = generateCamelized(
				exp.loc.source,
				'template',
				exp.loc.start.offset,
				{
					...codeFeatures.withoutHighlightAndCompletion,
					__shorthandExpression: 'html',
				},
			);
			yield* generateIdentifier(
				options,
				ctx,
				codes,
				propVariableName,
				'template',
				exp.loc.start.offset,
				exp.loc.end.offset,
			);

			ctx.inlayHints.push(createVBindShorthandInlayHintInfo(prop.loc, propVariableName));
		}
		else {
			yield `{}`;
		}
	}
}

function* generateAttrValue(
	node: CompilerDOM.TextNode,
	lang: string,
	features: VueCodeInformation,
): Generator<Code> {
	const quote = node.loc.source.startsWith("'") ? "'" : '"';
	const [content, offset] = normalizeAttributeValue(node);
	yield quote;
	// Pug escapes the `&` of a character reference, so there the component gets the reference itself
	yield* generateUnicode(content, offset, features, lang === 'pug' ? content : decodeHTMLAttribute(content));
	yield quote;
}

function getShouldCamelize(
	options: TemplateCodegenOptions,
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
		&& hyphenateAttr(propName) === propName
		&& (
			node.tagType === CompilerDOM.ElementTypes.SLOT
			|| !options.vueCompilerOptions.isHtmlAttribute(propName)
		);
}

function getPropsCodeFeatures(checkUnknownProps: boolean): VueCodeInformation {
	return {
		...codeFeatures.withoutHighlightAndCompletion,
		...checkUnknownProps
			? codeFeatures.verification
			: codeFeatures.doNotReportTs2353AndTs2561,
		__propsCompletion: true,
	};
}

/**
 * The prop that an argument-less `v-model` binds, or `undefined` for none, in which case its expression is
 * only checked on its own; `writeBack` when a component bound to another prop is checked for writing that
 * prop back instead of for an `update:modelValue` event.
 */
export function getModelPropName(
	node: CompilerDOM.ElementNode,
	vueCompilerOptions: VueCompilerOptions,
): { prop: string | undefined; writeBack: boolean } {
	const { rules, nativeRules } = vueCompilerOptions.vModelPropRules;
	const isElement = node.tagType === CompilerDOM.ElementTypes.ELEMENT;
	const tag = hyphenateTag(node.tag);
	for (const rule of rules) {
		if (rule.legacy) {
			if (
				(node.tag === rule.tag || node.tag === hyphenateTag(rule.tag))
				&& matchesAttributes(node, rule.legacy.attributes)
			) {
				return { prop: rule.prop, writeBack: false };
			}
		}
		else if (
			tag === rule.tag
			// an entry of a native tag does not apply to a component of the same name, e.g. `<Input>`
			&& (isElement || node.tagType === CompilerDOM.ElementTypes.COMPONENT && !isNativeTag(tag))
		) {
			return { prop: rule.prop, writeBack: rule.prop !== undefined && rule.prop !== 'modelValue' };
		}
	}
	if (isElement && nativeRules) {
		return { prop: getNativeModelPropName(node), writeBack: false };
	}
	return { prop: 'modelValue', writeBack: false };
}

function matchesAttributes(node: CompilerDOM.ElementNode, attributes: Record<string, string> | undefined) {
	for (const attr in attributes) {
		const attrNode = node.props.find(
			prop => prop.type === CompilerDOM.NodeTypes.ATTRIBUTE && prop.name === attr,
		) as CompilerDOM.AttributeNode | undefined;
		if (!attrNode || attrNode.value?.content !== attributes[attr]) {
			return false;
		}
	}
	return true;
}

// Follows the runtime directive that `transformModel` of `@vue/compiler-dom` picks:
// https://github.com/vuejs/core/blob/v3.5.40/packages/compiler-dom/src/transforms/vModel.ts#L48-L100
// `vModelText` writes `el.value`; the value of `vModelCheckbox` may be an array, a `Set` or a
// `true-value`, `vModelRadio` compares with `:value`, and `vModelDynamic` picks one of them at runtime,
// so those bind no prop.
// Unlike v4, an `<input>` binds `value` only with `type="text"`, as in v3 so far: `value` of an `<input>` is
// `any`, so binding it checks nothing, and makes a static `value` attribute, which Vue accepts beside `v-model`
// on an `<input>` without a type or of another text-like type, a duplicate key.
function getNativeModelPropName(node: CompilerDOM.ElementNode): string | undefined {
	switch (node.tag) {
		case 'textarea':
		case 'select':
			return 'value';
		case 'input':
			return node.props.some(prop =>
					prop.type === CompilerDOM.NodeTypes.ATTRIBUTE
					&& prop.name === 'type'
					&& prop.value?.content === 'text'
				)
				? 'value'
				: undefined;
	}
	// `@vue/compiler-dom` rejects `v-model` on other elements
	return 'modelValue';
}
