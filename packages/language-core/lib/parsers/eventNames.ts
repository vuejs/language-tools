import type * as ts from 'typescript';
import type { TextRange } from '../types';
import { collectBindingNames } from '../utils/collectBindings';
import { getStartEnd } from '../utils/shared';
import { getUnwrappedExpression } from './utils';

/** The name of an event as the code writes it, without the quotes. */
export interface EventName extends TextRange {
	/** Whether it is a string, not the name of a property. */
	isString: boolean;
}

/** The names of the events that `node`, the argument or the type argument of `defineEmits`, declares in place. */
export function* getDeclaredEventNames(
	ts: typeof import('typescript'),
	node: ts.Node,
	ast: ts.SourceFile,
): Generator<EventName> {
	if (ts.isTypeNode(node)) {
		if (ts.isParenthesizedTypeNode(node)) {
			yield* getDeclaredEventNames(ts, node.type, ast);
		}
		else if (ts.isIntersectionTypeNode(node)) {
			for (const type of node.types) {
				yield* getDeclaredEventNames(ts, type, ast);
			}
		}
		else if (ts.isFunctionTypeNode(node)) {
			yield* getSignatureEventNames(ts, node, ast);
		}
		else if (ts.isTypeLiteralNode(node)) {
			for (const member of node.members) {
				if (ts.isCallSignatureDeclaration(member)) {
					yield* getSignatureEventNames(ts, member, ast);
				}
				else if (member.name) {
					yield* getEventName(ts, member.name, ast, false);
				}
			}
		}
		return;
	}
	const arg = getUnwrappedExpression(ts, node);
	if (ts.isArrayLiteralExpression(arg)) {
		for (const element of arg.elements) {
			yield* getStringEventNames(ts, element, ast);
		}
	}
	else if (ts.isObjectLiteralExpression(arg)) {
		for (const property of arg.properties) {
			// `{ foo }` has the name of a variable, too
			if (property.name && !ts.isShorthandPropertyAssignment(property)) {
				yield* getEventName(ts, property.name, ast, false);
			}
		}
	}
}

/** The names of the events in the first parameter of a signature of `emit`: `(e: 'foo' | 'bar') => void`. */
export function* getSignatureEventNames(
	ts: typeof import('typescript'),
	{ parameters: [parameter] }: ts.SignatureDeclarationBase,
	ast: ts.SourceFile,
): Generator<EventName> {
	const type = parameter?.type;
	if (type) {
		for (const node of ts.isUnionTypeNode(type) ? type.types : [type]) {
			if (ts.isLiteralTypeNode(node)) {
				yield* getEventName(ts, node.literal, ast, true);
			}
		}
	}
}

/** The names of the events in the calls of `emit`, a variable of the top level, in `node`. */
export function* getEmittedEventNames(
	ts: typeof import('typescript'),
	node: ts.Node,
	emit: string,
	ast: ts.SourceFile,
): Generator<EventName> {
	if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && ts.idText(node.expression) === emit) {
		yield* getStringEventNames(ts, node.arguments[0], ast);
	}
	const children: ts.Node[] = [];
	ts.forEachChild(node, child => {
		children.push(child);
	});
	for (const child of children) {
		if (!declaresName(ts, child, emit)) {
			yield* getEmittedEventNames(ts, child, emit, ast);
		}
	}
}

/** The names of the events that the strings of `node` give, the first argument of `emit` or an item of an array. */
export function* getStringEventNames(
	ts: typeof import('typescript'),
	node: ts.Expression | undefined,
	ast: ts.SourceFile,
): Generator<EventName> {
	const value = node && getUnwrappedExpression(ts, node);
	if (!value) {
		return;
	}
	if (ts.isConditionalExpression(value)) {
		yield* getStringEventNames(ts, value.whenTrue, ast);
		yield* getStringEventNames(ts, value.whenFalse, ast);
	}
	else {
		yield* getEventName(ts, value, ast, true);
	}
}

function* getEventName(
	ts: typeof import('typescript'),
	node: ts.Node,
	ast: ts.SourceFile,
	isString: boolean,
): Generator<EventName> {
	const range = getStartEnd(ts, node, ast);
	if (ts.isIdentifier(node)) {
		if (!isString) {
			yield { ...range, isString };
		}
	}
	else if (ts.isStringLiteralLike(node)) {
		const name = { ...range, start: range.start + 1, end: range.end - 1, isString };
		// a name with an escape, or one that is still to be typed, has no place of its own
		if (node.text && ast.text.slice(name.start, name.end) === node.text) {
			yield name;
		}
	}
}

/** Whether `name` is a variable in the scope that `node` opens. */
function declaresName(ts: typeof import('typescript'), node: ts.Node, name: string): boolean {
	const declares = (node: ts.Node | undefined) => !!node && collectBindingNames(ts, node).includes(name);
	const declaresAny = (list: ts.Node | undefined) =>
		!!list && ts.isVariableDeclarationList(list) && list.declarations.some(node => declares(node.name));
	if (ts.isFunctionLike(node)) {
		return node.parameters.some(parameter => declares(parameter.name));
	}
	if (ts.isBlock(node)) {
		return node.statements.some(statement =>
			ts.isVariableStatement(statement)
				? declaresAny(statement.declarationList)
				: ts.isFunctionDeclaration(statement) && declares(statement.name)
		);
	}
	if (ts.isForStatement(node) || ts.isForOfStatement(node) || ts.isForInStatement(node)) {
		return declaresAny(node.initializer);
	}
	return ts.isCatchClause(node) && declares(node.variableDeclaration?.name);
}
