import * as CompilerDOM from '@vue/compiler-dom';
import type * as ts from 'typescript';
import type { Code } from '../../types';
import { collectBindingNames, collectObjectBindings } from '../../utils/collectBindings';
import { codeFeatures } from '../codeFeatures';
import { names } from '../names';
import { asType, endOfLine, getTypeScriptAST, isTsLang, newLine } from '../utils';
import { Boundary } from '../utils/boundary';
import { generateEscaped } from '../utils/escaped';
import type { TemplateCodegenContext } from './context';
import type { TemplateCodegenOptions } from './index';
import { generateInterpolation } from './interpolation';
import { generateDynamicObjectProperty, generateObjectProperty } from './objectProperty';
import { generateTemplateChild } from './templateChild';

export function* generateVSlot(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.ElementNode,
	slotDir: CompilerDOM.DirectiveNode | undefined,
	component: TemplateCodegenContext['components'][number],
): Generator<Code> {
	const ctxVar = component.getCtxVar();
	const slotVar = ctx.getInternalVariable();
	if (slotDir) {
		yield `{${newLine}`;
		yield `const { `;
		if (slotDir.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION && slotDir.arg.content) {
			if (slotDir.arg.isStatic) {
				yield* generateObjectProperty(
					slotDir.arg.content,
					slotDir.arg.loc.start.offset,
					codeFeatures.withoutHighlightAndCompletion,
				);
			}
			else {
				yield* generateDynamicObjectProperty(options, ctx, slotDir.arg, codeFeatures.all, true);
			}
		}
		else {
			const boundary = yield* Boundary.start(
				'template',
				slotDir.loc.start.offset,
				slotDir.loc.start.offset + (slotDir.rawName?.length ?? 0),
				codeFeatures.withoutHighlightAndCompletion,
			);
			yield `default`;
			yield boundary.end();
		}
	}
	else {
		yield `const { `;
		// #932: reference for implicit default slot
		const boundary = yield* Boundary.start(
			'template',
			node.loc.start.offset,
			node.loc.end.offset,
			codeFeatures.navigation,
		);
		yield `default`;
		yield boundary.end();
	}
	yield `: ${slotVar} } = ${names.nonNull}(${ctxVar}.slots)${endOfLine}`;

	const scope = ctx.scope();
	if (slotDir?.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
		const slotAst = getTypeScriptAST(options.typescript, options.template, `(${slotDir.exp.content}) => {}`);
		const isTyped = yield* generateSlotParameters(options, ctx, slotAst, slotDir.exp, slotVar);
		scope.declare(...collectBindingNames(options.typescript, slotAst));
		if (!isTyped) {
			const { arg } = slotDir;
			scope.slotProps = collectObjectBindings(options.typescript, slotAst);
			scope.selfSlots = component.getSelfSlots(
				arg?.type !== CompilerDOM.NodeTypes.SIMPLE_EXPRESSION ? 'default' : arg.isStatic ? arg.content : undefined,
			);
		}
	}
	for (const child of node.children) {
		yield* generateTemplateChild(options, ctx, child);
	}
	yield* scope.end();

	if (slotDir) {
		yield `}${newLine}`;
		// The names are completed in a string, where TypeScript writes them as they are, whatever characters they have.
		const prefix = /^(?:#|v-slot:)/.exec(slotDir.loc.source)?.[0];
		const { arg } = slotDir;
		const name = arg?.type !== CompilerDOM.NodeTypes.SIMPLE_EXPRESSION ? '' : arg.isStatic ? arg.content : undefined;
		if (prefix && name !== undefined) {
			yield `/** @type {NonNullable<typeof ${ctxVar}['slots']>['`;
			// also the `/`, which would end the comment behind a `*`
			yield* generateEscaped(
				name,
				'template',
				slotDir.loc.start.offset + prefix.length,
				codeFeatures.completion,
				/(['\\/])/,
			);
			yield `']} */${endOfLine}`;
		}
	}
}

/** Returns whether the parameters have the types that they are written with. */
function* generateSlotParameters(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	ast: ts.SourceFile,
	exp: CompilerDOM.SimpleExpressionNode,
	slotVar: string,
): Generator<Code, boolean> {
	const { typescript: ts } = options;
	const statement = ast.statements[0];
	if (!statement || !ts.isExpressionStatement(statement) || !ts.isArrowFunction(statement.expression)) {
		return false;
	}

	const { expression } = statement;
	const startOffset = exp.loc.start.offset - 1;
	const types: ([number, number] | null)[] = [];
	const omit: [number, number][] = [[0, `(`.length]];
	for (const { name, type } of expression.parameters) {
		if (type) {
			types.push([name.end, type.end]);
			omit.push([name.end, type.end]);
		}
		else {
			types.push(null);
		}
	}
	omit.push([ast.text.length - `) => {}`.length, ast.text.length]);

	// Types for all the parameters say what they are. The slot is only checked against them: read from it, the type of a
	// parameter would depend on the slot, whose type may depend on the parameter where a component renders itself.
	const declarationVar = types.length && types.every(type => type) ? ctx.getInternalVariable() : undefined;
	if (declarationVar) {
		yield `const ${declarationVar} = `;
		yield* generateDeclaration();
		yield endOfLine;
	}

	yield `const [`;
	yield* generateInterpolation(
		options,
		ctx,
		options.template,
		codeFeatures.all,
		ast.text,
		startOffset,
		undefined,
		undefined,
		undefined,
		omit,
	);
	yield `] = `;
	if (declarationVar) {
		yield `${asType(`Parameters<typeof ${declarationVar}>`, options.scriptLang)}${endOfLine}`;
	}
	yield `${names.vSlot}(${names.nonNull}(${slotVar})`;

	if (types.some(t => t)) {
		yield `, `;
		const boundary = yield* Boundary.start(
			'template',
			exp.loc.start.offset,
			exp.loc.end.offset,
			codeFeatures.verification,
		);
		if (declarationVar) {
			yield declarationVar;
		}
		else {
			yield* generateDeclaration();
		}
		yield boundary.end();
	}
	yield `)${endOfLine}`;
	return declarationVar !== undefined;

	/** A function with the types that the parameters are written with. */
	function* generateDeclaration(): Generator<Code> {
		yield `(`;
		for (const type of types) {
			yield `_`;
			if (type) {
				yield* generateInterpolation(
					options,
					ctx,
					options.template,
					codeFeatures.all,
					ast.text,
					startOffset,
					undefined,
					undefined,
					undefined,
					[[0, type[0]], [type[1], ast.text.length]],
				);
			}
			yield `, `;
		}
		yield isTsLang(options.scriptLang) ? `) => [] as any` : `) => /** @type {any} */ ([])`;
	}
}
