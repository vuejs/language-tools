import * as CompilerDOM from '@vue/compiler-dom';
import { completionFeatures, navigationFeatures, scriptFeatures, semanticFeatures } from '../../mappings/features.js';
import { names } from '../names.js';
import { Boundary, mapped, synthesizedIgnore, type TsCode } from '../tsCode.js';
import { endOfLine, isTsLang, newLine } from '../writers/index.js';
import { CodeSlot, type TemplateCode, type TemplateCodegenContext } from './context.js';
import type { TemplateCodegenOptions } from './index.js';
import { generateInterpolation } from './interpolation.js';
import { generateDynamicObjectProperty, generateObjectProperty } from './objectProperty.js';
import { generateTemplateChild } from './templateChild.js';

export function* generateVSlot(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.ElementNode,
	slotDir: CompilerDOM.DirectiveNode | undefined,
	ctxVar: string,
): Generator<TemplateCode> {
	const slotVar = ctx.getInternalVariable();
	if (slotDir) {
		yield `{${newLine}`;
		yield `const { `;
		if (slotDir.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION && slotDir.arg.content) {
			if (slotDir.arg.isStatic) {
				yield* generateObjectProperty(
					options,
					slotDir.arg.content,
					slotDir.arg.loc.start.offset,
					{ features: semanticFeatures | navigationFeatures | completionFeatures },
				);
			}
			else {
				yield* generateDynamicObjectProperty(options, ctx, slotDir.arg, true);
			}
		}
		else {
			const boundary = yield* Boundary.start(
				options.template,
				slotDir.loc.start.offset,
				slotDir.loc.start.offset + (slotDir.rawName?.length ?? 0),
				{ features: semanticFeatures | navigationFeatures },
			);
			yield `default`;
			yield boundary.end();
		}
	}
	else {
		yield `const { `;
		// #932: reference for implicit default slot, anchored at the element's `<`
		// because a mapped range may not contain the element's other mappings
		const ignore = yield* Boundary.start(options.template, 0, 0, synthesizedIgnore);
		const boundary = yield* Boundary.start(
			options.template,
			node.loc.start.offset,
			node.loc.start.offset + 1,
			{ features: navigationFeatures },
		);
		yield `default`;
		yield boundary.end();
		yield ignore.end();
	}
	yield `: ${slotVar} } = ${names.nonNull}(${ctxVar}.slots)${endOfLine}`;

	ctx.enterBlockScope(node);
	// before the parameters, whose defaults reference members of the block scope
	const memberEnds = new CodeSlot();
	yield memberEnds;
	if (slotDir?.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
		yield* generateSlotParameters(options, ctx, slotDir, slotDir.exp, slotVar);
	}
	yield* ctx.generateDiagnosticDirectiveEnd();
	for (const child of node.children) {
		yield* generateTemplateChild(options, ctx, child);
	}
	const { ends, starts } = ctx.exitBlockScope();
	ctx.fillCodeSlot(memberEnds, ends);
	yield* starts;

	if (slotDir) {
		let isStatic = true;
		if (slotDir.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
			isStatic = slotDir.arg.isStatic;
		}
		yield `}${newLine}`;
		if (isStatic && !slotDir.arg) {
			if (slotDir.loc.source.startsWith('#') || slotDir.loc.source.startsWith('v-slot:')) {
				yield `/** @type {NonNullable<typeof ${ctxVar}['slots']>['`;
				yield mapped(
					'',
					options.template,
					slotDir.loc.start.offset + (
						slotDir.loc.source.startsWith('#')
							? '#'.length
							: 'v-slot:'.length
					),
					{ features: completionFeatures },
				);
				yield `']} */${endOfLine}`;
			}
		}
	}
}

function* generateSlotParameters(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	slotDir: CompilerDOM.DirectiveNode,
	exp: CompilerDOM.SimpleExpressionNode,
	slotVar: string,
): Generator<TsCode> {
	const parameters = options.templateScope.slotParameters.get(slotDir);
	if (!parameters) {
		return;
	}

	const { code, start, types } = parameters;
	const omit: [number, number][] = [
		[0, `(`.length],
		...types.filter(type => type !== undefined),
		[code.length - `) => {}`.length, code.length],
	];

	yield `const [`;
	yield* generateInterpolation(
		options,
		ctx,
		options.template,
		{ features: scriptFeatures },
		code,
		start,
		undefined,
		undefined,
		omit,
	);
	yield `] = ${names.vSlot}(${names.nonNull}(${slotVar})`;

	if (types.some(t => t)) {
		yield `, `;
		const boundary = yield* Boundary.start(
			options.template,
			exp.loc.start.offset,
			exp.loc.end.offset,
			{ features: 0 },
		);
		yield `(`;
		for (const type of types) {
			yield `_`;
			if (type) {
				yield* generateInterpolation(
					options,
					ctx,
					options.template,
					{ features: scriptFeatures },
					code,
					start,
					undefined,
					undefined,
					[[0, type[0]], [type[1], code.length]],
				);
			}
			yield `, `;
		}
		yield isTsLang(options.scriptLang) ? `) => [] as any` : `) => /** @type {any} */ ([])`;
		yield boundary.end();
	}
	yield `)${endOfLine}`;
}
