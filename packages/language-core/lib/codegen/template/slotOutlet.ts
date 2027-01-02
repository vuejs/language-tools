import * as CompilerDOM from '@vue/compiler-dom';
import { camelize } from '@vue/shared';
import type { Code } from '../../types';
import { getWrittenTagOffsets, normalizeAttributeValue } from '../../utils/shared';
import { codeFeatures } from '../codeFeatures';
import { createVBindShorthandInlayHintInfo } from '../inlayHints';
import { names } from '../names';
import { endOfLine, newLine } from '../utils';
import { Boundary } from '../utils/boundary';
import type { TemplateCodegenContext } from './context';
import { generateElementProps, generatePropExp } from './elementProps';
import type { TemplateCodegenOptions } from './index';
import { generateInterpolation } from './interpolation';
import { generatePropertyAccess } from './propertyAccess';
import { generateTemplateChild } from './templateChild';

export function* generateSlotOutlet(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.SlotOutletNode,
): Generator<Code> {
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

	if (options.hasDefineSlots) {
		const slotVar = ctx.getInternalVariable();
		yield `const ${slotVar} = ${names.asFunctionalSlot}(`;
		if (nameProp) {
			let codes: Generator<Code> | Code[];
			if (nameProp.type === CompilerDOM.NodeTypes.ATTRIBUTE && nameProp.value) {
				const [content, offset] = normalizeAttributeValue(nameProp.value);
				codes = generatePropertyAccess(content, offset, codeFeatures.navigationAndVerification);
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
				'template',
				nameProp.loc.start.offset,
				nameProp.loc.end.offset,
				codeFeatures.verification,
			);
			yield options.slotsAssignName ?? names.slots;
			yield* codes;
			yield boundary.end();
		}
		else {
			const boundary = yield* Boundary.start(
				'template',
				startTagOffset,
				startTagEndOffset,
				codeFeatures.verification,
			);
			yield `${options.slotsAssignName ?? names.slots}[`;
			const boundary2 = yield* Boundary.start(
				'template',
				startTagOffset,
				startTagEndOffset,
				codeFeatures.verification,
			);
			yield `'default'`;
			yield boundary2.end();
			yield `]`;
			yield boundary.end();
		}
		yield `)${endOfLine}`;
		yield `${slotVar}(`;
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
			node.props.filter(prop => prop !== nameProp),
			true,
			undefined,
			`Parameters<typeof ${slotVar}>[0]`,
		);
		yield `}`;
		yield boundary.end();
		yield `)${endOfLine}`;
	}
	else {
		const getSelfSlots = ctx.trackSelfSlots();
		yield `var ${propsVar} = {${newLine}`;
		yield* generateElementProps(
			options,
			ctx,
			node,
			node.props.filter(prop => prop !== nameProp),
			options.vueCompilerOptions.checkUnknownProps,
		);
		yield `}${endOfLine}`;
		const selfSlots = getSelfSlots();
		const isPassedOn = node.props.every(prop => prop === nameProp || isSlotPropPassedOn(ctx, prop));

		if (
			nameProp?.type === CompilerDOM.NodeTypes.ATTRIBUTE
			&& nameProp.value
		) {
			ctx.slots.push({
				name: nameProp.value.content,
				offset: normalizeAttributeValue(nameProp.value)[1],
				tagRange: [startTagOffset, startTagOffset + node.tag.length],
				propsVar: ctx.getHoistVariable(propsVar),
				selfSlots,
				isPassedOn,
			});
		}
		else if (
			nameProp?.type === CompilerDOM.NodeTypes.DIRECTIVE
			&& nameProp.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
		) {
			const isShortHand = nameProp.arg?.loc.start.offset === nameProp.exp.loc.start.offset;
			if (isShortHand) {
				ctx.inlayHints.push(createVBindShorthandInlayHintInfo(nameProp.exp.loc, 'name'));
			}
			const expVar = ctx.getInternalVariable();
			yield `var ${expVar} = ${names.tryAsConstant}(`;
			yield* generateInterpolation(
				options,
				ctx,
				options.template,
				isShortHand
					? codeFeatures.withoutHighlightAndCompletion
					: codeFeatures.all,
				nameProp.exp.content,
				nameProp.exp.loc.start.offset,
			);
			yield `)${endOfLine}`;
			ctx.dynamicSlots.push({
				expVar: ctx.getHoistVariable(expVar),
				propsVar: ctx.getHoistVariable(propsVar),
				selfSlots,
				isPassedOn,
			});
		}
		else {
			ctx.slots.push({
				name: 'default',
				tagRange: [startTagOffset, startTagEndOffset],
				propsVar: ctx.getHoistVariable(propsVar),
				selfSlots,
				isPassedOn,
			});
		}
	}
	for (const child of node.children) {
		yield* generateTemplateChild(options, ctx, child);
	}
}

/** Whether the slot is given by `prop` what a slot of a component gives, by the name that it has there. */
function isSlotPropPassedOn(ctx: TemplateCodegenContext, prop: CompilerDOM.SlotOutletNode['props'][number]) {
	if (prop.type === CompilerDOM.NodeTypes.ATTRIBUTE || prop.name !== 'bind') {
		return false;
	}
	const { arg, exp } = prop;
	if (!arg) {
		return exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION && ctx.isSlotProp(exp.content.trim(), undefined);
	}
	if (arg.type !== CompilerDOM.NodeTypes.SIMPLE_EXPRESSION || !arg.isStatic) {
		return false;
	}
	const name = camelize(arg.content);
	if (name === 'key') {
		// Vue takes it for the fragment that it renders
		return true;
	}
	if (exp?.type !== CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
		return ctx.isSlotProp(name, name);
	}
	const [object, ...path] = exp.content.trim().split('.');
	return path.length ? path.join('.') === name && ctx.isSlotProp(object!, undefined) : ctx.isSlotProp(object!, name);
}
