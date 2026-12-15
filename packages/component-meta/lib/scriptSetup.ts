import type { Node, ObjectLiteralElementLike } from 'typescript/ast' with { 'resolution-mode': 'import' };
import type { TypeScript } from './types';

/**
 * The value that a default member (`key: value` or `key() {}`) gives: what a function returns when its body is that
 * expression or a block of a single `return` of it, otherwise the value as written. `undefined` for a member that gives
 * no value (a spread, a shorthand or an accessor).
 */
export function resolveDefaultOptionExpression(
	ts: Pick<
		TypeScript,
		| 'isArrowFunction'
		| 'isBlock'
		| 'isFunctionExpression'
		| 'isMethodDeclaration'
		| 'isParenthesizedExpression'
		| 'isPropertyAssignment'
		| 'isReturnStatement'
	>,
	member: ObjectLiteralElementLike,
): Node | undefined {
	const _default = ts.isPropertyAssignment(member)
		? member.initializer
		: ts.isMethodDeclaration(member)
		? member
		: undefined;
	if (!_default) {
		return;
	}
	if (
		(ts.isArrowFunction(_default) || ts.isFunctionExpression(_default) || ts.isMethodDeclaration(_default))
		&& _default.body
	) {
		if (ts.isBlock(_default.body)) {
			const [statement, ...rest] = _default.body.statements;
			return statement && !rest.length && ts.isReturnStatement(statement) && statement.expression
				? statement.expression
				: _default;
		}
		else if (ts.isParenthesizedExpression(_default.body)) {
			return _default.body.expression;
		}
		else {
			return _default.body;
		}
	}
	return _default;
}
