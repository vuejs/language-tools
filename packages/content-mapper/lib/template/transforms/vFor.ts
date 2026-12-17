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

		let parseResult = dir.forParseResult;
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
	if (!result || result.source.loc.start.offset !== opener.length + raw.length) {
		return;
	}
	// the locations of the projection move to the value, which starts at the end of the opener
	const relocate = (alias: SimpleExpressionNode | undefined) => {
		if (!alias) {
			return;
		}
		const start = advancePositionWithClone(exp.loc.start, raw.slice(0, alias.loc.start.offset - opener.length));
		const end = advancePositionWithClone(start, alias.loc.source);
		return { ...alias, loc: { start, end, source: alias.loc.source } };
	};
	return {
		...result,
		source: createSimpleExpression('', false, { start: { ...exp.loc.end }, end: { ...exp.loc.end }, source: '' }),
		value: relocate(result.value as SimpleExpressionNode | undefined),
		key: relocate(result.key as SimpleExpressionNode | undefined),
		index: relocate(result.index as SimpleExpressionNode | undefined),
	};
}
