import * as CompilerDOM from '@vue/compiler-dom';
import { camelize } from '@vue/shared';
import { navigationFeatures, scriptFeatures, semanticFeatures } from '../../mappings/features';
import { hyphenateAttr } from '../../names';
import { SpanMapKind } from '../../protocol';
import { forEachPropStyleScopedClassReference } from '../../style/scopedClassReferences';
import { getDynamicArgExpression, getModelPropName, normalizeAttributeValue } from '../../template/elements';
import type { IRTemplate, VueCodeMarker } from '../../types';
import { names } from '../names';
import { Boundary, mapped, type TsCode } from '../tsCode';
import { asType, identifierRE, newLine } from '../writers';
import { generateCamelized } from '../writers/camelized';
import { generateUnicode } from '../writers/unicode';
import type { TemplateCodegenContext } from './context';
import { generateModifiers } from './elementDirectives';
import { generateEventArg, generateEventExpression, getEventArgName, getModelListenerKey } from './elementEvents';
import type { TemplateCodegenOptions } from './index';
import { generateIdentifier, generateInterpolation } from './interpolation';
import { generateDynamicObjectProperty, generateObjectProperty } from './objectProperty';

/** An expression whose code is generated after the element, where it takes no type from it: its code and offset. */
export interface FailedPropExpressions {
	code: string;
	offset: number;
	prefix: string;
	suffix: string;
}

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
	// Receives the keys of the props written here, as they are emitted; `undefined` for keys that only the type of an
	// expression knows (a dynamic argument, a `v-bind` object).
	writtenNames?: (string | undefined)[],
): Generator<TsCode> {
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
				if (!isComponent) {
					yield `...{ `;
					yield* generateEventArg(prop.arg.loc.source, options.template, prop.arg.loc.start.offset);
					yield `: `;
					yield* generateEventExpression(
						options,
						ctx,
						prop,
						attrsType
							? `${names.EventArgs}<${attrsType}, '${getEventArgName(prop.arg.loc.source)}'>`
							: `any[]`,
					);
					yield `},`;
				}
				else {
					writtenNames?.push(camelize('on-' + prop.arg.loc.source));
					yield `...{ '${camelize('on-' + prop.arg.loc.source)}': ${asType('any', options.scriptLang)} },`;
				}
				yield newLine;
			}
			else if (
				prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
				&& prop.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
				&& !prop.arg.isStatic
			) {
				failedPropExps?.push({
					code: `[${getDynamicArgExpression(prop.arg)}]`,
					offset: prop.arg.loc.start.offset,
					prefix: `(`,
					suffix: `)`,
				});
				failedPropExps?.push({
					code: prop.exp.loc.source,
					offset: prop.exp.loc.start.offset,
					prefix: `() => {`,
					suffix: `}`,
				});
			}
			else if (
				!prop.arg
				&& prop.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
			) {
				failedPropExps?.push({
					code: prop.exp.loc.source,
					offset: prop.exp.loc.start.offset,
					prefix: `(`,
					suffix: `)`,
				});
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
				yield `...{ '${key}': ${asType('any', options.scriptLang)} },${newLine}`;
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
				propName = getModelPropName(node, options.vueCompilerOptions);
			}

			if (
				propName === undefined
				|| (!isComponent && options.vueCompilerOptions.isDataAttribute(propName))
			) {
				if (prop.exp && prop.exp.constType !== CompilerDOM.ConstantTypes.CAN_STRINGIFY) {
					failedPropExps?.push({
						code: prop.exp.loc.source,
						offset: prop.exp.loc.start.offset,
						prefix: `(`,
						suffix: `)`,
					});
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
			// a DOM property written in kebab-case with `.camel` is named by the source, camelized
			const shouldCamelizeDomProp = isDom
				&& !!staticArg
				&& staticArg.loc.source !== propName
				&& camelize(staticArg.loc.source) === propName;
			const shouldCamelize = shouldCamelizeDomProp || getShouldCamelize(options, node, prop, propName);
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
			{
				const key = shouldCamelizeDomProp && staticArg ? staticArg.loc.source : propName;
				writtenNames?.push(
					prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION && !prop.arg.isStatic
						? undefined
						: prop.arg && shouldCamelize
						? camelize(key)
						: key,
				);
			}
			if (prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION && !prop.arg.isStatic) {
				yield* generateDynamicObjectProperty(options, ctx, prop.arg, features);
			}
			else if (prop.arg) {
				// the key of a same-name shorthand maps to the name its value maps to
				const isShorthandName = prop.exp?.loc.start.offset === prop.arg.loc.start.offset
					&& propName === prop.arg.loc.source
					&& identifierRE.test(propName);
				yield* generateObjectProperty(
					options,
					shouldCamelizeDomProp && staticArg ? staticArg.loc.source : propName,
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
				const propertyName = prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
					? !prop.arg.isStatic
						? `[${names.tryAsConstant}(\`\${${prop.arg.content}}Modifiers\`)]`
						: camelize(propName) + `Modifiers`
					: `modelModifiers`;
				// the vnode props carry the modifiers whether or not the component declares them: a spread property takes
				// no excess property check, while the modifiers of a declared one are still checked against its type
				yield `...{ `;
				yield* generateModifiers(options, prop, propertyName);
				yield `},${newLine}`;
			}
		}
		else if (prop.type === CompilerDOM.NodeTypes.ATTRIBUTE) {
			if (!isComponent && options.vueCompilerOptions.isDataAttribute(prop.name)) {
				continue;
			}

			const shouldSpread = shouldSpreadProp(prop.name);
			const shouldCamelize = getShouldCamelize(options, node, prop, prop.name);
			writtenNames?.push(shouldCamelize ? camelize(prop.name) : prop.name);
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
			const prefix = options.template.content.slice(prop.loc.start.offset, prop.loc.start.offset + 1);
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
				yield* generateAttrValue(options.template, prop.value, { features: scriptFeatures & ~navigationFeatures });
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
				failedPropExps?.push({
					code: prop.exp.loc.source,
					offset: prop.exp.loc.start.offset,
					prefix: `(`,
					suffix: `)`,
				});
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
				yield* generatePropExp(
					options,
					ctx,
					prop,
					prop.exp,
				);
				yield boundary.end();
				yield `,${newLine}`;
			}
		}
	}

	function shouldSpreadProp(name: string) {
		// Spreading fallthrough attributes still checks their values against declared props.
		return name === 'style' || name === 'class'
			|| (isComponent
				&& (options.vueCompilerOptions.isHtmlAttribute(name) || options.vueCompilerOptions.isDataAttribute(name)));
	}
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
			exp.loc.source,
			exp.loc.start.offset,
			`(`,
			`)`,
			[],
			getClassNameRanges(options, prop, exp.loc.start.offset),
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
	}
}

function* generateAttrValue(
	template: IRTemplate,
	node: CompilerDOM.TextNode,
	features: VueCodeMarker,
): Generator<TsCode> {
	const quote = node.loc.source.startsWith("'") ? "'" : '"';
	const [content, offset] = normalizeAttributeValue(node);
	yield quote;
	yield* generateUnicode(content, template, offset, features);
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

function getPropsCodeFeatures(): VueCodeMarker {
	return { features: semanticFeatures | navigationFeatures };
}

/**
 * The ranges, at offsets of the expression at `start`, of the class names of a `:class` binding and the chars that
 * share their offsets. A class name there is a CSS class, not code to rename: the expression copy takes no rename, so
 * that a rename starts at the reference to the class.
 */
function getClassNameRanges(
	options: TemplateCodegenOptions,
	prop: CompilerDOM.DirectiveNode,
	start: number,
): (readonly [number, number])[] {
	return [...forEachPropStyleScopedClassReference(options.typescript, options.template, prop)]
		.map(([className, offset]) => [offset - 1 - start, offset + className.length + 1 - start] as const)
		.sort((a, b) => a[0] - b[0]);
}
