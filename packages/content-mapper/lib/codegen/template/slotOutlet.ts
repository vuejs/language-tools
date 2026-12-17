import * as CompilerDOM from '@vue/compiler-dom';
import { navigationFeatures, scriptFeatures, semanticFeatures } from '../../mappings/features.js';
import { SpanMapKind } from '../../protocol.js';
import { normalizeAttributeValue } from '../../template/elements.js';
import { getWrittenTagOffsets } from '../../template/elementTag.js';
import { names } from '../names.js';
import { Boundary, mapped, type TsCode } from '../tsCode.js';
import { endOfLine, identifierRE, newLine } from '../writers/index.js';
import { generateStringLiteralKey } from '../writers/stringLiteralKey.js';
import type { TemplateCode, TemplateCodegenContext } from './context.js';
import { generateElementProps, generatePropExp } from './elementProps.js';
import type { TemplateCodegenOptions } from './index.js';
import { generateInterpolation } from './interpolation.js';
import { generateTemplateChild } from './templateChild.js';

/** The slots of the slot outlets of the template. */
export interface SlotOutletSlots {
	/**
	 * An expression of the slots that the component declares, in the scope of setup, which each slot outlet is checked
	 * against; without one, the template declares the props of each outlet, which the slots are inferred from.
	 */
	declaredSlots: string | undefined;
	/** Whether a plugin reads the props of the slot outlets, which the template declares only then. */
	slotOutlets: boolean;
}

export function* generateSlotOutlet(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.SlotOutletNode,
): Generator<TemplateCode> {
	const { declaredSlots } = options.slots;
	const [startTagOffset] = getWrittenTagOffsets(node, options.template);
	const startTagEndOffset = startTagOffset + node.tag.length;
	const propsVar = ctx.getInternalVariable();
	const nameProp = node.props.find(prop => {
		if (prop.type === CompilerDOM.NodeTypes.ATTRIBUTE) {
			return prop.name === 'name';
		}
		if (
			prop.name === 'bind'
			&& prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
		) {
			return prop.arg.content === 'name';
		}
	});

	if (declaredSlots !== undefined) {
		const [name, nameOffset] = nameProp?.type === CompilerDOM.NodeTypes.ATTRIBUTE && nameProp.value
			? normalizeAttributeValue(nameProp.value)
			: [];
		// A name that is an identifier is read by a pattern: the source writes a name, and a property access of it is an
		// error where only an index signature has the name (TS4111). An element access would miss an undeclared name
		// without `noImplicitAny`.
		const declaredSlotVar = name !== undefined && identifierRE.test(name) ? ctx.getInternalVariable() : undefined;
		if (declaredSlotVar) {
			yield `const { `;
			const boundary = yield* Boundary.start(
				options.template,
				nameProp!.loc.start.offset,
				nameProp!.loc.end.offset,
				{ features: 0 },
			);
			yield mapped(name!, options.template, nameOffset!, { features: navigationFeatures });
			yield boundary.end();
			yield `: ${declaredSlotVar} } = ${declaredSlots}${endOfLine}`;
		}
		const slotVar = ctx.getInternalVariable();
		yield `const ${slotVar} = ${names.asFunctionalSlot}(`;
		if (declaredSlotVar) {
			yield declaredSlotVar;
		}
		else if (nameProp) {
			let codes: Generator<TsCode> | TsCode[];
			if (name !== undefined) {
				codes = [
					`[`,
					...generateStringLiteralKey(name, options.template, nameOffset!, { features: navigationFeatures }),
					`]`,
				];
			}
			else if (
				nameProp.type === CompilerDOM.NodeTypes.DIRECTIVE
				&& nameProp.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
			) {
				codes = [
					`[`,
					...generatePropExp(
						options,
						ctx,
						nameProp,
						nameProp.exp,
					),
					`]`,
				];
			}
			else {
				codes = [`['default']`];
			}

			const boundary = yield* Boundary.start(
				options.template,
				nameProp.loc.start.offset,
				nameProp.loc.end.offset,
				{ features: 0 },
			);
			yield declaredSlots;
			yield* codes;
			yield boundary.end();
		}
		else {
			const boundary = yield* Boundary.start(
				options.template,
				startTagOffset,
				startTagEndOffset,
				{ features: 0 },
			);
			yield `${declaredSlots}[`;
			const boundary2 = yield* Boundary.start(
				options.template,
				startTagOffset,
				startTagEndOffset,
				{ features: 0 },
			);
			yield `'default'`;
			yield boundary2.end();
			yield `]`;
			yield boundary.end();
		}
		yield `)${endOfLine}`;
		yield `${slotVar}(`;
		const boundary = yield* Boundary.start(
			options.template,
			startTagOffset,
			startTagEndOffset,
			{ features: 0 },
		);
		yield `{${newLine}`;
		yield* generateElementProps(
			options,
			ctx,
			node,
			node.props.filter(prop => prop !== nameProp),
			undefined,
			`Parameters<typeof ${slotVar}>[0]`,
		);
		yield `}`;
		yield boundary.end();
		yield `)${endOfLine}`;
	}
	else {
		// without a plugin that reads the props, the outlet only checks its code
		const { slotOutlets } = options.slots;
		yield slotOutlets ? `var ${propsVar} = {${newLine}` : `void {${newLine}`;
		yield* generateElementProps(
			options,
			ctx,
			node,
			node.props.filter(prop => prop !== nameProp),
		);
		yield `}${endOfLine}`;

		if (!slotOutlets) {
			if (
				nameProp?.type === CompilerDOM.NodeTypes.DIRECTIVE
				&& nameProp.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
			) {
				yield `void `;
				yield* generateSlotNameExp(options, ctx, nameProp, nameProp.exp);
			}
		}
		else if (
			nameProp?.type === CompilerDOM.NodeTypes.ATTRIBUTE
			&& nameProp.value
		) {
			ctx.slotVars.set(node, { propsVar: ctx.getHoistVariable(propsVar) });
		}
		else if (
			nameProp?.type === CompilerDOM.NodeTypes.DIRECTIVE
			&& nameProp.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
		) {
			const expVar = ctx.getInternalVariable();
			yield `var ${expVar} = `;
			yield* generateSlotNameExp(options, ctx, nameProp, nameProp.exp);
			ctx.slotVars.set(node, {
				expVar: ctx.getHoistVariable(expVar),
				propsVar: ctx.getHoistVariable(propsVar),
			});
		}
		else {
			ctx.slotVars.set(node, { propsVar: ctx.getHoistVariable(propsVar) });
		}
	}
	yield* ctx.generateDiagnosticDirectiveEnd();
	for (const child of node.children) {
		yield* generateTemplateChild(options, ctx, child);
	}
}

/** The dynamic name of a slot outlet, as a constant. */
function* generateSlotNameExp(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	nameProp: CompilerDOM.DirectiveNode,
	exp: CompilerDOM.SimpleExpressionNode,
): Generator<TsCode> {
	const isShortHand = nameProp.arg?.loc.start.offset === exp.loc.start.offset;
	yield `${names.tryAsConstant}(`;
	yield* generateInterpolation(
		options,
		ctx,
		options.template,
		isShortHand
			? { features: semanticFeatures | navigationFeatures, kind: SpanMapKind.Atom }
			: { features: scriptFeatures },
		exp.content,
		exp.loc.start.offset,
	);
	yield `)${endOfLine}`;
}
