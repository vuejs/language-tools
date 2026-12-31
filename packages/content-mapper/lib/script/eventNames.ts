import { capitalize } from '@vue/shared';
import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import { identifierRE } from '../names.js';
import type { TypeScript } from '../types.js';
import { getStartEnd, isFunctionLike, isStringLiteralLike } from '../typescript/nodes.js';
import { collectBindingNames } from './bindingPatterns.js';
import { getUnwrappedExpression } from './scriptBindings.js';
import type { DefineEmits } from './scriptSetupRanges.js';

/** The name of an event where the code writes it, without the quotes. */
export interface EventName {
	start: number;
	end: number;
	/** The name itself, which the code can write with escapes. */
	text: string;
	isQuoted: boolean;
	/** The property that declares it, if one does: that of a type or of an object. */
	property?: 'type' | 'object';
}

/**
 * The name of an event as a property that all its places have in common: `@my-event`, `@myEvent` and `emit('my-event')`
 * lead to `myEvent`, and `my:event` to `my$event`, as TypeScript finds the references of a property by its name. None for a
 * name that no identifier can be made of.
 */
export function getEventKey(name: string): string | undefined {
	const key = name.split('-').filter(part => part).map((part, i) => i ? capitalize(part) : part).join('')
		.replaceAll(':', '$');
	return identifierRE.test(key) ? key : undefined;
}

/** Whether the event `name` can have another name. The one of a model has the name of the model, which would stay as it is. */
export function canRenameEvent(name: string) {
	return !name.startsWith('update:') && getEventKey(name) !== undefined;
}

/** The variables that emit the events of `defineEmits` in the template. */
export function getEmitVariables(defineEmits: DefineEmits | undefined): ReadonlySet<string> {
	return new Set(defineEmits && ['$emit', ...defineEmits.name ? [defineEmits.name] : []]);
}

/** The keys of the events that `defineEmits` declares in place. */
export function getDeclaredEventKeys(defineEmits: DefineEmits | undefined): ReadonlySet<string> {
	return new Set(defineEmits?.declaredNames.map(({ text }) => getEventKey(text)).filter(key => key !== undefined));
}

/** The names of the events that `node`, the argument or the type argument of `defineEmits`, declares in place. */
export function* getDeclaredEventNames(ts: TypeScript, node: ts.Node, ast: ts.SourceFile): Generator<EventName> {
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
			else if ('name' in member && member.name) {
				yield* getEventName(ts, member.name as ts.Node, ast, 'type');
			}
		}
	}
	else {
		const arg = getUnwrappedExpression(ts, node);
		if (ts.isArrayLiteralExpression(arg)) {
			for (const element of arg.elements) {
				yield* getStringEventNames(ts, element, ast);
			}
		}
		else if (ts.isObjectLiteralExpression(arg)) {
			for (const property of arg.properties) {
				// `{ foo }` has the name of a variable, too
				if (!ts.isShorthandPropertyAssignment(property) && !ts.isSpreadAssignment(property)) {
					yield* getEventName(ts, property.name, ast, 'object');
				}
			}
		}
	}
}

/** The names of the events in the first parameter of a signature of `emit`: `(e: 'foo' | 'bar') => void`. */
function* getSignatureEventNames(
	ts: TypeScript,
	{ parameters: [parameter] }: ts.SignatureDeclaration,
	ast: ts.SourceFile,
): Generator<EventName> {
	const type = parameter?.type;
	if (type) {
		for (const node of ts.isUnionTypeNode(type) ? type.types : [type]) {
			if (ts.isLiteralTypeNode(node)) {
				yield* getEventName(ts, node.literal, ast);
			}
		}
	}
}

/** The names of the events in the calls of `emit`, a variable of the top level, in `node`. */
export function* getEmittedEventNames(
	ts: TypeScript,
	node: ts.Node,
	emit: string,
	ast: ts.SourceFile,
): Generator<EventName> {
	if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === emit) {
		yield* getStringEventNames(ts, node.arguments[0], ast);
	}
	const children: ts.Node[] = [];
	node.forEachChild(child => {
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
	ts: TypeScript,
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
		yield* getEventName(ts, value, ast);
	}
}

function* getEventName(
	ts: TypeScript,
	node: ts.Node,
	ast: ts.SourceFile,
	property?: EventName['property'],
): Generator<EventName> {
	const { start, end } = getStartEnd(node, ast);
	if (property && ts.isIdentifier(node)) {
		yield { start, end, text: node.text, isQuoted: false, property };
	}
	// not one that is still to be typed
	else if (isStringLiteralLike(ts, node) && node.text) {
		yield { start: start + 1, end: end - 1, text: node.text, isQuoted: true, property };
	}
}

/** Whether `name` is a variable in the scope that `node` opens. */
function declaresName(ts: TypeScript, node: ts.Node, name: string): boolean {
	const declares = (node: ts.Node | undefined) => !!node && collectBindingNames(ts, node).includes(name);
	const declaresAny = (list: ts.Node | undefined) =>
		!!list && ts.isVariableDeclarationList(list) && list.declarations.some(node => declares(node.name));
	if (isFunctionLike(ts, node)) {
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
