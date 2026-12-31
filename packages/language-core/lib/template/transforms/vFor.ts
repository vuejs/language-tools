import {
	advancePositionWithClone,
	createCompilerError,
	createSimpleExpression,
	ErrorCodes,
	findDir,
	findProp,
	type ForNode,
	type ForParseResult,
	isTemplateNode,
	NodeTypes,
	parse,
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

		let parseResult = dir.forParseResult;
		if (!parseResult) {
			context.onError(
				createCompilerError(ErrorCodes.X_V_FOR_MALFORMED_EXPRESSION, dir.loc),
			);
			parseResult = parseWithEmptySource(dir.exp as SimpleExpressionNode);
			if (!parseResult) {
				return;
			}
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
			// `<template v-for #name>` makes slots, not a fragment that takes the key
			if (isTemplateNode(node) && !findDir(node, 'slot', true)) {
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
 * The parse result of a `v-for` whose source is still to be typed (`item in `), with an empty expression for it. The
 * parser gives none for it, but it does with one character more; that character is the whole source only here.
 */
function parseWithEmptySource({ content, loc }: SimpleExpressionNode): ForParseResult | undefined {
	const quote = loc.source.includes('"') ? `'` : `"`;
	const opener = `<template v-for=${quote}`;
	const [node] = parse(`${opener}${loc.source}x${quote}></template>`, { onError() {} }).children;
	const result = node?.type === NodeTypes.ELEMENT ? findDir(node, 'for')?.forParseResult : undefined;
	if (!result || result.source.loc.start.offset !== opener.length + content.length) {
		return;
	}
	result.source = createSimpleExpression('', false, result.source.loc);
	for (const node of [result.source, result.value, result.key, result.index]) {
		if (node) {
			const start = node.loc.start.offset - opener.length;
			const end = node === result.source ? start : node.loc.end.offset - opener.length;
			node.loc = {
				start: advancePositionWithClone(loc.start, content, start),
				end: advancePositionWithClone(loc.start, content, end),
				source: content.slice(start, end),
			};
		}
	}
	return result;
}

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
