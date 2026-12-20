import {
	isSemanticTokensEnabled,
	type Language,
	names,
	type SourceScript,
	type VueVirtualCode,
} from '@vue/language-core';
import type * as ts from 'typescript';
import { getTemplateBindingRead } from './utils';

interface ExtractPropsInfo {
	name: string;
	type: string;
	model: boolean;
}

/**
 * The variables that the selected template code reads from outside the selection: setup bindings,
 * context properties and the variables of enclosing `v-for` and slots. A variable the selection writes is a model.
 */
export function collectExtractProps(
	ts: typeof import('typescript'),
	language: Language,
	program: ts.Program,
	sourceScript: SourceScript,
	virtualCode: VueVirtualCode,
	templateCodeRange: [number, number],
	leadingOffset: number = 0,
): ExtractPropsInfo[] {
	const serviceScript = sourceScript.generated!.languagePlugin.typescript?.getServiceScript(virtualCode);
	if (!serviceScript) {
		return [];
	}

	const result = new Map<string, ExtractPropsInfo>();
	const sourceFile = program.getSourceFile(virtualCode.fileName)!;
	const checker = program.getTypeChecker();
	const map = language.maps.get(serviceScript.code, sourceScript);
	const { ir } = virtualCode;
	const selectionStart = ir.template!.startTagEnd + templateCodeRange[0];
	const selectionEnd = ir.template!.startTagEnd + templateCodeRange[1];
	const isInSelection = (generatedOffset: number, filter: (data: any) => boolean) => {
		for (const [offset] of map.toSourceLocation(generatedOffset - leadingOffset, filter)) {
			return offset >= selectionStart && offset <= selectionEnd;
		}
		return false;
	};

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
				if (isWrite(read)) {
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
			return ts.isIdentifier(parent.expression) && parent.expression.text === names.ctx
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

	function isWrite(read: ts.Expression) {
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
