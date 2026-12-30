import type { ServiceScriptReader } from '@volar/typescript';
import { getMappingOffset } from '@volar/typescript/lib/node/transform';
import type { NodeTypes } from '@vue/compiler-dom';
import { forEachElementNode, getMapper, isSemanticTokensEnabled, names, type VueVirtualCode } from '@vue/language-core';
import { getUnwrappedExpression } from '@vue/language-core/lib/parsers/utils';
import type * as ts from 'typescript';
import { getTemplateBindingRead } from './utils';

interface ExtractPropsInfo {
	name: string;
	type: string;
	model: boolean;
}

/**
 * The variables that the selected template code reads from outside the selection: setup bindings,
 * context properties and the variables of enclosing `v-for` and slots. A variable the selection writes, or binds
 * with `v-model`, is a model.
 */
export function collectExtractProps(
	ts: typeof import('typescript'),
	getServiceScript: ServiceScriptReader,
	program: ts.Program,
	virtualCode: VueVirtualCode,
	templateCodeRange: [number, number],
): ExtractPropsInfo[] {
	const [serviceScript, targetScript] = getServiceScript(virtualCode.fileName);
	if (!serviceScript) {
		return [];
	}

	const result = new Map<string, ExtractPropsInfo>();
	const sourceFile = program.getSourceFile(virtualCode.fileName)!;
	const checker = program.getTypeChecker();
	const map = getMapper(targetScript, serviceScript.code);
	const leadingOffset = getMappingOffset(serviceScript, targetScript);
	const { ir } = virtualCode;
	const selectionStart = ir.template!.startTagEnd + templateCodeRange[0];
	const selectionEnd = ir.template!.startTagEnd + templateCodeRange[1];
	const isInSelection = (generatedOffset: number, filter: (data: any) => boolean) => {
		for (const [offset] of map.toSourceLocation(generatedOffset - leadingOffset, filter)) {
			return offset >= selectionStart && offset <= selectionEnd;
		}
		return false;
	};

	// `v-model` writes its variable, which `!`, `as` or parentheses may be around: the places of those in the file
	const vModelVariables = new Set<number>();
	if (ir.template!.ast) {
		for (const element of forEachElementNode(ir.template!.ast)) {
			for (const prop of element.props) {
				if (
					prop.type === 7 satisfies NodeTypes.DIRECTIVE
					&& prop.name === 'model'
					&& prop.exp?.type === 4 satisfies NodeTypes.SIMPLE_EXPRESSION
				) {
					const ast = ts.createSourceFile('', `(${prop.exp.loc.source})`, ts.ScriptTarget.Latest);
					const statement = ast.statements[0];
					const variable = statement && ts.isExpressionStatement(statement)
						&& getUnwrappedExpression(ts, statement.expression);
					if (variable && ts.isIdentifier(variable)) {
						vModelVariables.add(
							ir.template!.startTagEnd + prop.exp.loc.start.offset + variable.getStart(ast) - 1,
						);
					}
				}
			}
		}
	}

	sourceFile.forEachChild(function visit(node) {
		if (ts.isIdentifier(node) && isInSelection(node.getEnd(), isSemanticTokensEnabled)) {
			const read = getOutsideRead(node);
			if (read) {
				let info = result.get(node.text);
				if (!info) {
					const type = checker.getTypeAtLocation(read);
					const typeString = checker.typeToString(type, read, ts.TypeFormatFlags.NoTruncation);
					result.set(
						node.text,
						info = {
							name: node.text,
							type: typeString.includes('__VLS_') ? 'any' : typeString,
							model: false,
						},
					);
				}
				if (isWrite(read) || isVModelVariable(node)) {
					info.model = true;
				}
			}
		}
		node.forEachChild(visit);
	});

	return [...result.values()];

	/**
	 * The expression of a template read of a variable that the selection does not declare:
	 * `__VLS_ctx.foo`, or a setup binding or a template variable read as `foo`, `foo.value` or `__VLS_unwrap(foo)[0]`.
	 */
	function getOutsideRead(id: ts.Identifier): ts.Expression | undefined {
		const { parent } = id;
		if (ts.isPropertyAccessExpression(parent) && parent.name === id) {
			// Vue reserves the `$` prefix for the API of the instance and the properties of the app (`$attrs`, `$emit`,
			// `$t`), which every component has and no prop can be named
			return ts.isIdentifier(parent.expression) && parent.expression.text === names.ctx && !id.text.startsWith('$')
				? parent
				: undefined;
		}
		const symbol = ts.isShorthandPropertyAssignment(parent)
			? checker.getShorthandAssignmentValueSymbol(parent)
			: checker.getSymbolAtLocation(id);
		const declarations = symbol?.declarations;
		if (
			!declarations?.length
			|| declarations.some(declaration => {
				const name = ts.getNameOfDeclaration(declaration);
				return name === id
					|| declaration.getSourceFile() !== sourceFile
					|| isInSelection((name ?? declaration).getEnd(), () => true);
			})
		) {
			return;
		}
		return getTemplateBindingRead(ts, id) ?? id;
	}

	function isVModelVariable(id: ts.Identifier) {
		for (const [start] of map.toSourceLocation(id.getStart(sourceFile) - leadingOffset, isSemanticTokensEnabled)) {
			return vModelVariables.has(start);
		}
		return false;
	}

	/** Whether the code assigns, increments or decrements `read`, also with `!`, `as` or parentheses around it. */
	function isWrite(read: ts.Node) {
		while (getUnwrappedExpression(ts, read.parent) !== read.parent) {
			read = read.parent;
		}
		const { parent } = read;
		if (ts.isPrefixUnaryExpression(parent) || ts.isPostfixUnaryExpression(parent)) {
			return parent.operator === ts.SyntaxKind.PlusPlusToken || parent.operator === ts.SyntaxKind.MinusMinusToken;
		}
		return ts.isBinaryExpression(parent)
			&& parent.left === read
			&& parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment
			&& parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment;
	}
}
