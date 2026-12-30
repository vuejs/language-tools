import * as core from '@vue/language-core';
import type * as ts from 'typescript';

export function getDefaultsFromScriptSetup(
	ts: typeof import('typescript'),
	printer: ts.Printer,
	sourceScript: core.SourceScript | undefined,
	functionProps: Set<string>,
) {
	const virtualCode = sourceScript?.generated?.root as core.VueVirtualCode | undefined;
	if (!virtualCode) {
		return;
	}
	const sourceFile = virtualCode.ir.scriptSetup?.ast;
	if (!sourceFile) {
		return;
	}
	const scriptSetupRanges = core.parseScriptSetupRanges(ts, sourceFile, virtualCode.vueCompilerOptions);
	if (scriptSetupRanges) {
		return collectPropDefaultsFromScriptSetup(
			ts,
			printer,
			sourceFile,
			scriptSetupRanges,
			functionProps,
		);
	}
}

function collectPropDefaultsFromScriptSetup(
	ts: typeof import('typescript'),
	printer: ts.Printer,
	sourceFile: ts.SourceFile,
	scriptSetupRanges: core.ScriptSetupRanges,
	functionProps: Set<string>,
) {
	const result = new Map<string, string>();

	if (scriptSetupRanges.withDefaults?.arg) {
		const obj = findObjectLiteralExpression(ts, scriptSetupRanges.withDefaults.arg.node);
		if (obj) {
			for (const prop of obj.properties) {
				const name = prop.name && getNameText(ts, prop.name, sourceFile);
				const expNode = name && resolveDefaultOptionExpression(ts, prop, functionProps.has(name));
				if (expNode) {
					result.set(name, printer.printNode(ts.EmitHint.Unspecified, expNode, sourceFile));
				}
			}
		}
	}
	else if (scriptSetupRanges.defineProps?.destructured) {
		// `const { foo = 1, 'foo-bar': fooBar = 2 } = defineProps()`: keyed by the prop name, not the local name
		const propsCall = scriptSetupRanges.defineProps.callExp;
		sourceFile.forEachChild(function visit(node) {
			if (
				ts.isVariableDeclaration(node)
				&& ts.isObjectBindingPattern(node.name)
				&& node.initializer
				&& node.initializer.getStart(sourceFile) === propsCall.start
				&& node.initializer.end === propsCall.end
			) {
				for (const { propertyName, name, initializer } of node.name.elements) {
					const key = propertyName ?? name;
					if (initializer) {
						const expText = printer.printNode(ts.EmitHint.Expression, initializer, sourceFile);
						result.set(getNameText(ts, key, sourceFile), expText);
					}
				}
			}
			node.forEachChild(visit);
		});
	}

	if (scriptSetupRanges.defineModel) {
		for (const defineModel of scriptSetupRanges.defineModel) {
			const obj = defineModel.arg ? findObjectLiteralExpression(ts, defineModel.arg.node) : undefined;
			if (obj) {
				const name = defineModel.name
					? resolveModelPropName(ts, sourceFile.text.slice(defineModel.name.start, defineModel.name.end))
					: 'modelValue';
				const _default = resolveModelOption(ts, printer, sourceFile, obj, functionProps.has(name));
				if (_default) {
					result.set(name, _default);
				}
			}
		}
	}

	return result;
}

// The name that the generated code gives the prop: the literal as written, camelized as the code generator does, then
// the value of that string literal.
function resolveModelPropName(ts: typeof import('typescript'), rawLiteral: string) {
	const camelized = core.camelizeCode(rawLiteral);
	if (!camelized.includes('\\')) {
		return camelized.slice(1, -1);
	}
	const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard, camelized);
	scanner.scan();
	return scanner.getTokenValue();
}

function findObjectLiteralExpression(
	ts: typeof import('typescript'),
	node: ts.Node,
) {
	if (ts.isObjectLiteralExpression(node)) {
		return node;
	}
	let result: ts.ObjectLiteralExpression | undefined;
	node.forEachChild(child => {
		if (!result) {
			result = findObjectLiteralExpression(ts, child);
		}
	});
	return result;
}

function resolveModelOption(
	ts: typeof import('typescript'),
	printer: ts.Printer,
	sourceFile: ts.SourceFile,
	options: ts.ObjectLiteralExpression,
	isFunctionProp: boolean,
) {
	let _default: string | undefined;

	for (const prop of options.properties) {
		if (prop.name && getNameText(ts, prop.name, sourceFile) === 'default') {
			const expNode = resolveDefaultOptionExpression(ts, prop, isFunctionProp);
			if (expNode) {
				_default = printer.printNode(ts.EmitHint.Unspecified, expNode, sourceFile);
			}
		}
	}

	return _default;
}

/** The name of a property: without the quotes of a quoted name (`'default'`, `['default']`), and without escapes. */
export function getNameText(ts: typeof import('typescript'), name: ts.Node, sourceFile: ts.SourceFile) {
	if (ts.isIdentifier(name)) {
		return name.text;
	}
	const literal = ts.isComputedPropertyName(name) ? name.expression : name;
	return ts.isStringLiteralLike(literal) || ts.isNumericLiteral(literal) ? literal.text : name.getText(sourceFile);
}

/**
 * Whether a prop of type `type` takes nothing but functions. Vue gives such a prop (`type: Function`) its `default` as it
 * is, and calls a function that is the default of any other prop for the value.
 */
export function isFunctionProp(ts: typeof import('typescript'), type: ts.Type) {
	const types = (type.isUnion() ? type.types : [type]).filter(type => !(type.flags & ts.TypeFlags.Undefined));
	return types.length > 0
		&& types.every(type => type.getCallSignatures().length || type.getSymbol()?.name === 'Function');
}

/**
 * A shorthand default (`key`) gives the same identifier as `key: key`. For functions and methods with an expression
 * body or a single `return` statement, use the returned expression, unless the prop takes the function itself. Otherwise
 * keep the value as written.
 */
export function resolveDefaultOptionExpression(
	ts: typeof import('typescript'),
	member: ts.ObjectLiteralElementLike,
	isFunctionProp: boolean,
): ts.Node | undefined {
	// A valid shorthand spans only its name. Print a fresh identifier to omit comments attached to the property.
	const _default = ts.isPropertyAssignment(member)
		? member.initializer
		: ts.isShorthandPropertyAssignment(member)
				&& !member.objectAssignmentInitializer
				&& member.name.pos === member.pos
				&& member.name.end === member.end
		? ts.factory.createIdentifier(member.name.text)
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
