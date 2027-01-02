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
	/** Whether the name is an identifier, as the key of an object can be, and not in a string. */
	isIdentifier: boolean,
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
	for (const list of forEachPropStyleScopedClassList(ts, facts, prop)) {
		yield* list.filter(([className, , , , isIdentifier]) => className || !isIdentifier);
	}
}

/**
 * The class names of `forEachPropStyleScopedClassReference` that an element gets together: those of one string, or of the
 * keys of one object. The blanks of an object where a key can stand are empty identifiers from `fullStart` to `offset`.
 */
export function* forEachPropStyleScopedClassList(
	ts: TypeScript,
	facts: { classBindings: Pick<TemplateScope['classBindings'], 'get'> },
	prop: CompilerDOM.ElementNode['props'][number],
): Generator<StyleScopedClassReference[]> {
	if (
		prop.type === CompilerDOM.NodeTypes.ATTRIBUTE
		&& prop.name === 'class'
		&& prop.value
	) {
		const [text, start] = normalizeAttributeValue(prop.value);
		yield getClassNames(text, offset => start + offset);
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

		for (const node of forEachNode(ast)) {
			if (
				!ts.isExpressionStatement(node)
				|| !ts.isParenthesizedExpression(node.expression)
			) {
				continue;
			}
			const { expression } = node.expression;
			for (const value of ts.isArrayLiteralExpression(expression) ? expression.elements : [expression]) {
				if (isStringLiteralLike(ts, value)) {
					yield readString(value);
				}
				else if (ts.isObjectLiteralExpression(value)) {
					const starts = [...value.properties.map(({ pos }) => pos), value.properties.end];
					yield [...value.properties.flatMap(readKey), ...starts.map(readBlanks)];
				}
			}
		}

		function readString(literal: ts.StringLiteral | ts.NoSubstitutionTemplateLiteral) {
			// as it is written: in `literal.text`, an escape and the line end `\r\n` of a template literal are one character
			const start = literal.getStart(ast) + 1;
			return getClassNames(ast.text.slice(start, literal.end - 1), offset => toSource(start + offset));
		}

		function readKey(property: ts.ObjectLiteralElementLike): StyleScopedClassReference[] {
			if (ts.isShorthandPropertyAssignment(property)) {
				// the name is also the value, which maps to it
				return [readName(property.name as ts.Identifier, SpanMapKind.Atom)];
			}
			if (ts.isPropertyAssignment(property)) {
				const { name } = property;
				if (ts.isIdentifier(name)) {
					return [readName(name)];
				}
				const literal = ts.isComputedPropertyName(name) ? name.expression : name;
				if (isStringLiteralLike(ts, literal)) {
					return readString(literal);
				}
			}
			return [];
		}

		function readBlanks(start: number): StyleScopedClassReference {
			return ['', toSource(ts.skipTrivia(ast.text, start)), toSource(start), undefined, true];
		}

		function readName(name: ts.Identifier, kind?: SpanMapKind): StyleScopedClassReference {
			const text = getNodeText(name, ast);
			const offset = toSource(name.end - text.length);
			return [text, offset, offset, kind, true];
		}
	}
}

function getClassNames(content: string, toSource: (offset: number) => number) {
	const classNames: StyleScopedClassReference[] = [];
	let offset = 0;
	for (const className of content.split(/[\t\n\f\r ]/)) {
		classNames.push([className, toSource(offset), toSource(offset), undefined, false]);
		offset += className.length + 1;
	}
	return classNames;
}
