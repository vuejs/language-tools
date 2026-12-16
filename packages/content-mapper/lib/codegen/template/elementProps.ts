import * as CompilerDOM from '@vue/compiler-dom';
import { camelize } from '@vue/shared';
import { navigationFeatures, scriptFeatures, semanticFeatures } from '../../mappings/features';
import { hyphenateAttr } from '../../names';
import { SpanMapFeature, SpanMapKind } from '../../protocol';
import { forEachPropStyleScopedClassReference } from '../../style/scopedClassReferences';
import { getDynamicArgExpression, getModelPropName, normalizeAttributeValue } from '../../template/elements';
import type { IRTemplate, VueCodeMarker } from '../../types';
import { names } from '../names';
import { Boundary, mapped, synthesizedIgnore, type TsCode } from '../tsCode';
import { asType, endOfLine, identifierRE, isTsLang, newLine } from '../writers';
import { generateCamelized } from '../writers/camelized';
import { generateStringLiteralKey } from '../writers/stringLiteralKey';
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
	// Receives the names of the props written here, as they are written, whose keys are camelized; `undefined` for names
	// that only the type of an expression knows (a dynamic argument, a `v-bind` object).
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
				yield* generateDynamicObjectProperty(options, ctx, prop.arg);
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
				const dataAttributes = node.tagType === CompilerDOM.ElementTypes.ELEMENT && attrsType
					&& mayHaveDataAttributes(options, prop.exp.loc.source)
					&& getDataAttributesType(options.vueCompilerOptions.dataAttributes);
				// TypeScript resolves a generic to its constraint on a property access, not on a call result; an object
				// literal in the expression takes its contextual type from the call
				const isBoxed = dataAttributes && !prop.exp.loc.source.includes('{');
				if (dataAttributes) {
					yield `${isBoxed ? `({ value: ` : ``}${names.withDataAttributes}(`;
				}
				yield* generatePropExp(
					options,
					ctx,
					prop,
					prop.exp,
				);
				if (dataAttributes) {
					yield `, ${asType(`[${dataAttributes}, ${attrsType}]`, options.scriptLang)})${isBoxed ? ` }).value` : ``}`;
				}
				yield boundary.end();
				yield `,${newLine}`;
			}
		}
	}

	function shouldSpreadProp(name: string) {
		// Spreading fallthrough attributes still checks their values against declared props.
		return name === 'style' || name === 'class'
			|| (isComponent && options.vueCompilerOptions.isDataAttribute(name));
	}
}

/**
 * Whether the object of a `v-bind` may have a name of `dataAttributes`: not an object literal that writes none and
 * spreads nothing, whose keys the editor then reads as the attributes of the element.
 */
function mayHaveDataAttributes(options: TemplateCodegenOptions, source: string) {
	return !source.trimStart().startsWith('{')
		|| source.includes('...')
		|| [...source.matchAll(/(['"`])(.*?)\1/gs)].some(match => options.vueCompilerOptions.isDataAttribute(match[2]!));
}

/**
 * The type of the names that the globs of `dataAttributes` match. A glob with more than `*` has no such type: it is
 * taken for any name, so that no object is reported for a key that the option may accept.
 */
function getDataAttributesType(globs: readonly string[]) {
	return globs.map(glob => /^[\w:.*-]+$/.test(glob) ? `\`${glob.replace(/\*+/g, '${string}')}\`` : 'string').join(
		' | ',
	);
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
		yield `'${hyphenated}'`;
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
			forms.set(
				hyphenated,
				`Record<'${hyphenated}', '${key}'${hyphenated === name ? `` : ` | 1`}> & Record<'${key}', '${hyphenated}'>`,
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
 * The ranges, at offsets of the expression at `start`, of the class names of a `:class` binding and the chars that
 * share their offsets. A class name there is a CSS class, not code to rename: the expression copy takes no rename, so
 * that a rename starts at the reference to the class.
 */
function getClassNameRanges(
	options: TemplateCodegenOptions,
	prop: CompilerDOM.DirectiveNode,
	start: number,
): (readonly [number, number])[] {
	return [...forEachPropStyleScopedClassReference(options.typescript, options.templateScope, prop)]
		.map(([className, offset]) => [offset - 1 - start, offset + className.length + 1 - start] as const)
		.sort((a, b) => a[0] - b[0]);
}
