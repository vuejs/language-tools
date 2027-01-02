import {
	advancePositionWithClone,
	createCompilerError,
	createSimpleExpression,
	type DirectiveNode,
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
import { DecodedOffsets, readCodeRuns } from '../characterReferences.js';
import { createStructuralDirectiveTransform } from './structuralDirective.js';

export const transformFor = createStructuralDirectiveTransform(
	'for',
	(node, dir, context) => {
		if (!dir.exp) {
			context.onError(
				createCompilerError(ErrorCodes.X_V_FOR_NO_EXPRESSION, dir.loc),
			);
			return;
		}

		let parseResult = dir.forParseResult && toSourceLocations(dir.forParseResult, dir.exp);
		if (!parseResult) {
			context.onError(
				createCompilerError(ErrorCodes.X_V_FOR_MALFORMED_EXPRESSION, dir.loc),
			);
			// a source not written yet is an empty expression, which the aliases are declared for as for any source
			parseResult = parseWithEmptySource(dir.exp);
			if (!parseResult) {
				return;
			}
		}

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
 * The parse result of a `v-for` value whose source is not written yet (`item in `), with an empty source at the end of
 * the value. The compiler parses the value with one character after it: a result whose source is that character only
 * is the value with its source left empty, since a source starting before it would have given the value a result.
 */
function parseWithEmptySource(exp: DirectiveNode['exp']): ForParseResult | undefined {
	if (exp?.type !== NodeTypes.SIMPLE_EXPRESSION) {
		return;
	}
	const raw = exp.loc.source;
	const quote = raw.includes('"') ? `'` : `"`;
	const opener = `<template v-for=${quote}`;
	const [root] = parse(`${opener}${raw}x${quote}></template>`, { onError() {}, onWarn() {} }).children;
	const result = root?.type === NodeTypes.ELEMENT ? findDir(root, 'for')?.forParseResult : undefined;
	// the compiler places the source by its offset in the decoded value
	if (!result || result.source.loc.start.offset !== opener.length + exp.content.length) {
		return;
	}
	// the locations of the projection move to the value, which starts at the end of the opener
	const toValue = (alias: SimpleExpressionNode | undefined) =>
		alias && relocate(exp, alias, alias.loc.start.offset - opener.length);
	return {
		...result,
		source: createSimpleExpression('', false, { start: { ...exp.loc.end }, end: { ...exp.loc.end }, source: '' }),
		value: toValue(result.value as SimpleExpressionNode | undefined),
		key: toValue(result.key as SimpleExpressionNode | undefined),
		index: toValue(result.index as SimpleExpressionNode | undefined),
	};
}

/**
 * The parse result with its expressions at their places in the source. The compiler places them by their offsets in the
 * value with its character references decoded, which a reference before them moves.
 */
function toSourceLocations(result: ForParseResult, exp: DirectiveNode['exp']): ForParseResult {
	if (exp?.type !== NodeTypes.SIMPLE_EXPRESSION || exp.content === exp.loc.source) {
		return result;
	}
	const toSource = (alias: SimpleExpressionNode | undefined) =>
		alias && relocate(exp, alias, alias.loc.start.offset - exp.loc.start.offset);
	return {
		...result,
		source: toSource(result.source as SimpleExpressionNode)!,
		value: toSource(result.value as SimpleExpressionNode | undefined),
		key: toSource(result.key as SimpleExpressionNode | undefined),
		index: toSource(result.index as SimpleExpressionNode | undefined),
	};
}

/** `alias`, which is at `offset` of the decoded value `exp`, at its place in the source. */
function relocate(exp: SimpleExpressionNode, alias: SimpleExpressionNode, offset: number): SimpleExpressionNode {
	const raw = exp.loc.source;
	const offsets = new DecodedOffsets(readCodeRuns({ content: raw }, 0, exp.content), 0);
	const sourceStart = offsets.toSource(offset);
	const sourceEnd = offsets.toSource(offset + alias.content.length);
	const start = advancePositionWithClone(exp.loc.start, raw.slice(0, sourceStart));
	const end = advancePositionWithClone(start, raw.slice(sourceStart, sourceEnd));
	return { ...alias, loc: { start, end, source: raw.slice(sourceStart, sourceEnd) } };
}
