import * as CompilerDOM from '@vue/compiler-dom';
import type * as ts from 'typescript';
import type { Code, IRBlock } from '../../types';
import { getNodeText, getStartEnd, normalizeAttributeValue } from '../../utils/shared';
import { codeFeatures } from '../codeFeatures';
import { names } from '../names';
import { endOfLine, forEachNode, getTypeScriptAST, typeAliasRef } from '../utils';
import { Boundary } from '../utils/boundary';
import { useDecodedText } from '../utils/decodedText';
import { generateEscaped } from '../utils/escaped';
import type { TemplateCodegenContext } from './context';
import type { TemplateCodegenOptions } from './index';

const classNameEscapeRE = /([\\'])/;

export function* generateStyleScopedClassReferences(
	{ template, typescript: ts, scriptLang }: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.ElementNode,
): Generator<Code> {
	for (const prop of node.props) {
		if (
			prop.type === CompilerDOM.NodeTypes.ATTRIBUTE
			&& prop.name === 'class'
			&& prop.value
		) {
			const [text, start] = normalizeAttributeValue(prop.value);
			for (const [className, offset] of forEachClassName(text)) {
				yield* generateStyleScopedClassReference(ctx, template, scriptLang, className, start + offset);
			}
		}
		else if (
			prop.type === CompilerDOM.NodeTypes.DIRECTIVE
			&& prop.arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
			&& prop.exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
			&& prop.arg.content === 'class'
		) {
			const content = '(' + prop.exp.content + ')';
			const decodedText = useDecodedText(template, prop.exp.content, prop.exp.loc.start.offset);
			// the offset in the source of an offset in `content`, which is in parentheses
			const toSource = (offset: number) => decodedText.toSource(offset - 1);
			const ast = getTypeScriptAST(ts, template, content);
			const literals: ts.StringLiteralLike[] = [];

			for (const node of forEachNode(ts, ast)) {
				if (
					!ts.isExpressionStatement(node)
					|| !ts.isParenthesizedExpression(node.expression)
				) {
					continue;
				}
				const { expression } = node.expression;

				if (ts.isStringLiteralLike(expression)) {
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
				const start = getStartEnd(ts, literal, ast).start + 1;
				for (const [className, offset] of forEachClassName(content.slice(start, literal.end - 1))) {
					yield* generateStyleScopedClassReference(
						ctx,
						template,
						scriptLang,
						className,
						toSource(start + offset),
					);
				}
			}

			function* walkArrayLiteral(node: ts.ArrayLiteralExpression) {
				const { elements } = node;
				for (const element of elements) {
					if (ts.isStringLiteralLike(element)) {
						literals.push(element);
					}
					else if (ts.isObjectLiteralExpression(element)) {
						yield* walkObjectLiteral(element);
					}
				}
			}

			function* walkObjectLiteral(node: ts.ObjectLiteralExpression) {
				const { properties } = node;
				for (const property of properties) {
					if (ts.isPropertyAssignment(property)) {
						const { name } = property;
						if (ts.isIdentifier(name)) {
							const text = getNodeText(ts, name, ast);
							yield* generateStyleScopedClassReference(
								ctx,
								template,
								scriptLang,
								text,
								toSource(name.end - text.length),
							);
						}
						else if (ts.isStringLiteral(name)) {
							literals.push(name);
						}
						else if (ts.isComputedPropertyName(name)) {
							const { expression } = name;
							if (ts.isStringLiteralLike(expression)) {
								literals.push(expression);
							}
						}
					}
					else if (ts.isShorthandPropertyAssignment(property)) {
						const text = getNodeText(ts, property.name, ast);
						yield* generateStyleScopedClassReference(
							ctx,
							template,
							scriptLang,
							text,
							toSource(property.name.end - text.length),
						);
					}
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

export function* generateStyleScopedClassReference(
	ctx: TemplateCodegenContext,
	block: IRBlock,
	scriptLang: string,
	className: string,
	offset: number,
	fullStart = offset,
): Generator<Code> {
	if (!className) {
		yield `/** @type {${typeAliasRef(names.StyleScopedClasses, scriptLang)}['`;
		yield ['', 'template', offset, codeFeatures.completion];
		yield `']} */${endOfLine}`;
		return;
	}

	ctx.scopedClassReferences.push([className, offset]);

	yield `/** @type {${typeAliasRef(names.StyleScopedClasses, scriptLang)}[`;
	const boundary = yield* Boundary.start(
		block.name,
		fullStart,
		offset + className.length,
		codeFeatures.navigationAndCompletion,
	);
	yield `'`;
	yield* generateEscaped(
		className,
		block.name,
		offset,
		boundary.features,
		classNameEscapeRE,
	);
	yield `'`;
	yield boundary.end();
	yield `]} */${endOfLine}`;
}
