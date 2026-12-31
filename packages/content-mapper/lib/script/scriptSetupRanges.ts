import { camelize } from '@vue/shared';
import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import type { TextRange, TypeScript, VueCompilerOptions } from '../types.js';
import { getNodeText, getPropertyKey, getStartEnd, hasSyntaxError, isStringLiteralLike } from '../typescript/nodes.js';
import { collectBindingIdentifiers } from './bindingPatterns.js';
import { type EventName, getDeclaredEventNames, getEmittedEventNames } from './eventNames.js';
import { getClosestMultiLineCommentRange, getUnwrappedExpression, parseBindings } from './scriptBindings.js';
import { parseOptionsFromExtression } from './scriptRanges.js';

const tsCheckRE = /^\/\/(?:\s*@ts-(?:no)?check(?:$|\s)|\/\s*<reference\s)/;

export interface CallExpressionRange {
	callExp: TextRange;
	exp: TextRange;
	arg?: TextRange;
	typeArg?: TextRange;
}

export interface DefineModel {
	arg?: TextRange;
	/** The variable of the ref, where the ref has the type of the prop. */
	localName?: TextRange;
	/** The literal of the name, and its value. */
	name?: TextRange & { text: string };
	type?: TextRange;
	modifierType?: TextRange;
	/** The type argument that the update event has, and whether it takes parentheses in a union. */
	emitType?: TextRange & { needsParentheses: boolean };
	/** The whole `type` option, with the JSDoc cast that its value may have. */
	runtimeType?: TextRange;
	defaultValue?: TextRange;
	/** A `default` written as a method, `default(props) {}`, with the range of its name. */
	defaultMethod?: TextRange & { name: TextRange };
	required?: boolean;
	comments?: TextRange;
}

export interface DefineProps extends CallExpressionRange {
	name?: string;
	/** The string literals of an argument that is an array of nothing else, as `['foo', 'bar']`. */
	argNames?: TextRange[];
	destructured?: Map<string, ts.Expression | undefined>;
	destructuredRest?: string;
	/** The default values of the destructure, by the text of the prop name as written (`a`, `'foo-bar'`). */
	destructuredDefaults?: { key: string; value: TextRange }[];
	statement: TextRange;
}

export interface DefineEmits extends CallExpressionRange {
	name?: string;
	hasUnionTypeArg?: boolean;
	/** The names of the events that the call declares in place. */
	declaredNames: EventName[];
	/** The names of the events in the calls of what it returns. */
	emittedNames: EventName[];
	statement: TextRange;
}

export interface DefineSlots extends CallExpressionRange {
	name?: string;
	statement: TextRange;
}

export interface DefineOptions extends CallExpressionRange {
	name?: string;
	inheritAttrs?: string;
}

export interface UseTemplateRef extends CallExpressionRange {
	name?: string;
}

/**
 * A range with one or more of the statements that stand after other code and that TypeScript accepts at module scope only,
 * and the blanks and comments around them.
 */
export interface ModuleStatements {
	start: number;
	end: number;
	/** The statements and comments in the range. A statement can start at each offset of the range that is not inside one. */
	taken: { start: number; end: number }[];
}

/** A statement with `declare` that has a form without it, which TypeScript accepts in a function. */
export interface AmbientDeclaration {
	node: ts.VariableStatement | ts.FunctionDeclaration | ts.TypeAliasDeclaration | ts.InterfaceDeclaration;
	/** `declare`, or `export declare`. */
	modifiers: { start: number; end: number };
}

export interface ScriptSetupRanges extends ReturnType<typeof parseScriptSetupRanges> {}

export function parseScriptSetupRanges(
	ts: TypeScript,
	sourceFile: ts.SourceFile,
	vueCompilerOptions: VueCompilerOptions,
) {
	const defineModel: DefineModel[] = [];
	let defineProps: DefineProps | undefined;
	let withDefaults: CallExpressionRange | undefined;
	let defineEmits: DefineEmits | undefined;
	let defineSlots: DefineSlots | undefined;
	let defineExpose: CallExpressionRange | undefined;
	let defineOptions: DefineOptions | undefined;
	const useAttrs: CallExpressionRange[] = [];
	const useCssModule: CallExpressionRange[] = [];
	const useSlots: CallExpressionRange[] = [];
	const useTemplateRef: UseTemplateRef[] = [];
	const text = sourceFile.text;

	const leadingCommentRanges = ts.getLeadingCommentRanges(text, 0)?.reverse() ?? [];
	const leadingCommentEndOffset = leadingCommentRanges.find(
		range => tsCheckRE.test(text.slice(range.pos, range.end)),
	)?.end ?? 0;

	let foundNonImportExportNode = false;
	let importSectionEndOffset = 0;
	const jsDocImportOffsets: number[] = [];
	const moduleStatements: ModuleStatements[] = [];
	const ambientDeclarations: AmbientDeclaration[] = [];

	sourceFile.forEachChild(node => {
		if (foundNonImportExportNode) {
			return;
		}
		// a JSDoc tag in JavaScript, as `@typedef`, is reparsed into a statement that starts inside its comment
		if (node.flags & ts.NodeFlags.Reparsed) {
			if (node.kind === ts.SyntaxKind.JSImportDeclaration) {
				jsDocImportOffsets.push(node.pos);
			}
			return;
		}
		if (
			ts.isImportDeclaration(node)
			|| ts.isExportDeclaration(node)
			|| ts.isEmptyStatement(node)
			// fix https://github.com/vuejs/language-tools/issues/1223
			|| ts.isImportEqualsDeclaration(node)
		) {
			return;
		}

		if (
			(ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node))
			&& node.modifiers?.some(mod => mod.kind === ts.SyntaxKind.ExportKeyword)
		) {
			return;
		}

		const commentRanges = (ts.getLeadingCommentRanges(text, node.pos) ?? []).sort((a, b) => a.pos - b.pos);
		// A JSDoc `@import` is an import, so its comment ends the import section, unless the comment documents the
		// statement too: one comment has one place.
		const documentation = node.jsDoc?.at(-1);
		const documents = !!documentation
			&& ts.isJSDoc(documentation)
			&& !!documentation.tags?.some(tag => !ts.isJSDocImportTag(tag));
		let bodyCommentIndex = 0;
		commentRanges.forEach((range, index) => {
			if (
				jsDocImportOffsets.some(offset => range.pos < offset && offset < range.end)
				&& !(documents && index === commentRanges.length - 1)
			) {
				bodyCommentIndex = index + 1;
			}
		});
		importSectionEndOffset = commentRanges[bodyCommentIndex]?.pos
			?? commentRanges[bodyCommentIndex - 1]?.end
			?? getStartEnd(node, sourceFile).start;
		foundNonImportExportNode = true;
	});
	// what is in the import section is at module scope already
	const bodyStart = Math.max(importSectionEndOffset, leadingCommentEndOffset);
	for (const node of sourceFile.statements) {
		const start = node.getStart(sourceFile);
		if (start < bodyStart || node.flags & ts.NodeFlags.Reparsed) {
			continue;
		}
		// an import is one wherever it stands
		if (ts.isImportDeclaration(node) || ts.isImportEqualsDeclaration(node)) {
			addModuleStatement(node, start);
			continue;
		}
		const modifiers = (node as Partial<ts.VariableStatement>).modifiers;
		const declareKeyword = modifiers?.find(mod => mod.kind === ts.SyntaxKind.DeclareKeyword);
		if (!declareKeyword) {
			continue;
		}
		const isExported = modifiers!.some(mod => mod.kind === ts.SyntaxKind.ExportKeyword);
		if (
			ts.isVariableStatement(node)
			|| ts.isFunctionDeclaration(node)
			// an exported type is for the files that import it
			|| !isExported && (ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node))
		) {
			// in its place, its type may use the type parameters of the component and the types of the setup code
			ambientDeclarations.push({ node, modifiers: { start, end: declareKeyword.end } });
		}
		else {
			// with its comments: its documentation, or a `@ts-ignore`
			const comment = ts.getLeadingCommentRanges(text, node.pos)?.find(({ pos }) => pos >= bodyStart);
			addModuleStatement(node, comment?.pos ?? start);
		}
	}
	sourceFile.forEachChild(node => visitNode(node, [sourceFile]));
	if (defineEmits?.name) {
		defineEmits.emittedNames.push(...getEmittedEventNames(ts, sourceFile, defineEmits.name, sourceFile));
	}

	/**
	 * Adds the text of `node` from `start` to `moduleStatements`: with the line breaks before and behind it, where it has
	 * its lines for itself, and in one range with a statement on the line before, which has the same line break.
	 */
	function addModuleStatement(node: ts.Node, start: number) {
		let { end } = node;
		const comments = ts.getTrailingCommentRanges(text, end) ?? [];
		const taken = [
			// without its `;`, the statement can go on at its end
			{ start, end: text[end - 1] === ';' ? end : end + 1 },
			...comments.map(({ pos, end, kind }) => ({
				start: pos,
				end: kind === ts.SyntaxKind.SingleLineCommentTrivia ? end + 1 : end,
			})),
		];
		const lineEnd = comments.at(-1)?.end ?? end;
		const lineBreak = /^[ \t]*(?:\r\n?|\n)/.exec(text.slice(lineEnd));
		if (lineBreak) {
			end = lineEnd + lineBreak[0].length;
		}
		start = Math.max(bodyStart, start - /(?:(?:\r\n?|\n)[ \t]*)?$/.exec(text.slice(0, start))![0].length);
		const last = moduleStatements.at(-1);
		if (last && start < last.end) {
			last.end = end;
			last.taken.push(...taken);
		}
		else {
			moduleStatements.push({ start, end, taken });
		}
	}

	return {
		bindings: parseBindings(ts, sourceFile),
		leadingCommentEndOffset,
		importSectionEndOffset,
		moduleStatements,
		ambientDeclarations,
		defineModel,
		defineProps,
		withDefaults,
		defineEmits,
		defineSlots,
		defineExpose,
		defineOptions,
		useAttrs,
		useCssModule,
		useSlots,
		useTemplateRef,
	};

	function visitNode(node: ts.Node, parents: ts.Node[]) {
		const parent = parents[parents.length - 1]!;
		if (
			ts.isCallExpression(node)
			&& ts.isIdentifier(node.expression)
		) {
			const callText = node.expression.text;
			if (vueCompilerOptions.macros.defineModel.includes(callText)) {
				let localName: TextRange | undefined;
				let propName: ts.Expression | undefined;
				let options: ts.Expression | undefined;
				let type: TextRange | undefined;
				let modifierType: TextRange | undefined;
				let emitType: DefineModel['emitType'];
				let runtimeType: TextRange | undefined;
				let defaultValue: TextRange | undefined;
				let defaultMethod: DefineModel['defaultMethod'];
				let required = false;

				if (node.typeArguments) {
					if (node.typeArguments.length >= 1) {
						type = _getStartEnd(node.typeArguments[0]!);
					}
					if (node.typeArguments.length >= 2) {
						modifierType = _getStartEnd(node.typeArguments[1]!);
					}
				}

				if (node.arguments.length >= 2) {
					propName = node.arguments[0];
					options = node.arguments[1];
				}
				else if (node.arguments.length >= 1) {
					if (isStringLiteralLike(ts, node.arguments[0]!)) {
						propName = node.arguments[0];
					}
					else {
						options = node.arguments[0];
					}
				}

				if (node.typeArguments?.length) {
					// The fourth is what the component writes. The event gives the parent what the `set` option returns, of which
					// Vue has no type.
					const typeNode = !(options && mayHaveOption(options, 'set')) && node.typeArguments[3]
						|| node.typeArguments[0]!;
					emitType = {
						..._getStartEnd(typeNode),
						needsParentheses: ts.isFunctionTypeNode(typeNode) || ts.isConstructorTypeNode(typeNode)
							|| ts.isConditionalTypeNode(typeNode),
					};
				}

				// with a `get` option, the ref has the type that `get` returns, not that of the prop
				if (ts.isVariableDeclaration(parent) && !(options && mayHaveOption(options, 'get'))) {
					if (ts.isIdentifier(parent.name)) {
						localName = _getStartEnd(parent.name);
					}
					else if (ts.isArrayBindingPattern(parent.name)) {
						// `const [model, modifiers] = defineModel()`
						const [model] = parent.name.elements;
						if (
							model && ts.isBindingElement(model) && !model.dotDotDotToken && model.name && ts.isIdentifier(model.name)
						) {
							localName = _getStartEnd(model.name);
						}
					}
				}

				if (options && ts.isObjectLiteralExpression(options)) {
					for (const property of options.properties) {
						if (ts.isSpreadAssignment(property)) {
							continue;
						}
						const key = getPropertyKey(ts, property.name);
						let initializer: ts.Node;
						if (ts.isPropertyAssignment(property)) {
							initializer = property.initializer;
						}
						else if (ts.isMethodDeclaration(property) && key === 'default') {
							initializer = property;
						}
						else {
							continue;
						}

						switch (key) {
							case 'type': {
								// of a type that is not finished nothing is known; the default or the name still give one
								if (!hasSyntaxError(ts, property)) {
									runtimeType = _getStartEnd(property);
								}
								break;
							}
							case 'default': {
								if (ts.isPropertyAssignment(property)) {
									defaultValue = _getStartEnd(initializer);
								}
								else if (ts.isMethodDeclaration(property) && !property.asteriskToken) {
									defaultMethod = { ..._getStartEnd(property), name: _getStartEnd(property.name) };
								}
								break;
							}
							case 'required': {
								if (initializer.kind === ts.SyntaxKind.TrueKeyword) {
									required = true;
								}
								break;
							}
						}
					}
				}

				let name: DefineModel['name'];
				if (propName && isStringLiteralLike(ts, propName) && !hasSyntaxError(ts, propName)) {
					name = { ..._getStartEnd(propName), text: propName.text };
				}

				defineModel.push({
					localName,
					name,
					type,
					modifierType,
					emitType,
					runtimeType,
					defaultValue,
					defaultMethod,
					required,
					comments: getClosestMultiLineCommentRange(ts, node, parents, sourceFile),
					arg: _getStartEnd(node),
				});
			}
			else if (vueCompilerOptions.macros.defineProps.includes(callText)) {
				defineProps = {
					...parseCallExpressionAssignment(node, parent),
					argNames: parseNames(node.arguments[0]),
					statement: getStatementRange(ts, parents, node, sourceFile),
				};
				if (ts.isVariableDeclaration(parent) && ts.isObjectBindingPattern(parent.name)) {
					defineProps.destructured = new Map();
					const identifiers = collectBindingIdentifiers(ts, parent.name);
					for (const { id, isRest, initializer } of identifiers) {
						const name = id.text;
						if (isRest) {
							defineProps.destructuredRest = name;
						}
						else {
							defineProps.destructured.set(name, initializer);
						}
					}
					defineProps.destructuredDefaults = [];
					for (const element of parent.name.elements) {
						const key: ts.Node | undefined = element.propertyName ?? element.name;
						if (
							key && !element.dotDotDotToken && element.initializer && !ts.isComputedPropertyName(key)
							&& !hasSyntaxError(ts, key)
						) {
							defineProps.destructuredDefaults.push({
								key: _getNodeText(key),
								value: _getStartEnd(element.initializer),
							});
						}
					}
				}
				else if (
					ts.isCallExpression(parent)
					&& vueCompilerOptions.macros.withDefaults.includes(
						ts.isIdentifier(parent.expression) ? parent.expression.text : _getNodeText(parent.expression),
					)
				) {
					const grand = parents.at(-2);
					if (grand && ts.isVariableDeclaration(grand)) {
						defineProps.name = ts.isIdentifier(grand.name) ? grand.name.text : _getNodeText(grand.name);
					}
				}
			}
			else if (vueCompilerOptions.macros.withDefaults.includes(callText)) {
				const [, arg] = node.arguments;
				withDefaults = {
					callExp: _getStartEnd(node),
					exp: _getStartEnd(node.expression),
					arg: arg ? _getStartEnd(arg) : undefined,
				};
			}
			else if (vueCompilerOptions.macros.defineEmits.includes(callText)) {
				const declaration = node.typeArguments?.[0] ?? node.arguments[0];
				defineEmits = {
					...parseCallExpressionAssignment(node, parent),
					statement: getStatementRange(ts, parents, node, sourceFile),
					declaredNames: declaration ? [...getDeclaredEventNames(ts, declaration, sourceFile)] : [],
					emittedNames: [],
				};
				if (node.typeArguments?.length && ts.isTypeLiteralNode(node.typeArguments[0]!)) {
					for (const member of node.typeArguments[0].members) {
						if (ts.isCallSignatureDeclaration(member)) {
							const type = member.parameters[0]?.type;
							if (type && ts.isUnionTypeNode(type)) {
								defineEmits.hasUnionTypeArg = true;
								break;
							}
						}
					}
				}
			}
			else if (vueCompilerOptions.macros.defineSlots.includes(callText)) {
				defineSlots = {
					...parseCallExpressionAssignment(node, parent),
					statement: getStatementRange(ts, parents, node, sourceFile),
				};
			}
			else if (vueCompilerOptions.macros.defineExpose.includes(callText)) {
				defineExpose = parseCallExpression(node);
			}
			else if (vueCompilerOptions.macros.defineOptions.includes(callText)) {
				const [arg] = node.arguments;
				const options = arg && ts.isObjectLiteralExpression(getUnwrappedExpression(ts, arg))
					? parseOptionsFromExtression(ts, arg, sourceFile)
					: undefined;
				defineOptions = {
					...parseCallExpression(node),
					name: options?.name?.node.text,
					inheritAttrs: options?.inheritAttrs,
				};
			}
			else if (vueCompilerOptions.composables.useAttrs.includes(callText)) {
				useAttrs.push(parseCallExpression(node));
			}
			else if (vueCompilerOptions.composables.useCssModule.includes(callText)) {
				useCssModule.push(parseCallExpression(node));
			}
			else if (vueCompilerOptions.composables.useSlots.includes(callText)) {
				useSlots.push(parseCallExpression(node));
			}
			else if (
				vueCompilerOptions.composables.useTemplateRef.includes(callText)
				&& !node.typeArguments?.length
			) {
				useTemplateRef.push(parseCallExpressionAssignment(node, parent));
			}
		}

		node.forEachChild(child => {
			if (ts.isFunctionLikeDeclaration(node)) {
				return;
			}
			parents.push(node);
			visitNode(child, parents);
			parents.pop();
		});
	}

	/** A variable, a spread and a name that only its value tells may be the `get` or `set` option of a model, too. */
	function mayHaveOption(options: ts.Expression, option: 'get' | 'set') {
		return !ts.isObjectLiteralExpression(options)
			|| options.properties.some(property =>
				ts.isSpreadAssignment(property) || (getPropertyKey(ts, property.name) ?? option) === option
			);
	}

	function parseCallExpression(node: ts.CallExpression) {
		return {
			callExp: _getStartEnd(node),
			exp: _getStartEnd(node.expression),
			arg: node.arguments.length ? _getStartEnd(node.arguments[0]!) : undefined,
			typeArg: node.typeArguments?.length ? _getStartEnd(node.typeArguments[0]!) : undefined,
		};
	}

	function parseCallExpressionAssignment(node: ts.CallExpression, parent: ts.Node) {
		return {
			name: ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name) ? parent.name.text : undefined,
			...parseCallExpression(node),
		};
	}

	function parseNames(node: ts.Expression | undefined) {
		// an empty array gives a component of any props
		if (!node || !ts.isArrayLiteralExpression(node) || !node.elements.length || hasSyntaxError(ts, node)) {
			return;
		}
		const names = new Set<string>();
		for (const element of node.elements) {
			// each name once, and written without escapes
			if (
				!ts.isStringLiteral(element) || _getNodeText(element).slice(1, -1) !== element.text || names.has(element.text)
			) {
				return;
			}
			names.add(element.text);
		}
		return node.elements.map(_getStartEnd);
	}

	function _getStartEnd(node: ts.Node) {
		return getStartEnd(node, sourceFile);
	}

	function _getNodeText(node: ts.Node) {
		return getNodeText(node, sourceFile);
	}
}

function getStatementRange(
	ts: TypeScript,
	parents: ts.Node[],
	node: ts.Node,
	ast: ts.SourceFile,
) {
	let statementRange: TextRange | undefined;
	for (let i = parents.length - 1; i >= 0; i--) {
		const statement = parents[i]!;
		if (ts.isStatement(statement)) {
			statement.forEachChild(child => {
				const range = getStartEnd(child, ast);
				statementRange ??= range;
				statementRange.end = range.end;
			});
			break;
		}
	}
	if (!statementRange) {
		statementRange = getStartEnd(node, ast);
	}
	return statementRange;
}

/** The prop that `defineModel` declares. */
export function getDefineModelPropName(defineModel: DefineModel) {
	return defineModel.name ? camelize(defineModel.name.text) : 'modelValue';
}
