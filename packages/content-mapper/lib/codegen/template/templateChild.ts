import * as CompilerDOM from '@vue/compiler-dom';
import { scriptFeatures } from '../../mappings/features.js';
import { parseInterpolationNode } from '../../template/templateExpressions.js';
import type { TemplateNode } from '../../template/templateScope.js';
import { endOfLine } from '../writers/index.js';
import type { TemplateCode, TemplateCodegenContext } from './context.js';
import { generateComponent, generateElement, generateFragment } from './element.js';
import type { TemplateCodegenOptions } from './index.js';
import { generateInterpolation } from './interpolation.js';
import { generateSlotOutlet } from './slotOutlet.js';
import { generateVFor } from './vFor.js';
import { generateVIf } from './vIf.js';
import { generateVSlot } from './vSlot.js';

/**
 * The code of `node`. A node is an element of the template of its own, with its own context, unless its code goes on with
 * that of the element around it (`isElement`): the first branch of a `v-if` and the content of a `v-for`, whose
 * directive comments are those before the `v-if` or the `v-for`.
 */
export function generateTemplateChild(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: TemplateNode,
	isElement = true,
	treatTemplateAsFragment = false,
): TemplateCode {
	if (!isElement) {
		return ctx.collectCodes(generateNode(options, ctx, node, treatTemplateAsFragment));
	}
	return ctx.generateElement(
		node,
		treatTemplateAsFragment,
		ctx => generateNode(options, ctx, node, treatTemplateAsFragment),
	);
}

/** Not a generator itself, which each piece of code would go through at each level of the tree. */
function generateNode(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: TemplateNode,
	treatTemplateAsFragment: boolean,
): Iterable<TemplateCode> {
	if (node.type === CompilerDOM.NodeTypes.ROOT) {
		return generateChildren(options, ctx, node.children, true);
	}
	if (node.type === CompilerDOM.NodeTypes.ELEMENT) {
		if (node.tagType === CompilerDOM.ElementTypes.SLOT) {
			return generateSlotOutlet(options, ctx, node);
		}
		const slotDir = node.props.find(CompilerDOM.isVSlot);
		if (node.tagType === CompilerDOM.ElementTypes.TEMPLATE && ctx.componentCtxVar !== undefined && slotDir) {
			return generateVSlot(options, ctx, node, slotDir, ctx.componentCtxVar);
		}
		if (node.tagType === CompilerDOM.ElementTypes.TEMPLATE && treatTemplateAsFragment) {
			return generateFragment(options, ctx, node);
		}
		if (node.tagType === CompilerDOM.ElementTypes.COMPONENT) {
			return generateComponent(options, ctx, node);
		}
		return generateElement(options, ctx, node);
	}
	if (node.type === CompilerDOM.NodeTypes.COMPOUND_EXPRESSION) {
		// {{ ... }} {{ ... }}
		return generateChildren(options, ctx, node.children.filter(child => typeof child === 'object'), false);
	}
	if (node.type === CompilerDOM.NodeTypes.INTERPOLATION) {
		// {{ ... }}
		const [content, start] = parseInterpolationNode(node, options.template.content);
		return generateInterpolation(
			options,
			ctx,
			options.template,
			{ features: scriptFeatures },
			content,
			start,
			`(`,
			// Vue renders an interpolation of blanks as nothing. Its code is the access of the name that it misses,
			// which ends after the blanks; `constructor`, which resolves on any object, completes that access as one
			// being typed there.
			`${content.trim() ? '' : 'constructor'})${endOfLine}`,
		);
	}
	if (node.type === CompilerDOM.NodeTypes.IF) {
		// v-if / v-else-if / v-else
		return generateVIf(options, ctx, node);
	}
	if (node.type === CompilerDOM.NodeTypes.FOR) {
		// v-for
		return generateVFor(options, ctx, node);
	}
	return [];
}

function* generateChildren(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	children: readonly TemplateNode[],
	areElements: boolean,
): Generator<TemplateCode> {
	for (const child of children) {
		yield generateTemplateChild(options, ctx, child, areElements);
	}
}
