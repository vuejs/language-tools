import {
	advancePositionWithClone,
	createCompilerError,
	ErrorCodes,
	findProp,
	type ForNode,
	type ForParseResult,
	isTemplateNode,
	NodeTypes,
	type SimpleExpressionNode,
} from '@vue/compiler-dom';
import { findCharacterReferences, toSourceOffset } from '../../codegen/utils/decodedText';
import { createStructuralDirectiveTransform } from '../utils';

export const transformFor = createStructuralDirectiveTransform(
	'for',
	(node, dir, context) => {
		if (!dir.exp) {
			context.onError(
				createCompilerError(ErrorCodes.X_V_FOR_NO_EXPRESSION, dir.loc),
			);
			return;
		}

		const parseResult = dir.forParseResult;
		if (!parseResult) {
			context.onError(
				createCompilerError(ErrorCodes.X_V_FOR_MALFORMED_EXPRESSION, dir.loc),
			);
			return;
		}

		setSourceLocs(parseResult, dir.exp as SimpleExpressionNode);

		const { source, value, key, index } = parseResult;
		const forNode: ForNode = {
			type: NodeTypes.FOR,
			loc: dir.loc,
			source,
			valueAlias: value,
			keyAlias: key,
			objectIndexAlias: index,
			parseResult,
			children: [node],
		};

		context.replaceNode(forNode);

		return () => {
			if (isTemplateNode(node)) {
				for (const child of node.children) {
					if (child.type === NodeTypes.ELEMENT) {
						const key = findProp(child, 'key');
						if (key) {
							context.onError(
								createCompilerError(ErrorCodes.X_V_FOR_TEMPLATE_KEY_PLACEMENT, key.loc),
							);
							break;
						}
					}
				}
			}
		};
	},
);

/**
 * The parser counts the locations of the aliases and the source in the decoded expression, which is shorter than its
 * text in the source where that has character references.
 */
function setSourceLocs({ source, value, key, index }: ForParseResult, exp: SimpleExpressionNode) {
	const { loc, content } = exp;
	const references = findCharacterReferences(loc.source, 0, content);
	if (!references.length) {
		return;
	}
	for (const node of [source, value, key, index]) {
		if (node) {
			const start = toSourceOffset(references, node.loc.start.offset - loc.start.offset);
			const end = toSourceOffset(references, node.loc.end.offset - loc.start.offset);
			node.loc = {
				start: advancePositionWithClone(loc.start, loc.source, start),
				end: advancePositionWithClone(loc.start, loc.source, end),
				source: loc.source.slice(start, end),
			};
		}
	}
}
