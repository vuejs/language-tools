import type { CallExpression, Node, SourceFile, Statement, VariableDeclaration } from 'typescript/ast' with {
	'resolution-mode': 'import',
};
import type { TypeScript } from './types.js';

/**
 * The variable whose type has the `default` options of the props of the script setup component of a Vue file, if any
 * prop has one.
 */
export function findPropDefaults(ts: TypeScript, sourceFile: SourceFile): Node | undefined {
	return findVariable(ts, getSetupStatements(ts, sourceFile), isNamed(ts, '__VLS_propDefaults'))?.name;
}

/** What declares the events in the `defineEmits` of a Vue file: its type argument, otherwise its options. */
export function findEmitsDeclaration(ts: TypeScript, sourceFile: SourceFile): Node | undefined {
	// the content mapper declares the macros that the file does not import, under the names of the compiler options
	const macros = new Set(['defineEmits']);
	findVariable(ts, sourceFile.statements, ({ name }) => {
		if (ts.isObjectBindingPattern(name)) {
			for (const element of name.elements) {
				if (element.propertyName?.getText() === 'defineEmits') {
					macros.add(element.name!.getText());
				}
			}
		}
		return false;
	});
	const call = findVariable(
		ts,
		getSetupStatements(ts, sourceFile),
		({ initializer }) =>
			!!initializer && ts.isCallExpression(initializer) && ts.isIdentifier(initializer.expression)
			&& macros.has(initializer.expression.text),
	)?.initializer as CallExpression | undefined;
	return call?.typeArguments?.[0] ?? call?.arguments[0];
}

/**
 * The statements that the content mapper generates for the code of script setup: at the top level of the generated
 * code, or in the setup function of a component that is generic or has a `<script>` too.
 */
function getSetupStatements(ts: TypeScript, sourceFile: SourceFile): readonly Statement[] {
	let setup = findVariable(ts, sourceFile.statements, isNamed(ts, '__VLS_setup'))?.initializer;
	// `(async () => {})()`
	while (setup && (ts.isCallExpression(setup) || ts.isParenthesizedExpression(setup))) {
		setup = setup.expression;
	}
	return setup && ts.isArrowFunction(setup) && ts.isBlock(setup.body)
		? setup.body.statements
		: sourceFile.statements;
}

function isNamed(ts: TypeScript, name: string) {
	return (declaration: VariableDeclaration) => ts.isIdentifier(declaration.name) && declaration.name.text === name;
}

function findVariable(
	ts: TypeScript,
	statements: readonly Statement[],
	test: (declaration: VariableDeclaration) => boolean,
) {
	for (const statement of statements) {
		if (ts.isVariableStatement(statement)) {
			for (const declaration of statement.declarationList.declarations) {
				if (test(declaration)) {
					return declaration;
				}
			}
		}
	}
}

/**
 * The value that a default member (`key: value`, `key` or `key() {}`) gives: what a function returns when its body is
 * that expression or a block of a single `return` of it, otherwise the value as written; for a shorthand, its name.
 * `undefined` for any other node, such as a spread, an accessor or a shorthand that spans more than its name, which is
 * not valid in an object (`key = value`, `key?`, `key!`, `readonly key`).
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
		| 'isShorthandPropertyAssignment'
	>,
	member: Node,
): Node | undefined {
	const _default = ts.isPropertyAssignment(member)
		? member.initializer
		: ts.isShorthandPropertyAssignment(member)
		? member.name.pos === member.pos && member.name.end === member.end ? member.name : undefined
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
