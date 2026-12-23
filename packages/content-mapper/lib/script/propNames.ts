import { camelize } from '@vue/shared';
import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import type { TypeScript } from '../types.js';
import { isStringLiteralLike } from '../typescript/nodes.js';
import type { ScriptSetupRanges } from './scriptSetupRanges.js';

/**
 * The names of the props as far as the syntax shows them: those that the macros declare in the file, and those that
 * the variables of `<script setup>` are read from, like `const { size } = toRefs(props)`. Not those that only a type of
 * another file has. It may have a name that is none, like the `size` of `Omit<Props, 'size'>`: it is for who takes a
 * prop away where a variable has its name, which Vue reads instead whether there is a prop or not.
 */
export function collectPropNames(
	ts: TypeScript,
	{ defineProps, defineModel }: ScriptSetupRanges,
	/** Of `<script setup>` first. */
	asts: readonly ts.SourceFile[],
): Set<string> {
	const names = new Set<string>();
	const visited = new Set<ts.Node>();

	for (const { name } of defineModel) {
		if (!name) {
			names.add('modelValue');
		}
		else {
			addLiteral(name.node);
		}
	}
	if (defineProps) {
		const { node } = defineProps;
		if (node.typeArguments?.length) {
			addTypeMembers(node.typeArguments[0]!);
		}
		else if (node.arguments.length) {
			addRuntimeProps(node.arguments[0]!);
		}
		for (const statement of asts[0]!.statements) {
			if (ts.isVariableStatement(statement)) {
				for (const { name, initializer } of statement.declarationList.declarations) {
					if (initializer) {
						addPropsRead(name, initializer, node, defineProps.name);
					}
				}
			}
		}
	}
	return names;

	function addName(name: ts.Node | undefined) {
		if (name && ts.isIdentifier(name)) {
			names.add(name.text);
		}
		else if (name) {
			addLiteral(name);
		}
	}

	function addLiteral(node: ts.Node) {
		if (isStringLiteralLike(ts, node)) {
			names.add(camelize(node.text));
		}
	}

	function addRuntimeProps(node: ts.Expression) {
		if (ts.isArrayLiteralExpression(node)) {
			node.elements.forEach(addLiteral);
		}
		else if (ts.isObjectLiteralExpression(node)) {
			for (const property of node.properties) {
				if (!ts.isSpreadAssignment(property)) {
					addName(property.name);
				}
			}
		}
	}

	function addTypeMembers(node: ts.Node) {
		if (visited.has(node)) {
			return;
		}
		visited.add(node);
		if (ts.isTypeLiteralNode(node) || ts.isInterfaceDeclaration(node)) {
			for (const member of node.members) {
				if (ts.isPropertySignatureDeclaration(member) || ts.isMethodSignatureDeclaration(member)) {
					addName(member.name);
				}
			}
			if (ts.isInterfaceDeclaration(node)) {
				node.heritageClauses?.forEach(clause => clause.types.forEach(addTypeMembers));
			}
			return;
		}
		if (ts.isTypeAliasDeclaration(node)) {
			addTypeMembers(node.type);
			return;
		}
		const reference = ts.isTypeReferenceNode(node)
			? node.typeName
			: ts.isExpressionWithTypeArguments(node)
			? node.expression
			: undefined;
		if (reference && ts.isIdentifier(reference)) {
			for (const ast of asts) {
				for (const statement of ast.statements) {
					if (
						(ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement))
						&& statement.name.text === reference.text
					) {
						addTypeMembers(statement);
					}
				}
			}
		}
		// the types of an intersection, and those that `Partial<Props>` is made of
		node.forEachChild(addTypeMembers);
	}

	/** `name`: of a variable, `props`: the variable of the props. */
	function addPropsRead(name: ts.Node, initializer: ts.Expression, call: ts.Node, props: string | undefined) {
		const isProps = (node: ts.Node | undefined) =>
			!!node && (node === call || (ts.isIdentifier(node) && node.text === props));
		const isOfProps = isProps(initializer)
			|| (ts.isCallExpression(initializer) && isProps(initializer.arguments[0]));
		if (ts.isObjectBindingPattern(name)) {
			if (isOfProps) {
				for (const element of name.elements) {
					if (!element.dotDotDotToken) {
						addName(element.propertyName ?? element.name);
					}
				}
			}
		}
		else if (ts.isPropertyAccessExpression(initializer)) {
			if (isProps(initializer.expression)) {
				addName(initializer.name);
			}
		}
		else if (isOfProps && ts.isCallExpression(initializer) && initializer.arguments.length > 1) {
			// `toRef(props, 'size')`
			addLiteral(initializer.arguments[1]!);
		}
	}
}
