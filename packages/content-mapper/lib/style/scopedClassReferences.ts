import * as CompilerDOM from '@vue/compiler-dom';
import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import { SpanMapKind } from '../protocol.js';
import { DecodedOffsets } from '../template/characterReferences.js';
import { normalizeAttributeValue } from '../template/elements.js';
import type { TemplateScope } from '../template/templateScope.js';
import type { IRStyle, TypeScript, VueCompilerOptions } from '../types.js';
import { getNodeText, isStringLiteralLike } from '../typescript/nodes.js';
import { forEachNode } from '../typescript/typescriptAST.js';

export type StyleScopedClassReference = [
	className: string,
	offset: number,
	fullStart: number,
	kind: SpanMapKind | undefined,
];

/** The styles whose class names the template refers to. */
export function getScopedClassStyles(
	styles: readonly IRStyle[],
	{ resolveStyleClassNames }: Pick<VueCompilerOptions, 'resolveStyleClassNames'>,
) {
	return resolveStyleClassNames ? styles.filter(style => resolveStyleClassNames === true || style.scoped) : [];
}

/**
 * The class names an element refers to through its static `class` attribute
 * and the literals of its `:class` binding, at template offsets.
 * Empty class names (from repeated spaces) are included.
 */
export function* forEachStyleScopedClassReference(
	ts: TypeScript,
	facts: { classBindings: Pick<TemplateScope['classBindings'], 'get'> },
	node: CompilerDOM.ElementNode,
): Generator<StyleScopedClassReference> {
	for (const prop of node.props) {
		yield* forEachPropStyleScopedClassReference(ts, facts, prop);
	}
}

/** The class names that the `class` attribute or the `:class` binding `prop` refers to, at template offsets. */
export function* forEachPropStyleScopedClassReference(
	ts: TypeScript,
	facts: { classBindings: Pick<TemplateScope['classBindings'], 'get'> },
	prop: CompilerDOM.ElementNode['props'][number],
): Generator<StyleScopedClassReference> {
	if (
		prop.type === CompilerDOM.NodeTypes.ATTRIBUTE
		&& prop.name === 'class'
		&& prop.value
	) {
		const [text, start] = normalizeAttributeValue(prop.value);
		for (const [className, offset] of forEachClassName(text)) {
			yield [className, start + offset, start + offset, undefined];
		}
	}
	else if (
		prop.type === CompilerDOM.NodeTypes.DIRECTIVE
		&& prop.exp
		&& facts.classBindings.get(prop)
	) {
		const { ast, runs } = facts.classBindings.get(prop)!;
		const offsets = new DecodedOffsets(runs, prop.exp.loc.start.offset);
		// the offset in the source of an offset in the code of `ast`, which is in parentheses
		const toSource = (offset: number) => offsets.toSource(offset - 1);
		const literals: (ts.StringLiteral | ts.NoSubstitutionTemplateLiteral)[] = [];

		for (const node of forEachNode(ast)) {
			if (
				!ts.isExpressionStatement(node)
				|| !ts.isParenthesizedExpression(node.expression)
			) {
				continue;
			}
			const { expression } = node.expression;

			if (isStringLiteralLike(ts, expression)) {
				literals.push(expression);
			}
			else if (ts.isArrayLiteralExpression(expression)) {
				yield* walkArrayLiteral(expression);
			}
			else if (ts.isObjectLiteralExpression(expression)) {
				yield* walkObjectLiteral(expression);
			}
		}

		for (const literal of literals) {
			// as it is written: in `literal.text`, an escape and the line end `\r\n` of a template literal are one character
			const start = literal.getStart(ast) + 1;
			for (const [className, offset] of forEachClassName(ast.text.slice(start, literal.end - 1))) {
				yield [className, toSource(start + offset), toSource(start + offset), undefined];
			}
		}

		function* walkArrayLiteral(node: ts.ArrayLiteralExpression): Generator<StyleScopedClassReference> {
			const { elements } = node;
			for (const element of elements) {
				if (isStringLiteralLike(ts, element)) {
					literals.push(element);
				}
				else if (ts.isObjectLiteralExpression(element)) {
					yield* walkObjectLiteral(element);
				}
			}
		}

		function* walkObjectLiteral(node: ts.ObjectLiteralExpression): Generator<StyleScopedClassReference> {
			const { properties } = node;
			for (const property of properties) {
				if (ts.isPropertyAssignment(property)) {
					const { name } = property;
					if (ts.isIdentifier(name)) {
						const text = getNodeText(name, ast);
						const offset = toSource(name.end - text.length);
						yield [text, offset, offset, undefined];
					}
					else if (ts.isStringLiteral(name)) {
						literals.push(name);
					}
					else if (ts.isComputedPropertyName(name)) {
						const { expression } = name;
						if (isStringLiteralLike(ts, expression)) {
							literals.push(expression);
						}
					}
				}
				else if (ts.isShorthandPropertyAssignment(property)) {
					const text = getNodeText(property.name, ast);
					const offset = toSource(property.name.end - text.length);
					// the name is also the value, which maps to it
					yield [text, offset, offset, SpanMapKind.Atom];
				}
			}
		}
	}
}

function* forEachClassName(content: string) {
	let offset = 0;
	for (const className of content.split(/[\t\n\f\r ]/)) {
		yield [className, offset] as const;
		offset += className.length + 1;
	}
}
