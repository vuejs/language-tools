import type { DocumentSymbol, LanguageServicePlugin, SymbolKind, TextDocument } from '@volar/language-service';
import type { ts, TypeScript } from '@vue/content-mapper';
import { isStringLiteralLike } from '@vue/content-mapper/lib/typescript/nodes';
import { embeddedCodeIds } from '../virtualCode/index.js';
import { resolveEmbeddedCode } from '../virtualCodeQueries.js';

/**
 * The outline of the script blocks, with the names, kinds and nesting of TypeScript's own.
 *
 * TypeScript cannot give it for the generated code: it leaves out a symbol that no source code maps to together with
 * all the symbols in it, as those in the setup function and in the variable that holds the default export. The text of
 * each block as a second file of the component (`supplemental` of the Content Mapper protocol) gives it, but reports
 * the syntax errors of the block twice, takes away auto imports, and costs the TypeScript server a tenth of its memory.
 * This goes when the TypeScript API has an outline, or takes a text for the structure of a file alone.
 */
export function create(): LanguageServicePlugin {
	return {
		name: 'vue-script-outline',
		capabilities: {
			documentSymbolProvider: true,
		},
		create(context) {
			return {
				provideDocumentSymbols(document) {
					const info = resolveEmbeddedCode(context, document.uri);
					const block = info?.code.id === embeddedCodeIds.scriptRaw
						? info.root.ir.script
						: info?.code.id === embeddedCodeIds.scriptSetupRaw
						? info.root.ir.scriptSetup
						: undefined;
					return info && block && getSymbols(info.root.ts, block.ast, document);
				},
			};
		},
	};
}

function getSymbols(ts: TypeScript, ast: ts.SourceFile, document: TextDocument) {
	return getSymbolsIn(ast);

	function getSymbolsIn(parent: ts.Node | undefined) {
		const symbols: DocumentSymbol[] = [];
		parent?.forEachChild(visit);
		return mergeProperties(symbols);

		function visit(node: ts.Node): void {
			if (ts.isImportDeclaration(node) || ts.isImportEqualsDeclaration(node)) {
				return;
			}
			const declaration = getDeclaration(node);
			if (!declaration) {
				node.forEachChild(visit);
			}
			// a pattern declares the names in it; their initial values have no symbols
			else if (
				declaration.name && (ts.isObjectBindingPattern(declaration.name) || ts.isArrayBindingPattern(declaration.name))
			) {
				visit(declaration.name);
			}
			else {
				const { kind, name, content } = declaration;
				const text = name ? getName(name) : getLabel(node);
				// a declaration whose name is still to be typed; VS Code refuses an outline with an empty name in it
				if (!text) {
					return;
				}
				const start = node.getStart(ast);
				symbols.push({
					name: truncate(text),
					kind,
					range: getRange(start, node.end),
					selectionRange: name ? getRange(name.getStart(ast), name.end) : getRange(start, start),
					children: getSymbolsIn(content),
				});
			}
			if (ts.isConstructorDeclaration(node)) {
				for (const parameter of node.parameters) {
					if (parameter.modifiers?.some(modifier => !ts.isDecorator(modifier))) {
						symbols.push({
							name: getName(parameter.name),
							kind: 7 satisfies typeof SymbolKind.Property,
							range: getRange(parameter.getStart(ast), parameter.end),
							selectionRange: getRange(parameter.name.getStart(ast), parameter.name.end),
							children: [],
						});
					}
				}
			}
		}
	}

	/** Undefined for a node that has no symbol of its own, whose children may have some. */
	function getDeclaration(node: ts.Node): { kind: SymbolKind; name?: ts.Node; content?: ts.Node } | undefined {
		const { name, initializer, body } = node as { name?: ts.Node; initializer?: ts.Node; body?: ts.Node };
		switch (node.kind) {
			case ts.SyntaxKind.VariableDeclaration:
			case ts.SyntaxKind.BindingElement:
				// the hole of `[, b]` declares nothing
				return name && { kind: 13 satisfies typeof SymbolKind.Variable, name, content: initializer };
			case ts.SyntaxKind.PropertyAssignment:
			case ts.SyntaxKind.PropertyDeclaration:
				return { kind: 7 satisfies typeof SymbolKind.Property, name, content: initializer };
			case ts.SyntaxKind.FunctionDeclaration:
			case ts.SyntaxKind.FunctionExpression:
			case ts.SyntaxKind.ArrowFunction:
				return { kind: 12 satisfies typeof SymbolKind.Function, name, content: body };
			case ts.SyntaxKind.MethodDeclaration:
				return { kind: 6 satisfies typeof SymbolKind.Method, name, content: body };
			case ts.SyntaxKind.GetAccessor:
			case ts.SyntaxKind.SetAccessor:
				return { kind: 7 satisfies typeof SymbolKind.Property, name, content: body };
			case ts.SyntaxKind.Constructor:
				return { kind: 9 satisfies typeof SymbolKind.Constructor, content: body };
			case ts.SyntaxKind.ModuleDeclaration:
				return { kind: 3 satisfies typeof SymbolKind.Namespace, name, content: body };
			case ts.SyntaxKind.ClassDeclaration:
			case ts.SyntaxKind.ClassExpression:
				return { kind: 5 satisfies typeof SymbolKind.Class, name, content: node };
			case ts.SyntaxKind.InterfaceDeclaration:
				return { kind: 11 satisfies typeof SymbolKind.Interface, name, content: node };
			case ts.SyntaxKind.EnumDeclaration:
				return { kind: 10 satisfies typeof SymbolKind.Enum, name, content: node };
			case ts.SyntaxKind.EnumMember:
				return { kind: 22 satisfies typeof SymbolKind.EnumMember, name };
			case ts.SyntaxKind.TypeAliasDeclaration:
				return { kind: 5 satisfies typeof SymbolKind.Class, name };
			case ts.SyntaxKind.MethodSignature:
				return { kind: 6 satisfies typeof SymbolKind.Method, name };
			case ts.SyntaxKind.PropertySignature:
			case ts.SyntaxKind.ShorthandPropertyAssignment:
				return { kind: 7 satisfies typeof SymbolKind.Property, name };
			case ts.SyntaxKind.SpreadAssignment:
				return { kind: 7 satisfies typeof SymbolKind.Property, name: (node as ts.SpreadAssignment).expression };
			case ts.SyntaxKind.ExportSpecifier:
				return { kind: 13 satisfies typeof SymbolKind.Variable, name };
			case ts.SyntaxKind.CallSignature:
				return { kind: 6 satisfies typeof SymbolKind.Method };
			case ts.SyntaxKind.ConstructSignature:
				return { kind: 9 satisfies typeof SymbolKind.Constructor };
			case ts.SyntaxKind.IndexSignature:
				return { kind: 7 satisfies typeof SymbolKind.Property };
		}
	}

	function getName(name: ts.Node) {
		if (ts.isStringLiteral(name)) {
			return JSON.stringify(name.text);
		}
		return getText(name);
	}

	function getText(node: ts.Node) {
		return ast.text.slice(node.getStart(ast), node.end);
	}

	/** What stands for the name of a declaration without one. */
	function getLabel(node: ts.Node) {
		switch (node.kind) {
			case ts.SyntaxKind.Constructor:
				return 'constructor';
			case ts.SyntaxKind.CallSignature:
				return '()';
			case ts.SyntaxKind.ConstructSignature:
				return 'new()';
			case ts.SyntaxKind.IndexSignature:
				return '[]';
		}
		const { parent } = node;
		if (
			ts.isExportAssignment(parent)
			|| ('modifiers' in node && (node.modifiers as readonly ts.Node[] | undefined)
				?.some(modifier => modifier.kind === ts.SyntaxKind.DefaultKeyword))
		) {
			return 'default';
		}
		if (ts.isClassExpression(node) || ts.isClassDeclaration(node)) {
			return '<class>';
		}
		// the property or variable that the function is assigned to
		if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
			const target = getAccessedName(parent.left).split('.').pop();
			if (target) {
				return target;
			}
		}
		const callee = ts.isCallExpression(parent) && getAccessedName(parent.expression);
		if (callee) {
			const literals = parent.arguments.filter(arg => isStringLiteralLike(ts, arg) || ts.isTemplateExpression(arg));
			return `${callee}(${literals.map(getText).join(', ')}) callback`.replace(/[\r\n]/g, '');
		}
		return '<function>';
	}

	function getAccessedName(node: ts.Node): string {
		if (ts.isIdentifier(node)) {
			return node.text;
		}
		if (ts.isPropertyAccessExpression(node)) {
			const left = getAccessedName(node.expression);
			return left ? `${left}.${node.name.text}` : node.name.text;
		}
		return '';
	}

	function getRange(start: number, end: number) {
		return { start: document.positionAt(start), end: document.positionAt(end) };
	}
}

/** A property named like a declaration beside it is that declaration, as in `defineExpose({ focus })`. */
function mergeProperties(symbols: DocumentSymbol[]) {
	const declarations = new Map<string, DocumentSymbol>();
	for (const symbol of symbols) {
		switch (symbol.kind) {
			case 5 satisfies typeof SymbolKind.Class:
			case 12 satisfies typeof SymbolKind.Function:
			case 13 satisfies typeof SymbolKind.Variable:
				declarations.set(symbol.name, symbol);
		}
	}
	return symbols.filter(symbol => {
		const declaration = symbol.kind === (7 satisfies typeof SymbolKind.Property) && declarations.get(symbol.name);
		if (declaration) {
			declaration.children!.push(...symbol.children!);
		}
		return !declaration;
	});
}

function truncate(name: string) {
	return name.length > 150 ? name.slice(0, 150) + '...' : name;
}
