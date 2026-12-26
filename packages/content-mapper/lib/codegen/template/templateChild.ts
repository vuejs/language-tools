import * as CompilerDOM from '@vue/compiler-dom';
import { scriptFeatures } from '../../mappings/features.js';
import { parseInterpolationNode } from '../../template/templateExpressions.js';
import { endOfLine } from '../writers/index.js';
import type { TemplateCode, TemplateCodegenContext } from './context.js';
import { generateComponent, generateElement, generateFragment } from './element.js';
import type { TemplateCodegenOptions } from './index.js';
import { generateInterpolation } from './interpolation.js';
import { generateSlotOutlet } from './slotOutlet.js';
import { generateVFor } from './vFor.js';
import { generateVIf } from './vIf.js';
import { generateVSlot } from './vSlot.js';

type TemplateNode = CompilerDOM.RootNode | CompilerDOM.TemplateChildNode | CompilerDOM.SimpleExpressionNode;

/**
 * The code of `node`, one piece of the code of the node around it: handed on piece by piece, the code of a node would
 * pass through every node around it.
 */
export function generateTemplateChild(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: TemplateNode,
	enterNode = true,
	treatTemplateAsFragment = false,
): TemplateCode[] {
	return ctx.collectCodes(generateNode(options, ctx, node, enterNode, treatTemplateAsFragment));
}

function* generateNode(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: TemplateNode,
	enterNode: boolean,
	treatTemplateAsFragment: boolean,
): Generator<TemplateCode> {
	if (enterNode && !ctx.enter(node)) {
		return;
	}
	if (enterNode) {
		yield* ctx.generateDiagnosticDirectiveStart();
	}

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
			if (node.tagType === CompilerDOM.ElementTypes.TEMPLATE && ctx.components.length && slotDir) {
				yield* generateVSlot(options, ctx, node, slotDir, ctx.components.at(-1)!());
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

	if (enterNode) {
		yield* ctx.generateDiagnosticDirectiveEnd();
		ctx.exit();
	}
}
