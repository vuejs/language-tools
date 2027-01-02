import * as CompilerDOM from '@vue/compiler-dom';
import { completionFeatures, navigationFeatures, scriptFeatures, semanticFeatures } from '../../mappings/features.js';
import { names } from '../names.js';
import { Boundary, synthesizedIgnore, type TsCode } from '../tsCode.js';
import { asType, endOfLine, isTsLang, newLine } from '../writers/index.js';
import { generateStringLiteralKey } from '../writers/stringLiteral.js';
import type { TemplateCode, TemplateCodegenContext } from './context.js';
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
					{ features: semanticFeatures | navigationFeatures },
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
	const members: TemplateCode[] = [];
	yield members;
	if (slotDir?.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
		yield* generateSlotParameters(options, ctx, slotDir, slotDir.exp, slotVar);
	}
	yield* ctx.generateDiagnosticDirectiveEnd();
	for (const child of node.children) {
		yield generateTemplateChild(options, ctx, child);
	}
	members.push(...ctx.exitBlockScope());

	if (slotDir) {
		yield `}${newLine}`;
		// The names are completed in a string, where TypeScript writes them as they are, whatever characters they have.
		const prefix = /^(?:#|v-slot:)/.exec(slotDir.loc.source)?.[0];
		const { arg } = slotDir;
		const name = arg?.type !== CompilerDOM.NodeTypes.SIMPLE_EXPRESSION ? '' : arg.isStatic ? arg.content : undefined;
		if (prefix && name !== undefined && !name.includes('*/')) {
			yield `/** @type {NonNullable<typeof ${ctxVar}['slots']>[`;
			yield* generateStringLiteralKey(
				name,
				options.template,
				slotDir.loc.start.offset + prefix.length,
				{ features: completionFeatures },
			);
			yield `]} */${endOfLine}`;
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
	const parameters = options.facts.slotParameters.get(slotDir);
	if (!parameters) {
		return;
	}

	const { types } = parameters;
	const { content: code, loc: { start: { offset: start } } } = exp;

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
		{ features: scriptFeatures },
		code,
		start,
		undefined,
		undefined,
		types.filter(type => type !== undefined),
	);
	yield `] = `;
	if (declarationVar) {
		yield `${asType(`Parameters<typeof ${declarationVar}>`, options.scriptLang)}${endOfLine}`;
	}
	yield `${names.vSlot}(${names.nonNull}(${slotVar})`;
	if (types.some(type => type)) {
		yield `, `;
		const boundary = yield* Boundary.start(
			options.template,
			exp.loc.start.offset,
			exp.loc.end.offset,
			{ features: 0 },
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

	/** A function with the types that the parameters are written with. */
	function* generateDeclaration(): Generator<TsCode> {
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
	}
}
