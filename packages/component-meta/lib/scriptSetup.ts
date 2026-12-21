import type { CallExpression, Node, SourceFile, Statement, VariableDeclaration } from 'typescript/ast' with {
	'resolution-mode': 'import',
};
import type { TypeScript } from './types.js';

/**
 * The variable whose type has the `default` options of the props of the script setup component of a Vue file, if any
 * prop has one.
 */
export function findPropDefaults(ts: TypeScript, sourceFile: SourceFile): Node | undefined {
	return findVariable(ts, getGeneratedStatements(ts, sourceFile), isNamed(ts, '__VLS_propDefaults'))?.name;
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
	// the code of the user does not name every call, and the generated code repeats one that it does not name
	const call = findVariable(
		ts,
		[...getSetupStatements(ts, sourceFile), ...getGeneratedStatements(ts, sourceFile)],
		({ initializer }) =>
			!!initializer && ts.isCallExpression(initializer) && ts.isIdentifier(initializer.expression)
			&& macros.has(initializer.expression.text),
	)?.initializer as CallExpression | undefined;
	return call?.typeArguments?.[0] ?? call?.arguments[0];
}

/**
 * The statements of the code of script setup in the code that the content mapper generates: at the top level, or in
 * the setup function of a component that is generic or has a `<script>` too.
 */
function getSetupStatements(ts: TypeScript, sourceFile: SourceFile): readonly Statement[] {
	return getBodyStatements(ts, getSetupFunction(ts, sourceFile)) ?? sourceFile.statements;
}

/**
 * The statements that the content mapper generates for a script setup component, after the code of the user: in a
 * scope of their own, which is a function after that code, at the top level or, of a generic component, in its setup
 * function; or the function that the setup function of a component with a `<script>` too returns.
 */
export function getGeneratedStatements(ts: TypeScript, sourceFile: SourceFile): readonly Statement[] {
	const setupStatements = getSetupStatements(ts, sourceFile);
	const last = setupStatements.at(-1);
	// `return async () => {}`
	const returned = last && ts.isReturnStatement(last) && getBodyStatements(ts, last.expression);
	if (returned) {
		return returned;
	}
	// `const __VLS_handle = (() => {})()`
	const scope = findVariable(ts, setupStatements, isNamed(ts, '__VLS_handle'))?.initializer;
	return getBodyStatements(ts, scope && getCallee(ts, scope)) ?? setupStatements;
}

/** The setup function of a component that is generic or has a `<script>` too. */
function getSetupFunction(ts: TypeScript, sourceFile: SourceFile): Node | undefined {
	const scope = findVariable(ts, sourceFile.statements, isNamed(ts, '__VLS_handle'))?.initializer;
	if (!scope) {
		return;
	}
	// `const __VLS_handle = (null! as __VLS_helpers.__VLS_Values).setupScope(…, async () => {})`
	if (
		ts.isCallExpression(scope) && ts.isPropertyAccessExpression(scope.expression)
		&& scope.expression.name.text === 'setupScope'
	) {
		return scope.arguments.at(-1);
	}
	// of a generic component: `const __VLS_handle = async () => {}`, with a `<script>` too
	// `const __VLS_handle = ((__VLS_self) => async () => {})(…)`
	const callee = getCallee(ts, scope);
	return callee === scope
		? scope
		: ts.isArrowFunction(callee) && ts.isArrowFunction(callee.body)
		? callee.body
		: undefined;
}

/** The function that the call `node` calls, without its parentheses. */
function getCallee(ts: TypeScript, node: Node): Node {
	while (ts.isCallExpression(node) || ts.isParenthesizedExpression(node)) {
		node = node.expression;
	}
	return node;
}

function getBodyStatements(ts: TypeScript, node: Node | undefined): readonly Statement[] | undefined {
	return node && ts.isArrowFunction(node) && ts.isBlock(node.body) ? node.body.statements : undefined;
}

export function isNamed(ts: TypeScript, ...names: string[]) {
	return (declaration: VariableDeclaration) =>
		ts.isIdentifier(declaration.name) && names.includes(declaration.name.text);
}

export function findVariable(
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
