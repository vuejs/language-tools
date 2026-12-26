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
	const elementCtx = ctx.enterElement(node);
	return elementCtx
		? ctx.leaveElement(elementCtx, node, generateElementNode(options, elementCtx, node, treatTemplateAsFragment))
		: [];
}

function* generateElementNode(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: TemplateNode,
	treatTemplateAsFragment: boolean,
): Generator<TemplateCode> {
	yield* ctx.generateDiagnosticDirectiveStart();
	yield* generateNode(options, ctx, node, treatTemplateAsFragment);
	yield* ctx.generateDiagnosticDirectiveEnd();
}

function* generateNode(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: TemplateNode,
	treatTemplateAsFragment: boolean,
): Generator<TemplateCode> {
	if (node.type === CompilerDOM.NodeTypes.ROOT) {
		for (const child of node.children) {
			yield generateTemplateChild(options, ctx, child);
		}
	}
	else if (node.type === CompilerDOM.NodeTypes.ELEMENT) {
		if (node.tagType === CompilerDOM.ElementTypes.SLOT) {
			yield* generateSlotOutlet(options, ctx, node);
		}
		else {
			const slotDir = node.props.find(CompilerDOM.isVSlot);
			if (node.tagType === CompilerDOM.ElementTypes.TEMPLATE && ctx.componentCtxVar !== undefined && slotDir) {
				yield* generateVSlot(options, ctx, node, slotDir, ctx.componentCtxVar);
			}
			else if (node.tagType === CompilerDOM.ElementTypes.TEMPLATE && treatTemplateAsFragment) {
				yield* generateFragment(options, ctx, node);
			}
			else if (node.tagType === CompilerDOM.ElementTypes.COMPONENT) {
				yield* generateComponent(options, ctx, node);
			}
			else {
				yield* generateElement(options, ctx, node);
			}
		}
	}
	else if (node.type === CompilerDOM.NodeTypes.COMPOUND_EXPRESSION) {
		// {{ ... }} {{ ... }}
		for (const child of node.children) {
			if (typeof child !== 'object') {
				continue;
			}
			yield generateTemplateChild(options, ctx, child, false);
		}
	}
	else if (node.type === CompilerDOM.NodeTypes.INTERPOLATION) {
		// {{ ... }}
		const [content, start] = parseInterpolationNode(node, options.template.content);
		yield* generateInterpolation(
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
	else if (node.type === CompilerDOM.NodeTypes.IF) {
		// v-if / v-else-if / v-else
		yield* generateVIf(options, ctx, node);
	}
	else if (node.type === CompilerDOM.NodeTypes.FOR) {
		// v-for
		yield* generateVFor(options, ctx, node);
	}
}
