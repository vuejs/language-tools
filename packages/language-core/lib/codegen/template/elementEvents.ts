import * as CompilerDOM from '@vue/compiler-dom';
import { camelize, capitalize, hyphenate } from '@vue/shared';
import type * as ts from 'typescript';
import { getUnwrappedExpression } from '../../parsers/utils';
import type { Code, VueCodeInformation } from '../../types';
import { codeFeatures } from '../codeFeatures';
import { names } from '../names';
import {
	endOfLine,
	generateSatisfies,
	generateTypedVar,
	getTypeScriptAST,
	identifierRE,
	isTsLang,
	newLine,
} from '../utils';
import { Boundary } from '../utils/boundary';
import { generateCamelized } from '../utils/camelized';
import { generateStringLiteral, toStringLiteral } from '../utils/stringLiteral';
import type { TemplateCodegenContext } from './context';
import { getModelPropName } from './elementProps';
import type { TemplateCodegenOptions } from './index';
import { generateInterpolation, getOpeningParenthesis } from './interpolation';

export function* generateElementEvents(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.ElementNode,
	componentOriginalVar: string,
	getCtxVar: () => string,
	getPropsVar: () => string,
): Generator<Code> {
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
			options.vueCompilerOptions.strictVModel
			&& prop.type === CompilerDOM.NodeTypes.DIRECTIVE
			&& prop.name === 'model'
			&& !prop.arg
		) {
			const { prop: propName, writeBack } = getModelPropName(node, options.vueCompilerOptions);
			// a tag mapped to another prop, like a custom element, has `v-model` write back from that prop
			// as the runtime directives of native elements do, not from an `update:modelValue` event
			if (writeBack) {
				writeBacks.push({ prop, propName: propName! });
				continue;
			}
		}
		if (
			prop.type === CompilerDOM.NodeTypes.DIRECTIVE
			&& (
				prop.name === 'on'
					&& (prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION && prop.arg.isStatic)
				|| options.vueCompilerOptions.strictVModel
					&& prop.name === 'model'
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
	// in TS, the types of vnode hooks do not come from the emits, and an unused variable is an error with `noUnusedLocals`
	const usesEmits = !isTsLang(options.scriptLang)
		|| Object.values(definitions).some(({ emitPrefix }) => emitPrefix !== 'vnode-');
	if (usesEmits) {
		yield* generateTypedVar('let', emitsVar, options.scriptLang, function*() {
			yield `${names.ResolveEmits}<typeof ${componentOriginalVar}, typeof ${getCtxVar()}.emit>`;
		});
	}

	for (const { propPrefix, emitPrefix, propName, emitName, items } of Object.values(definitions)) {
		const eventVar = ctx.getInternalVariable();
		const handlersType = emitPrefix === 'vnode-'
			? getVNodePropsType(options)
			: `Partial<${names.ResolveEvent}<typeof ${getPropsVar()}, typeof ${emitsVar}, ${
				[propName, emitName, camelize(emitName), hyphenate(emitName)].map(toStringLiteral).join(', ')
			}>>`;
		const eventType = `${
			options.vueCompilerOptions.checkUnknownEvents ? '' : 'Record<string, unknown> & '
		}${handlersType}`;
		if (isTsLang(options.scriptLang)) {
			yield `const ${eventVar}: ${eventType} = {${newLine}`;
		}
		else {
			yield `/** @type {${eventType}} */${newLine}const ${eventVar} = {${newLine}`;
		}
		for (const { prop, source, offset } of items) {
			const argsType = `${names.EventArgs}<${eventType}, ${toStringLiteral(propName)}>`;
			if (prop.name === 'on') {
				if (usesEmits) {
					yield `/** @type {typeof ${emitsVar}.`;
					yield* generateEventArg(options, source, offset!, emitPrefix.slice(0, -1), codeFeatures.navigation);
					yield `} */${newLine}`;
				}
				// in JS, the JSDoc above types the property, and fails to parse for a non-identifier name
				const emitArgName = getEventArgName(source, emitPrefix.slice(0, -1));
				yield* generateEventArg(options, source, offset!, propPrefix.slice(0, -1));
				yield `: `;
				yield* generateEventExpression(
					options,
					ctx,
					prop,
					isTsLang(options.scriptLang)
						? argsType
						: identifierRE.test(emitArgName)
						? `${names.EventArgs}<typeof ${emitsVar}, ${toStringLiteral(emitArgName)}>`
						: `any[]`,
				);
			}
			else {
				const boundary = yield* Boundary.start(
					'template',
					offset ?? prop.loc.start.offset,
					prop.arg?.loc.end.offset ?? prop.loc.start.offset + 'v-model'.length,
					codeFeatures.verification,
				);
				yield toStringLiteral(propName);
				yield boundary.end();
				yield ': ';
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
): Generator<Code> {
	const type = getVNodePropsType(options);
	const name = arg.loc.source.slice('vue:'.length);
	const hook = [
		`{ `,
		...generateEventArg(options, name, arg.loc.start.offset + 'vue:'.length, 'onVnode'),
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

export function* generateEventArg(
	options: TemplateCodegenOptions,
	name: string,
	start: number,
	directive = 'on',
	features?: VueCodeInformation,
): Generator<Code> {
	features ??= {
		...codeFeatures.semanticWithoutHighlight,
		...codeFeatures.navigationWithoutRename,
		...options.vueCompilerOptions.checkUnknownEvents
			? codeFeatures.verification
			: codeFeatures.doNotReportExcessProperties,
	};

	if (directive.length) {
		name = capitalize(name);
	}
	const boundary = yield* Boundary.start('template', start, start + name.length, features);
	if (identifierRE.test(camelize(name))) {
		yield directive;
		yield* generateCamelized(name, 'template', start, boundary.features);
	}
	else {
		yield* generateStringLiteral([
			directive,
			...generateCamelized(name, 'template', start, boundary.features),
		]);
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
): Generator<Code> {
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
): Generator<Code> {
	if (prop.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
		const ast = getTypeScriptAST(options.typescript, options.template, prop.exp.content);
		const isCompound = isCompoundExpression(options.typescript, ast);
		const interpolation = generateInterpolation(
			options,
			ctx,
			options.template,
			codeFeatures.all,
			prop.exp.content,
			prop.exp.loc.start.offset,
			isCompound ? `` : `(`,
			isCompound ? `` : `)`,
		);

		if (isCompound) {
			const scope = ctx.scope();
			scope.declare('$event');

			const codes = [...interpolation];

			yield* generateEventParameter(options, argsType);
			// consume $event to avoid TS6133 when the expression doesn't use it
			yield `void $event${endOfLine}`;

			yield* ctx.generateConditionGuards();

			if (isSingleExpression(options.typescript, ast)) {
				yield `return `;
				yield getOpeningParenthesis(options.typescript, options.template, prop.exp.content);
				yield* codes;
				yield `)`;
			}
			else {
				yield* codes;
			}
			yield endOfLine;
			yield* scope.end();
			yield `}`;

			ctx.inlayHints.push({
				blockName: 'template',
				offset: prop.exp.loc.start.offset,
				setting: 'vue.inlayHints.inlineHandlerLeading',
				label: '$event =>',
				paddingRight: true,
				tooltip: [
					'`$event` is a hidden parameter, you can use it in this callback.',
					'To hide this hint, set `vue.inlayHints.inlineHandlerLeading` to `false` in IDE settings.',
					'[More info](https://github.com/vuejs/language-tools/issues/2445#issuecomment-1444771420)',
				].join('\n\n'),
			});
		}
		else {
			yield* interpolation;
		}
	}
	else {
		yield `() => {}`;
	}
}

export function* generateModelEventExpression(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	prop: CompilerDOM.DirectiveNode,
	argsType: string,
): Generator<Code> {
	if (prop.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
		const codes = [...generateInterpolation(
			options,
			ctx,
			options.template,
			codeFeatures.verification,
			prop.exp.content,
			prop.exp.loc.start.offset,
			undefined,
			undefined,
			true,
		)];
		yield* generateEventParameter(options, argsType);
		yield* ctx.generateConditionGuards();
		const boundary = yield* Boundary.start(
			'template',
			prop.exp.loc.start.offset,
			prop.exp.loc.end.offset,
			codeFeatures.verification,
		);
		yield `(`;
		yield* codes;
		yield `)`;
		yield boundary.end();
		yield ` = $event${endOfLine}`;
		yield `}`;
	}
	else {
		yield `() => {}`;
	}
}

export function isCompoundExpression(ts: typeof import('typescript'), ast: ts.SourceFile) {
	if (ast.statements.length === 0) {
		return true;
	}
	if (ast.statements.length === 1 && ast.text[ast.endOfFileToken.pos - 1] !== ';') {
		const statement = ast.statements[0]!;
		if (ts.isExpressionStatement(statement)) {
			const node = getUnwrappedExpression(ts, statement.expression);
			if (
				ts.isArrowFunction(node)
				|| ts.isIdentifier(node)
				|| ts.isElementAccessExpression(node)
				|| ts.isPropertyAccessExpression(node)
			) {
				return false;
			}
		}
		else if (ts.isFunctionDeclaration(statement)) {
			return false;
		}
	}
	return true;
}

function isSingleExpression(ts: typeof import('typescript'), ast: ts.SourceFile) {
	if (ast.statements.length === 1 && ast.text[ast.endOfFileToken.pos - 1] !== ';') {
		const statement = ast.statements[0]!;
		if (ts.isExpressionStatement(statement)) {
			return true;
		}
	}
	return false;
}
