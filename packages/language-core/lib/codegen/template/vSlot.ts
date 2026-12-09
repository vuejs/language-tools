import * as CompilerDOM from '@vue/compiler-dom';
import type * as ts from 'typescript';
import type { Code } from '../../types';
import { collectBindingNames } from '../../utils/collectBindings';
import { codeFeatures } from '../codeFeatures';
import { names } from '../names';
import { endOfLine, getTypeScriptAST, isTsLang, newLine } from '../utils';
import { Boundary } from '../utils/boundary';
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
	ctxVar: string,
): Generator<Code> {
	const slotVar = ctx.getInternalVariable();
	if (slotDir) {
		yield `{${newLine}`;
		yield `const { `;
		if (slotDir.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION && slotDir.arg.content) {
			if (slotDir.arg.isStatic) {
				yield* generateObjectProperty(slotDir.arg.content, slotDir.arg.loc.start.offset, codeFeatures.withoutHighlight);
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
		yield* generateSlotParameters(options, ctx, slotAst, slotDir.exp, slotVar);
		scope.declare(...collectBindingNames(options.typescript, slotAst, slotAst));
	}
	for (const child of node.children) {
		yield* generateTemplateChild(options, ctx, child);
	}
	yield* scope.end();

	if (slotDir) {
		let isStatic = true;
		if (slotDir.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
			isStatic = slotDir.arg.isStatic;
		}
		yield `}${newLine}`;
		if (isStatic && !slotDir.arg) {
			if (slotDir.loc.source.startsWith('#') || slotDir.loc.source.startsWith('v-slot:')) {
				yield `/** @type {NonNullable<typeof ${ctxVar}['slots']>['`;
				yield [
					'',
					'template',
					slotDir.loc.start.offset + (
						slotDir.loc.source.startsWith('#')
							? '#'.length
							: 'v-slot:'.length
					),
					codeFeatures.completion,
				];
				yield `']} */${endOfLine}`;
			}
		}
	}
}

function* generateSlotParameters(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	ast: ts.SourceFile,
	exp: CompilerDOM.SimpleExpressionNode,
	slotVar: string,
): Generator<Code> {
	const { typescript: ts } = options;
	const statement = ast.statements[0];
	if (!statement || !ts.isExpressionStatement(statement) || !ts.isArrowFunction(statement.expression)) {
		return;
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
	yield `] = ${names.vSlot}(${names.nonNull}(${slotVar})`;

	if (types.some(t => t)) {
		yield `, `;
		const boundary = yield* Boundary.start(
			'template',
			exp.loc.start.offset,
			exp.loc.end.offset,
			codeFeatures.verification,
		);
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
		yield boundary.end();
	}
	yield `)${endOfLine}`;
}
