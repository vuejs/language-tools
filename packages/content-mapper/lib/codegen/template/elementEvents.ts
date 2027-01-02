import * as CompilerDOM from '@vue/compiler-dom';
import { camelize, capitalize, hyphenate } from '@vue/shared';
import { completionFeatures, navigationFeatures, scriptFeatures, semanticFeatures } from '../../mappings/features.js';
import { SpanMapFeature } from '../../protocol.js';
import { getModelPropName } from '../../template/elements.js';
import { isHandlerBody } from '../../template/templateExpressions.js';
import type { PieceSource, VueCodeMarker, VueCompilerOptions } from '../../types.js';
import { names } from '../names.js';
import { Boundary, synthesizedIgnore, type TsCode, type TsPiece } from '../tsCode.js';
import { generateCamelized } from '../writers/camelized.js';
import { endOfLine, generateSatisfies, generateTypedVar, identifierRE, isTsLang, newLine } from '../writers/index.js';
import { generateStringLiteral, toStringLiteral } from '../writers/stringLiteral.js';
import type { TemplateCodegenContext } from './context.js';
import type { TemplateCodegenOptions } from './index.js';
import { generateInterpolation } from './interpolation.js';

const definitionOnly: VueCodeMarker = { features: SpanMapFeature.Definition };
// The name of the key is `onFoo`, where the template writes `foo`.
const listenerKey: VueCodeMarker = {
	features: (semanticFeatures | navigationFeatures) & ~(SpanMapFeature.Definition | SpanMapFeature.Rename),
};

/**
 * The key of the update listener that `v-model` passes, as a prop of the tag; none for a tag mapped to another prop,
 * like a custom element, which has `v-model` write back from that prop as the runtime directives of native elements
 * do, not from an `update:modelValue` event, and none for a dynamic argument.
 */
export function getModelListenerKey(
	node: CompilerDOM.ElementNode,
	prop: CompilerDOM.DirectiveNode,
	vueCompilerOptions: VueCompilerOptions,
): string | undefined {
	if (!prop.arg) {
		const propName = getModelPropName(node, vueCompilerOptions);
		if (propName !== undefined && propName !== 'modelValue') {
			return;
		}
	}
	else if (prop.arg.type !== CompilerDOM.NodeTypes.SIMPLE_EXPRESSION || !prop.arg.isStatic) {
		return;
	}
	return camelize('onUpdate:' + (prop.arg?.loc.source ?? 'model-value'));
}

export function* generateElementEvents(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.ElementNode,
	componentOriginalVar: string,
	getCtxVar: () => string,
	getPropsVar: () => string,
): Generator<TsCode> {
	const definitions: Record<string, {
		propPrefix: string;
		emitPrefix: string;
		propName: string;
		emitName: string;
		items: {
			prop: CompilerDOM.DirectiveNode;
			source: string;
			offset: number | undefined;
		}[];
	}> = {};
	const writeBacks: { prop: CompilerDOM.DirectiveNode; propName: string }[] = [];

	for (const prop of node.props) {
		if (
			prop.type === CompilerDOM.NodeTypes.DIRECTIVE && prop.name === 'model' && !prop.arg
			&& getModelListenerKey(node, prop, options.vueCompilerOptions) === undefined
		) {
			writeBacks.push({ prop, propName: getModelPropName(node, options.vueCompilerOptions)! });
			continue;
		}
		if (
			prop.type === CompilerDOM.NodeTypes.DIRECTIVE
			&& (
				prop.name === 'on'
					&& (prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION && prop.arg.isStatic)
				|| prop.name === 'model'
					&& (!prop.arg || prop.arg.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION && prop.arg.isStatic)
			)
		) {
			let source = prop.arg?.loc.source ?? 'model-value';
			let offset = prop.arg?.loc.start.offset;
			let propPrefix = 'on-';
			let emitPrefix = '';
			if (prop.name === 'model') {
				propPrefix = 'onUpdate:';
				emitPrefix = 'update:';
			}
			else if (source.startsWith('vue:')) {
				source = source.slice('vue:'.length);
				offset = offset! + 'vue:'.length;
				propPrefix = 'onVnode-';
				emitPrefix = 'vnode-';
			}
			const propName = camelize(propPrefix + source);
			const emitName = emitPrefix + source;
			const key = [
				prop.name,
				propName,
				...prop.modifiers.map(modifier => modifier.content),
			].join('+');

			definitions[key] ??= {
				propPrefix,
				emitPrefix,
				propName,
				emitName,
				items: [],
			};
			definitions[key].items.push({
				prop,
				source,
				offset,
			});
		}
	}

	for (const { prop, propName } of writeBacks) {
		const writeBackVar = ctx.getInternalVariable();
		yield `const ${writeBackVar} = `;
		yield* generateModelEventExpression(
			options,
			ctx,
			prop,
			`[${names.ModelWriteBack}<typeof ${getPropsVar()}, ${toStringLiteral(propName)}>]`,
		);
		yield endOfLine;
		yield `void ${writeBackVar}${endOfLine}`;
	}

	if (!Object.keys(definitions).length) {
		return;
	}

	const emitsVar = ctx.getInternalVariable();
	const declaredVar = ctx.getInternalVariable();
	// the types of vnode hooks do not come from the emits
	if (Object.values(definitions).some(({ emitPrefix }) => emitPrefix !== 'vnode-')) {
		yield* generateTypedVar('let', emitsVar, options.scriptLang, function*() {
			yield `${names.ResolveEmits}<typeof ${componentOriginalVar}, typeof ${getCtxVar()}.emit>`;
		});
		yield* generateTypedVar('let', declaredVar, options.scriptLang, function*() {
			yield `${names.DeclaredEmits}<typeof ${componentOriginalVar}, typeof ${emitsVar}>`;
		});
	}

	for (const definition of Object.values(definitions)) {
		const { propPrefix, emitPrefix, propName, emitName, items } = definition;
		const isVNodeHook = emitPrefix === 'vnode-';
		for (const { prop, source, offset } of items) {
			if (prop.name === 'on' && !isVNodeHook) {
				yield* generateEventLink(options, declaredVar, getPropsVar(), definition, source, offset!);
			}
		}
		const eventVar = ctx.getInternalVariable();
		const eventType = isVNodeHook
			? getVNodePropsType(options)
			: `Partial<${names.ResolveEvent}<typeof ${getPropsVar()}, typeof ${emitsVar}, ${names.Attrs}<typeof ${componentOriginalVar}>, ${
				[propName, emitName, camelize(emitName), hyphenate(emitName)].map(toStringLiteral).join(', ')
			}>>`;
		if (isTsLang(options.scriptLang)) {
			yield `const ${eventVar}: ${eventType} = {${newLine}`;
		}
		else {
			yield `/** @type {${eventType}} */${newLine}const ${eventVar} = {${newLine}`;
		}
		for (const { prop, source, offset } of items) {
			const argsType = `${names.EventArgs}<${eventType}, ${toStringLiteral(propName)}>`;
			if (prop.name === 'on') {
				if (!isTsLang(options.scriptLang) && !isVNodeHook) {
					// types the property, and fails to parse for a non-identifier name
					yield `/** @type {typeof ${emitsVar}.events.`;
					const ignore = yield* Boundary.start(options.template, 0, 0, synthesizedIgnore);
					yield* generateEventArg(source, options.template, offset!, emitPrefix.slice(0, -1), { features: 0 });
					yield ignore.end();
					yield `} */${newLine}`;
				}
				const emitArgName = getEventArgName(source, emitPrefix.slice(0, -1));
				yield* generateEventArg(
					source,
					options.template,
					offset!,
					propPrefix.slice(0, -1),
					isVNodeHook ? undefined : listenerKey,
				);
				yield `: `;
				yield* generateEventExpression(
					options,
					ctx,
					prop,
					isTsLang(options.scriptLang) || isVNodeHook
						? argsType
						: identifierRE.test(emitArgName)
						? `${names.EventArgs}<typeof ${emitsVar}.events, ${toStringLiteral(emitArgName)}>`
						: `any[]`,
				);
			}
			else {
				// the key of the update listener is reported on `v-model` or its argument: a component without the
				// listener's prop or event rejects it
				const boundary = yield* Boundary.start(
					options.template,
					offset ?? prop.loc.start.offset,
					prop.arg?.loc.end.offset ?? prop.loc.start.offset + 'v-model'.length,
					{ features: 0 },
				);
				yield toStringLiteral(propName);
				yield boundary.end();
				yield `: `;
				yield* generateModelEventExpression(options, ctx, prop, argsType);
			}
			yield `,${newLine}`;
		}
		yield `}${endOfLine}`;
		yield `void ${eventVar}${endOfLine}`;
	}
}

/**
 * The type with the hooks of a vnode, which `@vue:mounted` listens to. Vue calls them for any element and component, also
 * for those whose attributes or props do not list them: a native element, a functional component.
 */
function getVNodePropsType(options: TemplateCodegenOptions) {
	return `import('${options.vueCompilerOptions.lib}').VNodeProps`;
}

/** The listener of a `@vue:mounted` on a native element. */
export function* generateVNodeHook(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	prop: CompilerDOM.DirectiveNode,
	arg: CompilerDOM.SimpleExpressionNode,
): Generator<TsCode> {
	const type = getVNodePropsType(options);
	const name = arg.loc.source.slice('vue:'.length);
	const hook = [
		`{ `,
		...generateEventArg(name, options.template, arg.loc.start.offset + 'vue:'.length, 'onVnode'),
		`: `,
		...generateEventExpression(
			options,
			ctx,
			prop,
			`${names.EventArgs}<${type}, ${toStringLiteral(getEventArgName(name, 'onVnode'))}>`,
		),
		` }`,
	];
	yield* generateSatisfies(hook, type, options.scriptLang);
}

/**
 * Links a listener to where the component declares it, by each name that Vue matches it to: the event `fooBar` or
 * `foo-bar`, or the prop `onFooBar`. The property that the listener is checked as is none of them when its type renames
 * the event to `onFooBar`, as TypeScript links no declaration to a renamed property of a mapped type; so that property
 * does not answer a definition itself. TypeScript does not check the type of a JSDoc on an expression statement: a name
 * that the component does not declare is no error.
 */
function* generateEventLink(
	{ template }: TemplateCodegenOptions,
	declaredVar: string,
	propsVar: string,
	{ propPrefix, emitPrefix, emitName }: { propPrefix: string; emitPrefix: string; emitName: string },
	source: string,
	offset: number,
): Generator<TsCode> {
	const camelized = camelize(emitName);
	const quotedNames = new Set([hyphenate(emitName)]);
	yield `/** @type {`;
	if (identifierRE.test(camelized)) {
		yield `typeof ${declaredVar}.`;
		yield* generateEventArg(source, template, offset, emitPrefix.slice(0, -1), { features: navigationFeatures });
		yield ` | typeof ${propsVar}.`;
		yield* generateEventArg(source, template, offset, propPrefix.slice(0, -1), definitionOnly);
	}
	else {
		// `update:modelValue`
		quotedNames.add(camelized);
	}
	// The name of a property that does not exist is a mere string here, which TypeScript gives every equal string of the
	// project as a reference of.
	for (const name of quotedNames) {
		yield ` | (typeof ${declaredVar})[`;
		const link = yield* Boundary.start(template, offset, offset + source.length, definitionOnly);
		yield toStringLiteral(name);
		yield link.end();
		yield `]`;
	}
	yield `} */${newLine}${declaredVar}${endOfLine}`;
}

export function* generateEventArg(
	name: string,
	source: PieceSource,
	start: number,
	directive = 'on',
	features?: VueCodeMarker,
): Generator<TsCode> {
	features ??= { features: semanticFeatures | navigationFeatures };

	if (directive.length) {
		name = capitalize(name);
	}
	const boundary = yield* Boundary.start(source, start, start + name.length, features);
	if (identifierRE.test(camelize(name))) {
		yield directive;
		yield* generateCamelized(name, source, start);
		yield boundary.end();
	}
	else {
		yield* generateStringLiteral([directive, ...generateCamelized(name, source, start)]);
		yield boundary.end();
	}
}

export function getEventArgName(name: string, directive = 'on') {
	if (directive.length) {
		name = capitalize(name);
	}
	return directive + name.split('-').map((part, i) => i ? capitalize(part) : part).join('');
}

function* generateEventParameter(
	options: TemplateCodegenOptions,
	argsType: string,
): Generator<TsCode> {
	if (isTsLang(options.scriptLang)) {
		yield `(...[$event]: ${argsType}) => {${newLine}`;
	}
	else {
		yield `(/** @type {${argsType}} */ ...[$event]) => {${newLine}`;
	}
}

export function* generateEventExpression(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	prop: CompilerDOM.DirectiveNode,
	argsType: string,
): Generator<TsCode> {
	if (prop.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
		const form = options.facts.handlerForms.get(prop)!;
		const isCompound = isHandlerBody(form);
		// the code of a single expression returns
		const returns = form === 'expression';
		const interpolation = generateInterpolation(
			options,
			ctx,
			options.template,
			{ features: scriptFeatures },
			prop.exp.content,
			prop.exp.loc.start.offset,
			returns ? `return (` : isCompound ? `` : `(`,
			returns ? `)${endOfLine}` : isCompound ? endOfLine : `)`,
		);

		if (isCompound) {
			ctx.enterBlockScope(prop);

			const codes = [...interpolation];

			yield* generateEventParameter(options, argsType);
			// consume $event to avoid TS6133 when the expression doesn't use it
			yield `void $event${endOfLine}`;

			yield* ctx.generateConditionGuards();
			yield* ctx.exitBlockScope();
			yield* codes;
			yield `}`;
		}
		else {
			const codes = [...interpolation];
			const completion = form === 'path'
				? [...generateEventPathCompletion(options, ctx, prop.exp, codes, argsType)]
				: [];
			yield* completion.length ? [`(`, ...completion, `, `, ...codes, `)`] : codes;
		}
	}
	else {
		yield `() => {}`;
	}
}

/**
 * To Vue a handler that is a path like `$event.target` is a path to a function, and there is no `$event` that it could
 * start with, which its code `codes` reports. But this is also how `$event.target.focus()` starts while it is typed,
 * which has the `$event`: a copy of the code that has it too completes the path, and does nothing else.
 */
function* generateEventPathCompletion(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	{ content, loc }: CompilerDOM.SimpleExpressionNode,
	codes: readonly TsPiece[],
	argsType: string,
): Generator<TsCode> {
	const { references, isBroken } = ctx.getExpression(options.template, loc.start.offset, content);
	if (
		isBroken
		|| options.setupBindings.has('$event')
		|| !references.some(({ name, local }) => name === '$event' && !local)
	) {
		return;
	}
	const ignore = yield* Boundary.start(options.template, 0, 0, synthesizedIgnore);
	yield `void (`;
	yield* generateEventParameter(options, argsType);
	yield `((${names.ctx}) => `;
	for (const code of codes.flatMap(ctx.fillMissingNames)) {
		if (typeof code === 'string') {
			yield code;
			continue;
		}
		const { data } = code;
		const features = data && 'features' in data ? data.features & completionFeatures : 0;
		yield features ? { ...code, data: { ...data, features } } : code.text ?? ``;
	}
	yield `)({ ...${names.ctx}, $event })${endOfLine}`;
	yield `})`;
	yield ignore.end();
}

export function* generateModelEventExpression(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	prop: CompilerDOM.DirectiveNode,
	argsType: string,
	castNumber = prop.modifiers.some(modifier => modifier.content === 'number'),
): Generator<TsCode> {
	if (prop.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
		const codes = [...generateInterpolation(
			options,
			ctx,
			options.template,
			{ features: 0 },
			prop.exp.content,
			prop.exp.loc.start.offset,
		)];
		yield* generateEventParameter(options, argsType);
		yield* ctx.generateConditionGuards();
		const boundary = yield* Boundary.start(
			options.template,
			prop.exp.loc.start.offset,
			prop.exp.loc.end.offset,
			{ features: 0 },
		);
		yield `(`;
		yield* codes;
		yield `)`;
		yield boundary.end();
		// Vue writes back what its `.number` modifier makes of the value (`.trim` keeps the type)
		yield castNumber
			? ` = ${names.looseToNumber}($event)${endOfLine}`
			: ` = $event${endOfLine}`;
		yield `}`;
	}
	else {
		yield `() => {}`;
	}
}
