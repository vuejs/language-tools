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

/**
 * The elements with a default of the destructure of `defineProps`, by prop name. Such a default is the value, which the
 * generated code gives as a function that returns it.
 */
export function findDestructuredDefaults(ts: TypeScript, sourceFile: SourceFile) {
	const macros = getMacroNames(ts, sourceFile, 'defineProps');
	const pattern = findVariable(
		ts,
		getSetupStatements(ts, sourceFile),
		({ name, initializer }) => ts.isObjectBindingPattern(name) && !!initializer && isCallOf(ts, initializer, macros),
	)?.name;
	const result = new Map<string, Node>();
	for (const element of pattern && ts.isObjectBindingPattern(pattern) ? pattern.elements : []) {
		const name = element.propertyName ?? element.name;
		const key = name && getPropertyKey(ts, name);
		if (element.initializer && key !== undefined) {
			result.set(key, element);
		}
	}
	return result;
}

/** The key that `name` gives a property, also in quotes (`'key'`, `['key']`); `undefined` where only its value tells. */
export function getPropertyKey(ts: TypeScript, name: Node): string | undefined {
	const literal = ts.isComputedPropertyName(name) ? name.expression : name;
	return ts.isIdentifier(name) ? name.text : ts.isStringLiteralLikeNode(literal) ? literal.text : undefined;
}

/** What declares the events in the `defineEmits` of a Vue file: its type argument, otherwise its options. */
export function findEmitsDeclaration(ts: TypeScript, sourceFile: SourceFile): Node | undefined {
	const macros = getMacroNames(ts, sourceFile, 'defineEmits');
	// the code of the user does not name every call, and the generated code repeats one that it does not name
	const call = findVariable(
		ts,
		[...getSetupStatements(ts, sourceFile), ...getGeneratedStatements(ts, sourceFile)],
		({ initializer }) => !!initializer && isCallOf(ts, initializer, macros),
	)?.initializer as CallExpression | undefined;
	return call?.typeArguments?.[0] ?? call?.arguments[0];
}

/** The calls of `defineModel` in a Vue file, whose events replace those of the `emits` option of its `<script>`. */
export function findModels(ts: TypeScript, sourceFile: SourceFile): CallExpression[] {
	const macros = getMacroNames(ts, sourceFile, 'defineModel');
	return getSetupStatements(ts, sourceFile)
		.flatMap((statement): (Node | undefined)[] =>
			ts.isExpressionStatement(statement)
				? [statement.expression]
				: ts.isVariableStatement(statement)
				? statement.declarationList.declarations.map(({ initializer }) => initializer)
				: []
		)
		.filter((node): node is CallExpression => !!node && isCallOf(ts, node, macros));
}

/**
 * What the user gives the options of the script setup component of a Vue file as: the argument of `defineOptions`, then
 * the component of the `<script>` beside it, whose options Vue spreads before those.
 */
export function findOptionsDeclarations(ts: TypeScript, sourceFile: SourceFile): Node[] {
	const macros = getMacroNames(ts, sourceFile, 'defineOptions');
	const defineOptions = getSetupStatements(ts, sourceFile).flatMap(statement =>
		ts.isExpressionStatement(statement) && isCallOf(ts, statement.expression, macros)
			? statement.expression.arguments.slice(0, 1)
			: []
	);
	// the component of `<script>` is a variable where the code does not show all of its options, and otherwise the first
	// argument of the call that has the setup function
	const self = findVariable(ts, sourceFile.statements, isNamed(ts, '__VLS_self'))?.initializer;
	const scope = findVariable(ts, sourceFile.statements, isNamed(ts, '__VLS_handle'))?.initializer;
	const script = self ? [self] : scope && ts.isCallExpression(scope) ? scope.arguments.slice(0, 1) : [];
	return [...defineOptions, ...script];
}

/** The names of the macro `name` in a Vue file. */
function getMacroNames(ts: TypeScript, sourceFile: SourceFile, name: string) {
	// the content mapper declares the macros that the file does not import, under the names of the compiler options
	const names = new Set([name]);
	for (const statement of sourceFile.statements) {
		for (const declaration of ts.isVariableStatement(statement) ? statement.declarationList.declarations : []) {
			if (ts.isObjectBindingPattern(declaration.name)) {
				for (const element of declaration.name.elements) {
					if (element.propertyName?.getText() === name) {
						names.add(element.name!.getText());
					}
				}
			}
		}
	}
	return names;
}

function isCallOf(ts: TypeScript, node: Node, names: Set<string>): node is CallExpression {
	return ts.isCallExpression(node) && ts.isIdentifier(node.expression) && names.has(node.expression.text);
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
function getGeneratedStatements(ts: TypeScript, sourceFile: SourceFile): readonly Statement[] {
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
 * that expression or a block of a single `return` of it, unless the prop takes the function itself, otherwise the value
 * as written; for a shorthand, its name; for an element of a destructure, its default.
 * `undefined` for any other node, such as a spread, an accessor or a shorthand that spans more than its name, which is
 * not valid in an object (`key = value`, `key?`, `key!`, `readonly key`).
 */
export function resolveDefaultOptionExpression(
	ts: Pick<
		TypeScript,
		| 'isArrowFunction'
		| 'isBindingElement'
		| 'isBlock'
		| 'isFunctionExpression'
		| 'isMethodDeclaration'
		| 'isParenthesizedExpression'
		| 'isPropertyAssignment'
		| 'isReturnStatement'
		| 'isShorthandPropertyAssignment'
	>,
	member: Node,
	isFunctionProp: boolean,
): Node | undefined {
	if (ts.isBindingElement(member)) {
		return member.initializer;
	}
	const _default = ts.isPropertyAssignment(member)
		? member.initializer
		: ts.isShorthandPropertyAssignment(member)
		? member.name.pos === member.pos && member.name.end === member.end ? member.name : undefined
		: ts.isMethodDeclaration(member)
		? member
		: undefined;
	if (!_default || isFunctionProp) {
		return _default;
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
