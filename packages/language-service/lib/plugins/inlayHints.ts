import type { InlayHint, InlayHintKind, LanguageServicePlugin } from '@volar/language-service';
import {
	collectBindingIdentifiers,
	type InlayHintInfo,
	isFunctionLike,
	type ts,
	type TypeScript,
} from '@vue/content-mapper';
import { resolveEmbeddedCode } from '../virtualCodeQueries.js';

type Setting = InlayHintInfo['setting'] | 'vue.inlayHints.destructuredProps';

export function create(): LanguageServicePlugin {
	return {
		name: 'vue-inlayhints',
		capabilities: {
			inlayHintProvider: {},
		},
		create(context) {
			return {
				async provideInlayHints(document, range) {
					const info = resolveEmbeddedCode(context, document.uri);
					if (info?.code.id !== 'main') {
						return;
					}

					const settings: Partial<Record<Setting, boolean>> = {};
					async function getSettingEnabled(key: Setting) {
						return settings[key] ??= await context.env.getConfiguration<boolean>?.(key) ?? false;
					}

					const result: InlayHint[] = [];
					const { ir } = info.root;

					const inlayHints: (Omit<InlayHintInfo, 'setting'> & { setting: Setting })[] = [
						...info.root.scriptAnalysis.getInlayHints(),
					];
					const scriptSetupRanges = info.root.scriptAnalysis.getScriptSetupRanges();

					if (scriptSetupRanges?.defineProps?.destructured && ir.scriptSetup?.ast) {
						const setting = 'vue.inlayHints.destructuredProps';
						const enabled = await getSettingEnabled(setting);

						if (enabled) {
							for (
								const [prop, isShorthand] of findDestructuredProps(
									info.root.ts,
									ir.scriptSetup.ast,
									scriptSetupRanges.defineProps.destructured.keys(),
								)
							) {
								const name = prop.text;
								const pos = isShorthand ? prop.getEnd() : prop.getStart(ir.scriptSetup.ast);
								const label = isShorthand ? `: props.${name}` : 'props.';
								inlayHints.push({
									blockName: 'scriptSetup',
									offset: pos,
									setting,
									label,
								});
							}
						}
					}

					const blocks = [
						ir.template,
						ir.script,
						ir.scriptSetup,
					];
					const start = document.offsetAt(range.start);
					const end = document.offsetAt(range.end);

					for (const hint of inlayHints) {
						const block = blocks.find(block => block?.name === hint.blockName);
						if (!block) {
							continue;
						}

						const hintOffset = block.offset + hint.offset;
						if (hintOffset < start || hintOffset >= end) {
							continue;
						}

						const enabled = await getSettingEnabled(hint.setting);
						if (!enabled) {
							continue;
						}

						result.push({
							label: hint.label,
							paddingRight: hint.paddingRight,
							paddingLeft: hint.paddingLeft,
							position: document.positionAt(hintOffset),
							kind: 2 satisfies typeof InlayHintKind.Parameter,
							tooltip: hint.tooltip
								? {
									kind: 'markdown',
									value: hint.tooltip,
								}
								: undefined,
						});
					}

					return result;
				},
			};
		},
	};
}

/**
 * true -> prop binding
 * false -> local binding
 */
type Scope = Record<string, boolean>;

/**
 * Refactored from https://github.com/vuejs/core/blob/main/packages/compiler-sfc/src/script/definePropsDestructure.ts
 */
export function findDestructuredProps(
	ts: TypeScript,
	ast: ts.SourceFile,
	props: MapIterator<string>,
) {
	const rootScope: Scope = Object.create(null);
	const scopeStack: Scope[] = [rootScope];
	const functionScopeStack: Scope[] = [rootScope];
	let currentScope: Scope | null = rootScope;
	const excludedIds = new WeakSet<ts.Identifier>();

	for (const prop of props) {
		rootScope[prop] = true;
	}

	function pushScope(isFunctionScope = false) {
		const scope = currentScope = Object.create(currentScope);
		scopeStack.push(scope);
		if (isFunctionScope) {
			functionScopeStack.push(scope);
		}
	}

	function popScope(isFunctionScope = false) {
		scopeStack.pop();
		if (isFunctionScope) {
			functionScopeStack.pop();
		}
		currentScope = scopeStack.at(-1) || null;
	}

	function registerLocalBinding(id: ts.Identifier, scope = currentScope) {
		excludedIds.add(id);
		if (scope) {
			scope[id.text] = false;
		}
	}

	const references: [ts.Identifier, boolean][] = [];

	walkFunctionScopeVarDeclarations(ast, true);
	walkScope(ast, true);
	walk(ast);

	return references;

	function walkScope(node: ts.Node, isRoot = false) {
		node.forEachChild(stmt => {
			if (ts.isVariableStatement(stmt)) {
				for (const decl of stmt.declarationList.declarations) {
					walkVariableDeclaration(decl, isRoot);
				}
			}
			else if (
				ts.isFunctionDeclaration(stmt)
				|| ts.isClassDeclaration(stmt)
			) {
				const declare = stmt.modifiers?.find(modifier => modifier.kind === ts.SyntaxKind.DeclareKeyword);
				if (!stmt.name || declare) {
					return;
				}
				registerLocalBinding(stmt.name);
			}
			else if (
				(ts.isForOfStatement(stmt) || ts.isForInStatement(stmt))
				&& ts.isVariableDeclarationList(stmt.initializer)
			) {
				walkVariableDeclaration(stmt.initializer.declarations[0]!, isRoot);
			}
			else if (
				ts.isLabeledStatement(stmt)
				&& ts.isVariableDeclaration(stmt.statement)
			) {
				walkVariableDeclaration(stmt.statement, isRoot);
			}
		});
	}

	function walkVariableDeclaration(
		decl: ts.VariableDeclaration,
		isRoot = false,
		scope = currentScope,
	) {
		const { initializer, name } = decl;
		const isDefineProps = isRoot
			&& initializer
			&& ts.isCallExpression(initializer)
			&& ts.isIdentifier(initializer.expression)
			&& initializer.expression.text === 'defineProps';

		for (const { id } of collectBindingIdentifiers(ts, name)) {
			if (isDefineProps) {
				excludedIds.add(id);
			}
			else {
				registerLocalBinding(id, scope);
			}
		}
	}

	function walkFunctionScopeVarDeclarations(scopeNode: ts.Node, isRoot = false) {
		const scope = functionScopeStack.at(-1)!;
		walk(scopeNode);

		function walk(parent: ts.Node) {
			parent.forEachChild(node => {
				if (
					isFunctionLike(ts, node)
					|| ts.isClassDeclaration(node)
					|| ts.isClassExpression(node)
				) {
					return;
				}

				if (
					ts.isVariableDeclarationList(node)
					&& !(node.flags & ts.NodeFlags.BlockScoped)
				) {
					for (const decl of node.declarations) {
						walkVariableDeclaration(decl, isRoot && node.parent.parent === scopeNode, scope);
					}
				}

				walk(node);
			});
		}
	}

	function walkFunctionDeclaration(node: ts.SignatureDeclaration) {
		if ('name' in node && node.name && ts.isIdentifier(node.name)) {
			registerLocalBinding(node.name);
		}

		for (const p of node.parameters) {
			for (const { id } of collectBindingIdentifiers(ts, p)) {
				registerLocalBinding(id);
			}
		}
	}

	function walk(parent: ts.Node) {
		parent.forEachChild(node => {
			if (enter(node) ?? true) {
				walk(node);
				leave(node);
			}
		});

		function enter(node: ts.Node) {
			if (
				ts.isTypeLiteralNode(node)
				|| ts.isTypeReferenceNode(node)
			) {
				return false;
			}

			if (isFunctionLike(ts, node)) {
				pushScope(true);
				walkFunctionDeclaration(node);
				if ('body' in node && node.body) {
					walkFunctionScopeVarDeclarations(node.body);
					walkScope(node.body);
				}
				return;
			}

			if (ts.isCatchClause(node)) {
				pushScope();
				const { variableDeclaration: p } = node;
				if (p && ts.isIdentifier(p.name)) {
					registerLocalBinding(p.name);
				}
				walkScope(node.block);
				return;
			}

			if (
				ts.isBlock(node)
				&& !isFunctionLike(ts, parent)
				&& !ts.isCatchClause(parent)
			) {
				pushScope();
				walkScope(node);
				return;
			}

			if (
				ts.isIdentifier(node)
				&& isReferencedIdentifier(node, parent)
				&& !excludedIds.has(node)
			) {
				const name = node.text;
				if (currentScope![name]) {
					const isShorthand = ts.isShorthandPropertyAssignment(parent);
					references.push([node, isShorthand]);
				}
			}
		}

		function leave(node: ts.Node) {
			if (isFunctionLike(ts, node)) {
				popScope(true);
			}
			else if (
				ts.isCatchClause(node)
				|| (
					ts.isBlock(node)
					&& !isFunctionLike(ts, parent)
					&& !ts.isCatchClause(parent)
				)
			) {
				popScope();
			}
		}
	}

	// TODO: more conditions
	function isReferencedIdentifier(
		id: ts.Identifier,
		parent: ts.Node | null,
	) {
		if (!parent) {
			return false;
		}

		if (id.text === 'arguments') {
			return false;
		}

		if (
			ts.isExpressionWithTypeArguments(parent)
			|| ts.isInterfaceDeclaration(parent)
			|| ts.isTypeAliasDeclaration(parent)
			|| ts.isPropertySignatureDeclaration(parent)
		) {
			return false;
		}

		if (
			ts.isPropertyAccessExpression(parent)
			|| ts.isPropertyAssignment(parent)
			|| ts.isPropertyDeclaration(parent)
		) {
			if (parent.name === id) {
				return false;
			}
		}

		if (
			ts.isBindingElement(parent)
			|| ts.isImportSpecifier(parent)
			|| ts.isExportSpecifier(parent)
		) {
			if (parent.propertyName === id) {
				return false;
			}
		}

		return true;
	}
}
