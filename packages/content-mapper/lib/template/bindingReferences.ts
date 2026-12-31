import { isGloballyAllowed, makeMap } from '@vue/shared';
import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import { collectBindingNames } from '../script/bindingPatterns.js';
import type { TypeScript } from '../types.js';
import { getMissingItems } from '../typescript/nodes.js';
import { forEachNode } from '../typescript/typescriptAST.js';

/** The scopes of the locals that template expressions declare around the identifiers they reference. */
export interface ExpressionScopes {
	scopes: readonly ReadonlySet<string>[];
	scope(): ExpressionScope;
}

export interface ExpressionScope extends Set<string> {
	declare(...names: string[]): void;
	end(): void;
}

// https://github.com/vuejs/core/blob/fb0c3ca519f1fccf52049cd6b8db3a67a669afe9/packages/compiler-core/src/transforms/transformExpression.ts#L47
export const isLiteralWhitelisted = /*@__PURE__*/ makeMap('true,false,null,this');

export interface DeclarationItem {
	id: ts.Identifier;
	isShorthand: boolean;
	isNarrowing: boolean;
	skipped: boolean;
	inTypeQuery: boolean;
	isNewOperand: boolean;
}

/**
 * An empty place where the code may go on with a name and parses as it is: where the statements of a block or a case
 * clause may go on, where an argument or array element is missing, or where a statement or `yield` leaves out its value.
 */
export interface MissingItem {
	/** What goes there: a statement, an argument or array element, or a value. */
	missing: 'statement' | 'item' | 'value';
	/** The node that has the place: of a statement, the block or case clause that holds it. */
	node: ts.Node;
	/** The start of the place, which takes the blanks and comments up to the next token. */
	pos: number;
}

/**
 * An expression or a statement, before what it holds: a name may be typed before and after it, in the scopes around it,
 * whether its first and last tokens are names or not.
 */
export interface EdgesItem {
	edgesOf: ts.Node;
}

/** A place of a key in an object literal, other than the name of a shorthand property, a literal and the inside of brackets. */
export interface KeyItem {
	/** The start of the place, after the token before it. */
	keyPos: number;
	/** The end of the key that is a name, or else of the blanks and comments. */
	end: number;
}

export type ReferenceItem = DeclarationItem | MissingItem | EdgesItem | KeyItem;

export function* forEachDeclarations(
	ts: TypeScript,
	node: ts.Node,
	ast: ts.SourceFile,
	ctx: ExpressionScopes,
	scope: ExpressionScope,
	inNarrowing: boolean,
): Generator<ReferenceItem> {
	if (ts.isExpression(node) || ts.isStatement(node)) {
		yield { edgesOf: node };
	}
	if (ts.isIdentifier(node)) {
		yield {
			id: node,
			isShorthand: false,
			isNarrowing: inNarrowing,
			skipped: shouldIdentifierSkipped(ctx, node.text),
			inTypeQuery: false,
			isNewOperand: false,
		};
	}
	else if (ts.isShorthandPropertyAssignment(node)) {
		const id = node.name as ts.Identifier;
		yield {
			id,
			isShorthand: true,
			isNarrowing: inNarrowing,
			skipped: shouldIdentifierSkipped(ctx, id.text),
			inTypeQuery: false,
			isNewOperand: false,
		};
	}
	else if (ts.isPropertyAccessExpression(node)) {
		yield* forEachDeclarations(ts, node.expression, ast, ctx, scope, true);
	}
	else if (ts.isElementAccessExpression(node)) {
		yield* forEachDeclarations(ts, node.expression, ast, ctx, scope, true);
		yield* forEachDeclarations(ts, node.argumentExpression, ast, ctx, scope, false);
	}
	else if (ts.isCallExpression(node)) {
		yield* forEachDeclarations(ts, node.expression, ast, ctx, scope, false);
		if (node.typeArguments) {
			for (const typeArg of node.typeArguments) {
				yield* forEachDeclarationsInTypeNode(ts, typeArg, ast, ctx, scope);
			}
		}
		yield* forEachDeclarationsInList(ts, node, node.arguments, ast, ctx, scope, inNarrowing);
	}
	else if (ts.isNewExpression(node)) {
		if (ts.isIdentifier(node.expression)) {
			yield { edgesOf: node.expression };
			yield {
				id: node.expression,
				isShorthand: false,
				isNarrowing: false,
				skipped: shouldIdentifierSkipped(ctx, node.expression.text),
				inTypeQuery: false,
				isNewOperand: true,
			};
		}
		else {
			yield* forEachDeclarations(ts, node.expression, ast, ctx, scope, false);
		}
		if (node.typeArguments) {
			for (const typeArg of node.typeArguments) {
				yield* forEachDeclarationsInTypeNode(ts, typeArg, ast, ctx, scope);
			}
		}
		if (node.arguments) {
			yield* forEachDeclarationsInList(ts, node, node.arguments, ast, ctx, scope, inNarrowing);
		}
	}
	else if (ts.isTaggedTemplateExpression(node)) {
		yield* forEachDeclarations(ts, node.tag, ast, ctx, scope, false);
		yield* forEachDeclarations(ts, node.template, ast, ctx, scope, inNarrowing);
	}
	else if (ts.isParenthesizedExpression(node)) {
		yield* forEachDeclarations(ts, node.expression, ast, ctx, scope, inNarrowing);
	}
	else if (ts.isNonNullExpression(node)) {
		yield* forEachDeclarations(ts, node.expression, ast, ctx, scope, inNarrowing);
	}
	else if (ts.isTypeAssertion(node)) {
		yield* forEachDeclarationsInTypeNode(ts, node.type, ast, ctx, scope);
		yield* forEachDeclarations(ts, node.expression, ast, ctx, scope, inNarrowing);
	}
	else if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) {
		yield* forEachDeclarations(ts, node.expression, ast, ctx, scope, inNarrowing);
		yield* forEachDeclarationsInTypeNode(ts, node.type, ast, ctx, scope);
	}
	else if (ts.isBinaryExpression(node)) {
		const isLogical = node.operatorToken.kind === ts.SyntaxKind.BarBarToken
			|| node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
			|| node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken;
		const isAssignment = node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment
			&& node.operatorToken.kind <= ts.SyntaxKind.LastAssignment;
		const isEquality = node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken
			|| node.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken
			|| node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsToken
			|| node.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsToken;
		const isInstanceof = node.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword;
		const isIn = node.operatorToken.kind === ts.SyntaxKind.InKeyword;
		if (node.operatorToken.kind === ts.SyntaxKind.CommaToken) {
			yield* forEachDeclarations(ts, node.left, ast, ctx, scope, false);
			yield* forEachDeclarations(ts, node.right, ast, ctx, scope, inNarrowing);
		}
		else if (isLogical) {
			yield* forEachNarrowedBy(ts, node.left, ast, ctx, scope, function*() {
				yield* forEachDeclarations(ts, node.right, ast, ctx, scope, inNarrowing);
			});
		}
		else if (isAssignment) {
			yield* forEachDeclarationsInAssignmentTarget(ts, node.left, ast, ctx, scope);
			yield* forEachDeclarations(ts, node.right, ast, ctx, scope, false);
		}
		else {
			yield* forEachDeclarations(ts, node.left, ast, ctx, scope, isEquality || isInstanceof);
			yield* forEachDeclarations(ts, node.right, ast, ctx, scope, isEquality || isIn);
		}
	}
	else if (ts.isConditionalExpression(node)) {
		yield* forEachNarrowedBy(ts, node.condition, ast, ctx, scope, function*() {
			yield* forEachDeclarations(ts, node.whenTrue, ast, ctx, scope, false);
			// without its `:`, TypeScript reads no expression after it, but invents a missing name: an access written
			// for that name would be the next expression, the one the parse does not take (`a ? b` 'name')
			if (node.colonToken.end > node.colonToken.pos) {
				yield* forEachDeclarations(ts, node.whenFalse, ast, ctx, scope, false);
			}
		});
	}
	else if (ts.isPrefixUnaryExpression(node)) {
		yield* forEachDeclarations(
			ts,
			node.operand,
			ast,
			ctx,
			scope,
			node.operator === ts.SyntaxKind.ExclamationToken
				|| node.operator === ts.SyntaxKind.PlusPlusToken
				|| node.operator === ts.SyntaxKind.MinusMinusToken,
		);
	}
	else if (ts.isPostfixUnaryExpression(node)) {
		yield* forEachDeclarations(ts, node.operand, ast, ctx, scope, true);
	}
	else if (isDeleteExpression(ts, node)) {
		yield* forEachDeclarations(ts, node.expression, ast, ctx, scope, true);
	}
	else if (ts.isTypeOfExpression(node)) {
		yield* forEachDeclarations(ts, node.expression, ast, ctx, scope, true);
	}
	else if (ts.isVariableDeclaration(node)) {
		scope.declare(...collectBindingNames(ts, node.name));
		yield* forEachDeclarationsInBinding(ts, node, ast, ctx, scope);
	}
	else if (ts.isArrayBindingPattern(node) || ts.isObjectBindingPattern(node)) {
		for (const element of node.elements) {
			if (ts.isBindingElement(element)) {
				yield* forEachDeclarationsInBinding(ts, element, ast, ctx, scope);
			}
		}
	}
	else if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
		yield* forEachDeclarationsInFunction(ts, node, ast, ctx);
	}
	else if (ts.isFunctionDeclaration(node)) {
		if (node.name) {
			scope.declare(node.name.text);
		}
		yield* forEachDeclarationsInFunction(ts, node, ast, ctx);
	}
	else if (ts.isClassDeclaration(node)) {
		if (node.name) {
			scope.declare(node.name.text);
		}
		yield* forEachDeclarationsInClass(ts, node, ast, ctx, scope);
	}
	else if (ts.isClassExpression(node)) {
		const classScope = ctx.scope();
		if (node.name) {
			classScope.declare(node.name.text);
		}
		yield* forEachDeclarationsInClass(ts, node, ast, ctx, classScope);
		classScope.end();
	}
	else if (ts.isObjectLiteralExpression(node)) {
		yield* forEachKey(ts, node, ast);
		for (const prop of node.properties) {
			if (ts.isPropertyAssignment(prop)) {
				// fix https://github.com/vuejs/language-tools/issues/1176
				if (ts.isComputedPropertyName(prop.name)) {
					yield* forEachDeclarations(ts, prop.name.expression, ast, ctx, scope, false);
				}
				yield* forEachDeclarations(ts, prop.initializer, ast, ctx, scope, false);
			}
			// fix https://github.com/vuejs/language-tools/issues/1156
			else if (ts.isShorthandPropertyAssignment(prop)) {
				yield* forEachDeclarations(ts, prop, ast, ctx, scope, false);
			}
			// fix https://github.com/vuejs/language-tools/issues/1148#issuecomment-1094378126
			else if (ts.isSpreadAssignment(prop)) {
				// TODO: cannot report "Spread types may only be created from object types.ts(2698)"
				yield* forEachDeclarations(ts, prop.expression, ast, ctx, scope, false);
			}
			// fix https://github.com/vuejs/language-tools/issues/4604
			else if (ts.isFunctionLikeDeclaration(prop) && prop.body) {
				if (prop.name && ts.isComputedPropertyName(prop.name)) {
					yield* forEachDeclarations(ts, prop.name.expression, ast, ctx, scope, false);
				}
				yield* forEachDeclarationsInFunction(ts, prop, ast, ctx);
			}
		}
	}
	// fix https://github.com/vuejs/language-tools/issues/1422
	else if (ts.isTypeNode(node)) {
		yield* forEachDeclarationsInTypeNode(ts, node, ast, ctx, scope);
	}
	else if (ts.isBlock(node)) {
		const scope = ctx.scope();
		predeclareFunctionDeclarations(ts, node.statements, scope);
		for (const child of forEachNode(node)) {
			yield* forEachDeclarations(ts, child, ast, ctx, scope, false);
		}
		if (statementsGoOn(ts, ast, node.statements)) {
			yield { missing: 'statement', node, pos: node.statements.end };
		}
		scope.end();
	}
	else if (ts.isForOfStatement(node) || ts.isForInStatement(node)) {
		const scope = ctx.scope();
		const declarations = ts.isVariableDeclarationList(node.initializer) ? node.initializer.declarations : undefined;
		if (declarations) {
			for (const decl of declarations) {
				if (decl.initializer) {
					yield* forEachDeclarations(ts, decl.initializer, ast, ctx, scope, false);
				}
			}
		}
		else {
			yield* forEachDeclarationsInAssignmentTarget(ts, node.initializer, ast, ctx, scope);
		}
		// The source resolves before the loop bindings are in scope (`for (const x of x)` reads the outer `x`).
		yield* forEachDeclarations(ts, node.expression, ast, ctx, scope, false);
		if (declarations) {
			for (const decl of declarations) {
				scope.declare(...collectBindingNames(ts, decl.name));
			}
		}
		yield* forEachDeclarations(ts, node.statement, ast, ctx, scope, false);
		scope.end();
	}
	else if (ts.isIfStatement(node)) {
		yield* forEachNarrowedBy(ts, node.expression, ast, ctx, scope, function*() {
			yield* forEachDeclarations(ts, node.thenStatement, ast, ctx, scope, false);
			if (node.elseStatement) {
				yield* forEachDeclarations(ts, node.elseStatement, ast, ctx, scope, false);
			}
		});
	}
	else if (isWhileStatement(ts, node)) {
		yield* forEachNarrowedBy(ts, node.expression, ast, ctx, scope, function*() {
			yield* forEachDeclarations(ts, node.statement, ast, ctx, scope, false);
		});
	}
	else if (isDoStatement(ts, node)) {
		yield* forEachDeclarations(ts, node.statement, ast, ctx, scope, false);
		yield* forEachDeclarations(ts, node.expression, ast, ctx, scope, true);
	}
	else if (ts.isForStatement(node)) {
		const scope = ctx.scope();
		if (node.initializer) {
			if (ts.isVariableDeclarationList(node.initializer)) {
				for (const decl of node.initializer.declarations) {
					scope.declare(...collectBindingNames(ts, decl.name));
					if (decl.initializer) {
						yield* forEachDeclarations(ts, decl.initializer, ast, ctx, scope, false);
					}
				}
			}
			else {
				yield* forEachDeclarations(ts, node.initializer, ast, ctx, scope, false);
			}
		}
		yield* forEachNarrowedBy(ts, node.condition, ast, ctx, scope, function*() {
			if (node.incrementor) {
				yield* forEachDeclarations(ts, node.incrementor, ast, ctx, scope, false);
			}
			yield* forEachDeclarations(ts, node.statement, ast, ctx, scope, false);
		});
		// the initializer, condition and incrementor that it leaves out, each after the token before it
		let pos = ts.skipTrivia(ast.text, node.getStart(ast) + 'for'.length);
		for (const [part, token] of [[node.initializer, '('], [node.condition, ';'], [node.incrementor, ';']] as const) {
			pos = ts.skipTrivia(ast.text, pos);
			if (ast.text[pos] !== token) {
				break;
			}
			pos++;
			if (part) {
				pos = part.end;
			}
			else {
				yield { missing: 'value', node, pos };
			}
		}
		scope.end();
	}
	else if (ts.isReturnStatement(node) || ts.isYieldExpression(node)) {
		if (node.expression) {
			yield* forEachDeclarations(ts, node.expression, ast, ctx, scope, false);
		}
		else {
			// the value goes after a blank, as a name right after the keyword would be part of it
			const end = node.getStart(ast) + (ts.isReturnStatement(node) ? 'return' : 'yield').length;
			if (/\s/.test(ast.text[end] ?? '')) {
				yield { missing: 'value', node, pos: end + 1 };
			}
		}
	}
	else if (ts.isSwitchStatement(node)) {
		predeclareFunctionDeclarations(ts, node.caseBlock.clauses.flatMap(clause => [...clause.statements]), scope);
		yield* forEachNarrowedBy(ts, node.expression, ast, ctx, scope, function*() {
			for (const clause of node.caseBlock.clauses) {
				if (ts.isCaseClause(clause)) {
					yield* forEachDeclarations(ts, clause.expression, ast, ctx, scope, false);
				}
				for (const statement of clause.statements) {
					yield* forEachDeclarations(ts, statement, ast, ctx, scope, false);
				}
				if (statementsGoOn(ts, ast, clause.statements)) {
					yield { missing: 'statement', node: clause, pos: clause.statements.end };
				}
			}
		});
	}
	else if (ts.isLabeledStatement(node)) {
		yield* forEachDeclarations(ts, node.statement, ast, ctx, scope, false);
	}
	else if (isBreakOrContinueStatement(ts, node)) {
		// break/continue labels are not bindings.
	}
	else if (ts.isMetaProperty(node)) {
		// `new.target` / `import.meta` are not bindings.
	}
	else if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) {
		yield* forEachDeclarationsInTypeNode(ts, node, ast, ctx, scope);
	}
	else if (ts.isEnumDeclaration(node)) {
		scope.declare(node.name.text);
		for (const member of node.members) {
			if (member.initializer) {
				yield* forEachDeclarations(ts, member.initializer, ast, ctx, scope, false);
			}
		}
	}
	else if (ts.isModuleDeclaration(node)) {
		if (node.body && ts.isModuleBlock(node.body)) {
			const scope = ctx.scope();
			predeclareFunctionDeclarations(ts, node.body.statements, scope);
			for (const statement of node.body.statements) {
				yield* forEachDeclarations(ts, statement, ast, ctx, scope, false);
			}
			scope.end();
		}
		else if (node.body && ts.isModuleDeclaration(node.body)) {
			yield* forEachDeclarations(ts, node.body, ast, ctx, scope, false);
		}
	}
	else if (ts.isCatchClause(node)) {
		const scope = ctx.scope();
		if (node.variableDeclaration) {
			yield* forEachDeclarations(ts, node.variableDeclaration, ast, ctx, scope, false);
		}
		if (node.block) {
			yield* forEachDeclarations(ts, node.block, ast, ctx, scope, false);
		}
		scope.end();
	}
	else if (ts.isSourceFile(node)) {
		predeclareFunctionDeclarations(ts, node.statements, scope);
		for (const statement of node.statements) {
			yield* forEachDeclarations(ts, statement, ast, ctx, scope, inNarrowing);
		}
	}
	else if (ts.isArrayLiteralExpression(node)) {
		yield* forEachDeclarationsInList(ts, node, node.elements, ast, ctx, scope, false);
	}
	else if (ts.isExpressionStatement(node)) {
		yield* forEachDeclarations(ts, node.expression, ast, ctx, scope, inNarrowing);
	}
	else {
		for (const child of forEachNode(node)) {
			yield* forEachDeclarations(ts, child, ast, ctx, scope, false);
		}
	}
}

function* forEachKey(
	ts: TypeScript,
	{ properties }: ts.ObjectLiteralExpression,
	ast: ts.SourceFile,
): Generator<KeyItem> {
	for (const prop of properties) {
		const start = ts.skipTrivia(ast.text, prop.pos);
		const { name } = prop as { name?: ts.PropertyName };
		const isAtName = name && !ts.isComputedPropertyName(name) && ts.skipTrivia(ast.text, name.pos) === start;
		if (!isAtName) {
			yield { keyPos: prop.pos, end: start };
		}
		else if (ts.isIdentifier(name) && !ts.isShorthandPropertyAssignment(prop)) {
			yield { keyPos: prop.pos, end: name.end };
		}
		else if (prop.pos < start) {
			// a shorthand property is a place of its own from its start on, and a literal has to stay in one piece
			yield { keyPos: prop.pos, end: start - 1 };
		}
	}
	if (!properties.length || properties.hasTrailingComma) {
		yield { keyPos: properties.end, end: ts.skipTrivia(ast.text, properties.end) };
	}
}

function* forEachDeclarationsInList(
	ts: TypeScript,
	list: ts.CallExpression | ts.NewExpression | ts.ArrayLiteralExpression,
	items: ts.NodeArray<ts.Expression>,
	ast: ts.SourceFile,
	ctx: ExpressionScopes,
	scope: ExpressionScope,
	inNarrowing: boolean,
): Generator<ReferenceItem> {
	for (const item of items) {
		yield* forEachDeclarations(ts, item, ast, ctx, scope, inNarrowing);
	}
	for (const { pos } of getMissingItems(ts, ast, items)) {
		yield { missing: 'item', node: list, pos };
	}
}

/** Whether a statement may start after `statements` with no `;` before it: after none, or after one that ends. */
export function statementsGoOn(ts: TypeScript, ast: ts.SourceFile, statements: readonly ts.Statement[]) {
	const last = statements.at(-1);
	return !last || endsStatement(ts, ast, last);
}

/** Whether `node` ends with its `;` or with a block, after which the next statement needs no `;`. */
function endsStatement(ts: TypeScript, ast: ts.SourceFile, node: ts.Statement): boolean {
	if (ast.text[node.end - 1] === ';') {
		return true;
	}
	if (ts.isIfStatement(node)) {
		return endsStatement(ts, ast, node.elseStatement ?? node.thenStatement);
	}
	if (
		ts.isForStatement(node) || ts.isForInStatement(node) || ts.isForOfStatement(node) || isWhileStatement(ts, node)
		|| ts.isWithStatement(node) || ts.isLabeledStatement(node)
	) {
		return endsStatement(ts, ast, node.statement);
	}
	return ts.isBlock(node) || ts.isSwitchStatement(node) || ts.isTryStatement(node) || ts.isClassDeclaration(node)
		|| ts.isEnumDeclaration(node) || ts.isInterfaceDeclaration(node)
		// a `do` statement needs no `;` after its `while (...)`
		|| isDoStatement(ts, node)
		|| (ts.isFunctionDeclaration(node) || ts.isModuleDeclaration(node)) && !!node.body;
}

function* forEachNarrowedBy(
	ts: TypeScript,
	condition: ts.Expression | undefined,
	ast: ts.SourceFile,
	ctx: ExpressionScopes,
	scope: ExpressionScope,
	body: () => Generator<ReferenceItem>,
): Generator<ReferenceItem> {
	// The condition's declarations come first (narrowing positions), then the body.
	if (condition) {
		yield* forEachDeclarations(ts, condition, ast, ctx, scope, true);
	}
	yield* body();
}

function predeclareFunctionDeclarations(
	ts: TypeScript,
	statements: readonly ts.Statement[],
	scope: ExpressionScope,
) {
	for (const statement of statements) {
		if (ts.isFunctionDeclaration(statement) && statement.name) {
			scope.declare(statement.name.text);
		}
	}
}

function* forEachDeclarationsInAssignmentTarget(
	ts: TypeScript,
	node: ts.Node,
	ast: ts.SourceFile,
	ctx: ExpressionScopes,
	scope: ExpressionScope,
): Generator<ReferenceItem> {
	yield { edgesOf: node };
	if (ts.isIdentifier(node)) {
		yield {
			id: node,
			isShorthand: false,
			isNarrowing: true,
			skipped: shouldIdentifierSkipped(ctx, node.text),
			inTypeQuery: false,
			isNewOperand: false,
		};
	}
	else if (ts.isObjectLiteralExpression(node)) {
		for (const prop of node.properties) {
			if (ts.isPropertyAssignment(prop)) {
				if (ts.isComputedPropertyName(prop.name)) {
					yield* forEachDeclarations(ts, prop.name.expression, ast, ctx, scope, false);
				}
				yield* forEachDeclarationsInAssignmentTarget(ts, prop.initializer, ast, ctx, scope);
			}
			else if (ts.isShorthandPropertyAssignment(prop)) {
				const id = prop.name as ts.Identifier;
				yield {
					id,
					isShorthand: true,
					isNarrowing: true,
					skipped: shouldIdentifierSkipped(ctx, id.text),
					inTypeQuery: false,
					isNewOperand: false,
				};
				if (prop.objectAssignmentInitializer) {
					yield* forEachDeclarations(ts, prop.objectAssignmentInitializer, ast, ctx, scope, false);
				}
			}
			else if (ts.isSpreadAssignment(prop)) {
				yield* forEachDeclarationsInAssignmentTarget(ts, prop.expression, ast, ctx, scope);
			}
		}
	}
	else if (ts.isArrayLiteralExpression(node)) {
		for (const element of node.elements) {
			if (ts.isOmittedExpression(element)) {
				continue;
			}
			else if (ts.isSpreadElement(element)) {
				yield* forEachDeclarationsInAssignmentTarget(ts, element.expression, ast, ctx, scope);
			}
			else if (ts.isBinaryExpression(element)) {
				yield* forEachDeclarationsInAssignmentTarget(ts, element.left, ast, ctx, scope);
				yield* forEachDeclarations(ts, element.right, ast, ctx, scope, false);
			}
			else {
				yield* forEachDeclarationsInAssignmentTarget(ts, element, ast, ctx, scope);
			}
		}
	}
	else if (ts.isParenthesizedExpression(node)) {
		yield* forEachDeclarationsInAssignmentTarget(ts, node.expression, ast, ctx, scope);
	}
	else {
		yield* forEachDeclarations(ts, node, ast, ctx, scope, true);
	}
}

function* forEachDeclarationsInBinding(
	ts: TypeScript,
	node: ts.BindingElement | ts.ParameterDeclaration | ts.VariableDeclaration,
	ast: ts.SourceFile,
	ctx: ExpressionScopes,
	scope: ExpressionScope,
): Generator<ReferenceItem> {
	if ('propertyName' in node && node.propertyName && ts.isComputedPropertyName(node.propertyName)) {
		yield* forEachDeclarations(ts, node.propertyName.expression, ast, ctx, scope, true);
	}
	if (node.name && !ts.isIdentifier(node.name)) {
		yield* forEachDeclarations(ts, node.name, ast, ctx, scope, false);
	}
	if ('type' in node && node.type) {
		yield* forEachDeclarationsInTypeNode(ts, node.type, ast, ctx, scope);
	}
	if (node.initializer) {
		yield* forEachDeclarations(ts, node.initializer, ast, ctx, scope, false);
	}
}

function* forEachDeclarationsInFunction(
	ts: TypeScript,
	node:
		| ts.ArrowFunction
		| ts.FunctionExpression
		| ts.FunctionDeclaration
		| ts.MethodDeclaration
		| ts.AccessorDeclaration
		| ts.ConstructorDeclaration,
	ast: ts.SourceFile,
	ctx: ExpressionScopes,
): Generator<ReferenceItem> {
	const scope = ctx.scope();
	if (ts.isFunctionExpression(node) && node.name) {
		scope.declare(node.name.text);
	}
	for (const param of node.parameters) {
		scope.declare(...collectBindingNames(ts, param.name));
	}
	if (node.typeParameters) {
		for (const typeParam of node.typeParameters) {
			yield* forEachDeclarationsInTypeNode(ts, typeParam, ast, ctx, scope);
		}
	}
	for (const param of node.parameters) {
		yield* forEachDeclarationsInBinding(ts, param, ast, ctx, scope);
	}
	if (node.type) {
		yield* forEachDeclarationsInTypeNode(ts, node.type, ast, ctx, scope);
	}
	if (node.body) {
		yield* forEachDeclarations(ts, node.body, ast, ctx, scope, false);
	}
	scope.end();
}

function* forEachDeclarationsInClass(
	ts: TypeScript,
	node: ts.ClassDeclaration | ts.ClassExpression,
	ast: ts.SourceFile,
	ctx: ExpressionScopes,
	scope: ExpressionScope,
): Generator<ReferenceItem> {
	for (const typeParam of node.typeParameters ?? []) {
		yield* forEachDeclarationsInTypeNode(ts, typeParam, ast, ctx, scope);
	}
	for (const clause of node.heritageClauses ?? []) {
		if (clause.token === ts.SyntaxKind.ExtendsKeyword) {
			for (const type of clause.types) {
				if (!ts.isExpressionWithTypeArguments(type)) {
					continue;
				}
				yield* forEachDeclarations(ts, type.expression, ast, ctx, scope, false);
				if (type.typeArguments) {
					for (const typeArg of type.typeArguments) {
						yield* forEachDeclarationsInTypeNode(ts, typeArg, ast, ctx, scope);
					}
				}
			}
		}
		else {
			yield* forEachDeclarationsInTypeNode(ts, clause, ast, ctx, scope);
		}
	}
	for (const member of node.members) {
		if (
			ts.isPropertyDeclaration(member)
			|| ts.isMethodDeclaration(member)
			|| ts.isGetAccessorDeclaration(member)
			|| ts.isSetAccessorDeclaration(member)
		) {
			if (member.name && ts.isComputedPropertyName(member.name)) {
				// A computed name in a class property must be an entity name (grammar rule): no `__VLS_helpers.unwrap` call allowed.
				yield* forEachDeclarations(ts, member.name.expression, ast, ctx, scope, true);
			}
		}
		if (
			ts.isConstructorDeclaration(member)
			|| ts.isMethodDeclaration(member)
			|| ts.isGetAccessorDeclaration(member)
			|| ts.isSetAccessorDeclaration(member)
		) {
			yield* forEachDeclarationsInFunction(ts, member, ast, ctx);
		}
		else if (ts.isPropertyDeclaration(member)) {
			if (member.type) {
				yield* forEachDeclarationsInTypeNode(ts, member.type, ast, ctx, scope);
			}
			if (member.initializer) {
				yield* forEachDeclarations(ts, member.initializer, ast, ctx, scope, false);
			}
		}
		else if (ts.isClassStaticBlockDeclaration(member)) {
			const blockScope = ctx.scope();
			predeclareFunctionDeclarations(ts, member.body.statements, blockScope);
			for (const statement of member.body.statements) {
				yield* forEachDeclarations(ts, statement, ast, ctx, blockScope, false);
			}
			blockScope.end();
		}
	}
}

function* forEachDeclarationsInTypeNode(
	ts: TypeScript,
	node: ts.Node,
	ast: ts.SourceFile,
	ctx: ExpressionScopes,
	scope: ExpressionScope,
): Generator<ReferenceItem> {
	if (ts.isTypeQueryNode(node)) {
		let id = node.exprName;
		while (!ts.isIdentifier(id)) {
			id = id.left;
		}
		yield {
			id,
			isShorthand: false,
			isNarrowing: false,
			skipped: shouldIdentifierSkipped(ctx, id.text),
			inTypeQuery: true,
			isNewOperand: false,
		};
	}
	else if (ts.isComputedPropertyName(node)) {
		// TS1170: a computed name in a type literal must be an entity-name expression (no calls).
		for (const item of forEachDeclarations(ts, node.expression, ast, ctx, scope, false)) {
			if ('id' in item) {
				item.inTypeQuery = true;
			}
			yield item;
		}
	}
	else {
		for (const child of forEachNode(node)) {
			yield* forEachDeclarationsInTypeNode(ts, child, ast, ctx, scope);
		}
	}
}

export function shouldIdentifierSkipped(
	ctx: ExpressionScopes,
	text: string,
) {
	return ctx.scopes.some(scope => scope.has(text))
		// https://github.com/vuejs/core/blob/245230e135152900189f13a4281302de45fdcfaa/packages/compiler-core/src/transforms/transformExpression.ts#L342-L352
		|| isGloballyAllowed(text)
		|| isLiteralWhitelisted(text)
		|| text === 'require'
		|| text.startsWith('__VLS_');
}

// vue-tsc runs against TypeScript's tsc bundle, which does not include
// type guards that the compiler itself never uses, so check `kind` directly.

function isDeleteExpression(ts: TypeScript, node: ts.Node): node is ts.DeleteExpression {
	return node.kind === ts.SyntaxKind.DeleteExpression;
}

function isWhileStatement(ts: TypeScript, node: ts.Node): node is ts.WhileStatement {
	return node.kind === ts.SyntaxKind.WhileStatement;
}

function isDoStatement(ts: TypeScript, node: ts.Node): node is ts.DoStatement {
	return node.kind === ts.SyntaxKind.DoStatement;
}

function isBreakOrContinueStatement(
	ts: TypeScript,
	node: ts.Node,
): node is ts.BreakOrContinueStatement {
	return node.kind === ts.SyntaxKind.BreakStatement || node.kind === ts.SyntaxKind.ContinueStatement;
}
