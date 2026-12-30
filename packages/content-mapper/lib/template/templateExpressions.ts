import type * as CompilerDOM from '@vue/compiler-dom';
import { decodeHTMLAttribute } from 'entities/decode';
import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import { collectBindingNames } from '../script/bindingPatterns.js';
import { getUnwrappedExpression } from '../script/scriptBindings.js';
import type { TemplateText, TypeScript } from '../types.js';
import { getStartEnd } from '../typescript/nodes.js';
import type { CodeRun } from './characterReferences.js';

export function parseVForNode(node: CompilerDOM.ForNode) {
	const { value, key, index } = node.parseResult;
	const leftExpressionRange = (value || key || index)
		? {
			start: (value ?? key ?? index)!.loc.start.offset,
			end: (index ?? key ?? value)!.loc.end.offset,
		}
		: undefined;
	// the text as the compiler reads it, with its character references decoded
	const leftExpressionText = leftExpressionRange
		? decodeHTMLAttribute(node.loc.source.slice(
			leftExpressionRange.start - node.loc.start.offset,
			leftExpressionRange.end - node.loc.start.offset,
		))
		: undefined;
	return {
		leftExpressionRange,
		leftExpressionText,
	};
}

/** The code of an interpolation, and the range of the template it is read from. */
export function parseInterpolationNode(node: CompilerDOM.InterpolationNode, template: TemplateText['content']) {
	const { content, loc } = node.content as CompilerDOM.SimpleExpressionNode;

	// fix https://github.com/vuejs/language-tools/issues/1787
	const before = template.slice(node.loc.start.offset, loc.start.offset);
	const start = node.loc.start.offset + before.trimEnd().length;
	const after = template.slice(loc.end.offset, node.loc.end.offset);
	const end = node.loc.end.offset - after.trimStart().length;

	// the code is the expression as the compiler decodes it, with the blanks around it; the range of an expression of
	// blanks ends before it starts
	return [
		template.slice(start, loc.start.offset) + content
		+ template.slice(Math.max(loc.start.offset, loc.end.offset), end),
		start,
		end,
	] as const;
}

export function isCompoundExpression(ts: TypeScript, ast: ts.SourceFile) {
	if (ast.statements.length === 0) {
		// Empty and comment-only handlers need a function body, not a parenthesized expression.
		return true;
	}
	if (ast.statements.length === 1 && ast.text[ast.endOfFileToken.pos - 1] !== ';') {
		const statement = ast.statements[0]!;
		if (ts.isExpressionStatement(statement)) {
			const node = getUnwrappedExpression(ts, statement.expression);
			if (
				ts.isArrowFunction(node)
				|| ts.isIdentifier(node)
				|| ts.isElementAccessExpression(node)
				|| ts.isPropertyAccessExpression(node)
			) {
				return false;
			}
		}
		else if (ts.isFunctionDeclaration(statement)) {
			return false;
		}
	}
	return true;
}

/**
 * The code of an inline handler: a `function` or a `path` to one, like `foo.bar`, which is the handler itself, or the
 * body of the handler, which is a single `expression` that it returns or `statements`.
 */
export type HandlerForm = 'function' | 'path' | 'expression' | 'statements';

export function getHandlerForm(ts: TypeScript, ast: ts.SourceFile): HandlerForm {
	if (!isCompoundExpression(ts, ast)) {
		const statement = ast.statements[0]!;
		return ts.isExpressionStatement(statement)
				&& !ts.isArrowFunction(getUnwrappedExpression(ts, statement.expression))
			? 'path'
			: 'function';
	}
	return ast.statements.length === 1
			&& ts.isExpressionStatement(ast.statements[0]!)
			&& ast.text[ast.endOfFileToken.pos - 1] !== ';'
		? 'expression'
		: 'statements';
}

/** Whether the code is the body of the handler rather than the handler itself. */
export function isHandlerBody(form: HandlerForm) {
	return form === 'expression' || form === 'statements';
}

/** The aliases of a `v-for` with their text, if it has any. */
export interface VForAliases {
	/** The text with its character references decoded. */
	text: string;
	/** The offset of `text` from the start of the node. */
	start: number;
	/** What `text` is read from (`DecodedOffsets`). */
	runs: readonly CodeRun[];
	bindingNames: string[];
	/** The ranges in `text` of the default values of the destructuring patterns, in source order. */
	defaultInitializerRanges: [start: number, end: number][];
}

const vForAliasesPrefix = `const [`;

/** The code that declares the aliases `text` of a `v-for`, which `readVForAliases` reads the syntax tree of. */
export function getVForAliasesCode(text: string) {
	return `${vForAliasesPrefix}${text}]`;
}

export function readVForAliases(
	ts: TypeScript,
	ast: ts.SourceFile,
): Pick<VForAliases, 'bindingNames' | 'defaultInitializerRanges'> {
	const declaration = (ast.statements[0] as ts.VariableStatement).declarationList.declarations[0]!;
	const initializers: ts.Expression[] = [];
	collectDefaultInitializers(ts, declaration.name, initializers);
	return {
		bindingNames: collectBindingNames(ts, ast),
		defaultInitializerRanges: initializers
			.map((initializer): [number, number] => {
				const { start, end } = getStartEnd(initializer, ast);
				return [start - vForAliasesPrefix.length, end - vForAliasesPrefix.length];
			})
			.sort((a, b) => a[0] - b[0]),
	};
}

/** The default values in the destructuring pattern of a `v-for` alias. */
function collectDefaultInitializers(
	ts: TypeScript,
	pattern: ts.BindingName,
	out: ts.Expression[],
) {
	if (ts.isIdentifier(pattern)) {
		return;
	}
	for (const element of pattern.elements) {
		if (!ts.isBindingElement(element)) {
			continue;
		}
		if (element.name && !ts.isIdentifier(element.name)) {
			collectDefaultInitializers(ts, element.name, out);
		}
		if (element.initializer) {
			out.push(element.initializer);
		}
	}
}
