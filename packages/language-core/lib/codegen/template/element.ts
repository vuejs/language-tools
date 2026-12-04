import * as CompilerDOM from '@vue/compiler-dom';
import { camelize, capitalize, isHTMLTag, isMathMLTag, isSVGTag } from '@vue/shared';
import { toString } from 'muggle-string';
import type * as ts from 'typescript';
import type { Code, TextRange } from '../../types';
import {
	getElementTagOffsets,
	getStartEnd,
	getWrittenTagOffsets,
	hyphenateTag,
	normalizeAttributeValue,
} from '../../utils/shared';
import { codeFeatures } from '../codeFeatures';
import { createVBindShorthandInlayHintInfo } from '../inlayHints';
import { names } from '../names';
import { asType, endOfLine, generateTypedVar, getTypeScriptAST, identifierRE, newLine, typeAliasRef } from '../utils';
import { Boundary } from '../utils/boundary';
import { generateCamelized } from '../utils/camelized';
import { generateStringLiteralKey } from '../utils/stringLiteralKey';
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

export function* generateComponent(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.ElementNode,
): Generator<Code> {
	let { tag, props } = node;
	let [startTagOffset, endTagOffset] = getWrittenTagOffsets(node, options.template);
	let isExpression = false;
	let isIsShorthand = false;

	if (tag.includes('.')) {
		isExpression = true;
	}
	else if (tag === 'component') {
		for (const prop of node.props) {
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

	if (isExpression) {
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
			yield* generateTypedVar('let', componentVar, options.scriptLang, function*() {
				yield `${names.WithComponent}<'${tag}', ${typeAliasRef(names.LocalComponents, options.scriptLang)}, ${
					typeAliasRef(names.GlobalComponents, options.scriptLang)
				}`;
				yield originalNames.has(options.componentName)
					? `, typeof ${names.export}`
					: `, void`;
				yield `, ${options.vueCompilerOptions.checkUnknownComponents}`;
				for (const name of originalNames) {
					yield `, '${name}'`;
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
				// navigation support
				yield `/** @ts-ignore @type {`;
				for (const offset of [startTagOffset, endTagOffset]) {
					if (offset === undefined) {
						continue;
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
	ctx.components.push(getCtxVar);

	const functionalVar = ctx.getInternalVariable();
	const vnodeVar = ctx.getInternalVariable();
	const ctxVar = ctx.getInternalVariable();
	const propsVar = ctx.getInternalVariable();

	const failedPropExps: FailedPropExpressions[] = [];
	const propCodes = [...generateElementProps(
		options,
		ctx,
		node,
		props,
		options.vueCompilerOptions.checkUnknownProps,
		failedPropExps,
	)];
	const propsStr = toString(propCodes);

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
	yield ignoreEachLine(options, propsStr);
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
	const boundary2 = yield* Boundary.start(
		'template',
		startTagOffset,
		startTagOffset + tag.length,
		shouldInheritAttrs && options.vueCompilerOptions.checkRequiredFallthroughAttributes
			? {}
			: codeFeatures.verification,
	);
	yield `{`;
	yield [``, 'template', node.loc.start.offset, { __propsCompletion: true }];
	yield newLine;
	yield* propCodes;
	yield `}`;
	yield boundary2.end();
	yield `, ...${names.functionalComponentArgsRest}(${functionalVar}))${endOfLine}`;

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

	const templateRef = getTemplateRef(node);
	const isSingleRoot = ctx.singleRootNodes.has(node)
		&& !options.vueCompilerOptions.fallthroughComponentNames.includes(hyphenateTag(tag));
	const inferRootEl = ctx.dollarVars.has('$el') || options.vueCompilerOptions.inferComponentDollarEl;
	const inferTemplateRefs = options.vueCompilerOptions.inferTemplateDollarRefs
		|| options.vueCompilerOptions.inferComponentDollarRefs
		|| options.setupRefs.size > 0;

	if ((templateRef && inferTemplateRefs) || (isSingleRoot && inferRootEl)) {
		const componentInstanceVar = ctx.getInternalVariable();
		yield* generateTypedVar('var', componentInstanceVar, options.scriptLang, function*() {
			yield `Parameters<NonNullable<typeof ${getCtxVar()}['expose']>>[0]`;
		});

		if (templateRef && inferTemplateRefs) {
			let typeExp = `typeof ${ctx.getHoistVariable(componentInstanceVar)} | null`;
			if (ctx.inVFor) {
				typeExp = `(${typeExp})[]`;
			}
			ctx.addTemplateRef(templateRef[0], typeExp, templateRef[1]);
		}
		if (isSingleRoot && inferRootEl) {
			ctx.singleRootElTypes.add(`NonNullable<typeof ${componentInstanceVar}>['$el']`);
		}
	}

	if (shouldInheritAttrs) {
		if (options.vueCompilerOptions.checkRequiredFallthroughAttributes) {
			const restsVar = ctx.getInternalVariable();
			// only the keys of the copy are read; like the copy above, it is not mapped to the template and its
			// own diagnostics are ignored: it has no contextual type, so function expressions report implicit `any`
			yield `var ${restsVar} = ${names.withSetProps}(${getPropsVar()}, {${newLine}`;
			yield ignoreEachLine(options, propsStr);
			yield `})${endOfLine}`;
			ctx.inheritedAttrVars.add(restsVar);
		}
		else {
			ctx.inheritedAttrVars.add(getPropsVar());
		}
	}

	yield* generateStyleScopedClassReferences(options, node);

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
		yield* generateVSlot(options, ctx, node, slotDir, ctxVar);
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
	const domProps = isHTMLTag(node.tag) || isSVGTag(node.tag) || isMathMLTag(node.tag)
		? node.props.filter(isDomPropBinding)
		: [];

	yield `${asFunctionalElement}(${names.intrinsics}`;
	if (tagOffset === undefined) {
		yield identifierRE.test(node.tag) ? `.${node.tag}` : `[${JSON.stringify(node.tag)}]`;
	}
	else {
		yield* generatePropertyAccess(
			options,
			ctx,
			node.tag,
			tagOffset,
			codeFeatures.withoutHighlightAndCompletion,
		);
	}
	if (endTagOffset !== undefined) {
		yield `, `;
		yield names.intrinsics;
		yield* generatePropertyAccess(
			options,
			ctx,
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
		const element = node.ns === CompilerDOM.Namespaces.SVG
			? 'SVGElement'
			: node.ns === CompilerDOM.Namespaces.MATH_ML
			? 'MathMLElement'
			: 'HTMLElement';
		const type = `${names.NativeElementProps}<'${node.tag}', ${element}TagNameMap, ${element}>`;
		yield `${asFunctionalElement}(${asType(type, options.scriptLang)})({${newLine}`;
		yield* generateElementProps(options, ctx, node, domProps, checkUnknownProps, failedPropExps, undefined, true);
		yield `})${endOfLine}`;
	}

	yield* generateFailedExpressions(options, ctx, failedPropExps);
	yield* generateElementDirectives(options, ctx, node);

	const templateRef = getTemplateRef(node);
	if (templateRef) {
		let typeExp = `${names.Elements}['${node.tag}']`;
		if (ctx.inVFor) {
			typeExp += `[]`;
		}
		ctx.addTemplateRef(templateRef[0], typeExp, templateRef[1]);
	}
	if (
		ctx.singleRootNodes.has(node) && (ctx.dollarVars.has('$el') || options.vueCompilerOptions.inferComponentDollarEl)
	) {
		ctx.singleRootElTypes.add(`${names.Elements}['${node.tag}']`);
	}

	if (hasVBindAttrs(options, ctx, node)) {
		ctx.inheritedAttrVars.add(`${names.intrinsics}.${node.tag}`);
	}

	yield* generateStyleScopedClassReferences(options, node);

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

		yield* generateFailedExpressions(options, ctx, failedPropExps);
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

function* generateFailedExpressions(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	failedPropExps: FailedPropExpressions[],
): Generator<Code> {
	for (const { node, prefix, suffix } of failedPropExps) {
		yield* generateInterpolation(
			options,
			ctx,
			options.template,
			codeFeatures.all,
			node.loc.source,
			node.loc.start.offset,
			prefix,
			suffix,
		);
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

/**
 * Puts a `@ts-ignore` before each line of the code: a directive covers one line, and the lines cannot be
 * joined, as their breaks end `//` comments and statements.
 */
function ignoreEachLine(options: TemplateCodegenOptions, code: string) {
	return prepareForDirectives(options, code).replace(/(?<=^|\n)(?=[^\r\n])/g, `// @ts-ignore${newLine}`);
}

const commentRE = /\/\/.*|\/\*[^]*?\*\//g;

/**
 * Rewrites what keeps a directive before each line from covering the code:
 * - a template literal or a string that spans lines, as a line that starts inside one cannot get a directive.
 *   It is written again from its value on one line, which keeps its type;
 * - a block comment that spans lines, for the same reason. It is written on one line, and a line break follows
 *   it, as such a comment ends a statement like a line break does;
 * - `@ts-expect-error` in a comment, which becomes `@ts-ignore`: the code may not have the expected error
 *   when it is checked against other types, and an expectation that is not met is an error itself.
 */
function prepareForDirectives(options: TemplateCodegenOptions, text: string) {
	if (!/`|\\\r?\n|\/\*|@ts-expect-error/.test(text)) {
		return text;
	}

	const { typescript: ts } = options;
	const prefix = `({`;
	const suffix = `})`;
	const ast = getTypeScriptAST(ts, options.template, `${prefix}${text}${suffix}`);
	// the tokens that can contain what looks like a comment
	const tokens: TextRange<ts.LiteralLikeNode>[] = [];
	const visit = (node: ts.Node) => {
		if (
			node.kind === ts.SyntaxKind.StringLiteral
			|| node.kind === ts.SyntaxKind.RegularExpressionLiteral
			|| node.kind >= ts.SyntaxKind.FirstTemplateToken && node.kind <= ts.SyntaxKind.LastTemplateToken
		) {
			tokens.push(getStartEnd(ts, node as ts.LiteralLikeNode, ast));
		}
		else {
			ts.forEachChild(node, visit);
		}
	};
	visit(ast);

	const rewriteComments = (code: string) =>
		code.replace(
			commentRE,
			comment =>
				(comment.includes(newLine) ? comment.replace(/\r?\n/g, ' ') + newLine : comment)
					.replace(/@ts-expect-error/g, '@ts-ignore'),
		);
	let result = '';
	let offset = 0;
	for (const { node, start, end } of tokens.sort((a, b) => a.start - b.start)) {
		let token = ast.text.slice(start, end);
		if (token.includes(newLine) && !node.isUnterminated) {
			const value = JSON.stringify(node.text);
			token = node.kind === ts.SyntaxKind.StringLiteral
				? value
				// between the delimiters of the token: a backtick or `}`, and a backtick or `${`
				: token[0] + value.slice(1, -1).replace(/[`$]/g, '\\$&') + (token.endsWith('`') ? '`' : '${');
		}
		result += rewriteComments(ast.text.slice(offset, start)) + token;
		offset = end;
	}
	return (result + rewriteComments(ast.text.slice(offset))).slice(prefix.length, -suffix.length);
}
