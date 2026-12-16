import type { Node, ObjectLiteralElementLike, SourceFile, Statement } from 'typescript/ast' with {
	'resolution-mode': 'import',
};
import type { TypeScript } from './types';

/**
 * The variable whose type has the `default` options of the props of the script setup component of a Vue file, if any
 * prop has one. The content mapper declares it beside the code of script setup: at the top level of the generated
 * code, or in the setup function of a component that is generic or has a `<script>` too.
 */
export function findPropDefaults(ts: TypeScript, sourceFile: SourceFile): Node | undefined {
	let setup = findVariable(ts, sourceFile.statements, '__VLS_setup')?.initializer;
	// `(async () => {})()`
	while (setup && (ts.isCallExpression(setup) || ts.isParenthesizedExpression(setup))) {
		setup = setup.expression;
	}
	const statements = setup && ts.isArrowFunction(setup) && ts.isBlock(setup.body)
		? setup.body.statements
		: sourceFile.statements;
	return findVariable(ts, statements, '__VLS_propDefaults')?.name;
}

function findVariable(ts: TypeScript, statements: readonly Statement[], name: string) {
	for (const statement of statements) {
		if (ts.isVariableStatement(statement)) {
			for (const declaration of statement.declarationList.declarations) {
				if (ts.isIdentifier(declaration.name) && declaration.name.text === name) {
					return declaration;
				}
			}
		}
	}
}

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
