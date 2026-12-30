import type { ServiceScriptReader } from '@volar/typescript';
import { getMappingOffset } from '@volar/typescript/lib/node/transform';
import type { NodeTypes } from '@vue/compiler-dom';
import { forEachElementNode, getMapper, isSemanticTokensEnabled, names, type VueVirtualCode } from '@vue/language-core';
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

	// `v-model` writes its expression back: the expressions of those in the selection, by their place in the file
	const vModelExpressions = new Set<string>();
	if (ir.template!.ast) {
		for (const element of forEachElementNode(ir.template!.ast)) {
			for (const prop of element.props) {
				if (
					prop.type === 7 satisfies NodeTypes.DIRECTIVE
					&& prop.name === 'model'
					&& prop.exp?.type === 4 satisfies NodeTypes.SIMPLE_EXPRESSION
				) {
					const { source } = prop.exp.loc;
					const start = ir.template!.startTagEnd + prop.exp.loc.start.offset + source.length
						- source.trimStart().length;
					if (start >= selectionStart && start <= selectionEnd) {
						vModelExpressions.add(`${start}:${source.trim().length}`);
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
				if (isWrite(read) || isVModelExpression(node)) {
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

	/** Whether the identifier is the whole expression of a `v-model` in the selection. */
	function isVModelExpression(id: ts.Identifier) {
		for (const [start] of map.toSourceLocation(id.getStart(sourceFile) - leadingOffset, isSemanticTokensEnabled)) {
			return vModelExpressions.has(`${start}:${id.getWidth(sourceFile)}`);
		}
		return false;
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
