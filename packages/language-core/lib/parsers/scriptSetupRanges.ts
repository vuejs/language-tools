import type * as ts from 'typescript';
import type { TextRange, VueCompilerOptions } from '../types';
import { collectBindingIdentifiers } from '../utils/collectBindings';
import { getNodeText, getStartEnd } from '../utils/shared';
import { isJSDocImportTag } from '../utils/typeGuards';
import { type EventName, getDeclaredEventNames, getEmittedEventNames } from './eventNames';
import { parseOptionsFromExtression } from './scriptRanges';
import {
	getClosestMultiLineCommentRange,
	getPropertyName,
	getSyntaxError,
	getUnwrappedExpression,
	parseBindings,
} from './utils';

const tsCheckRE = /^\/\/(?:\s*@ts-(?:no)?check(?:$|\s)|\/\s*<reference\s)/;

export interface CallExpressionRange {
	callExp: TextRange;
	exp: TextRange;
	arg?: TextRange;
	typeArg?: TextRange;
}

export interface DefineModel {
	arg?: TextRange;
	localName?: TextRange;
	/** The string literal of the name, and its value. */
	name?: TextRange & { text: string };
	type?: TextRange;
	modifierType?: TextRange;
	/** The type argument of what the component writes, where its update event gives the parent just that. */
	emitType?: TextRange;
	/** The whole `type` option, with the JSDoc cast that its value may have. */
	runtimeType?: TextRange;
	defaultValue?: TextRange;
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
	/** The names of the events in the calls of its result. */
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

/** A statement with `declare`, which TypeScript accepts at module scope only. Its range starts with its comments. */
export interface AmbientStatement extends TextRange {
	/** `declare`, or `export declare`. */
	modifiers: Omit<TextRange, 'node'>;
}

export interface ScriptSetupRanges extends ReturnType<typeof parseScriptSetupRanges> {}

export function parseScriptSetupRanges(
	ts: typeof import('typescript'),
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
	const importsAfterSection: TextRange[] = [];
	const ambientStatements: AmbientStatement[] = [];

	ts.forEachChild(sourceFile, node => {
		if (foundNonImportExportNode) {
			// an import is one wherever it stands, and has to reach module scope with those of the section
			if (ts.isImportDeclaration(node) || ts.isImportEqualsDeclaration(node)) {
				importsAfterSection.push(getStartEnd(ts, node, sourceFile));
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
		// `jsDoc` is internal to TypeScript: it holds every JSDoc comment before the node, where the public API gives the
		// last one only
		const jsDocs = (node as { jsDoc?: ts.JSDoc[] }).jsDoc ?? [];
		const importJsDocOffsets = jsDocs
			.filter(jsDoc => jsDoc.tags?.some(tag => isJSDocImportTag(ts, tag)))
			.map(jsDoc => jsDoc.pos);
		const documents = !!jsDocs.at(-1)?.tags?.some(tag => !isJSDocImportTag(ts, tag));
		let bodyCommentIndex = 0;
		commentRanges.forEach((range, index) => {
			if (
				importJsDocOffsets.includes(range.pos)
				&& !(documents && index === commentRanges.length - 1)
			) {
				bodyCommentIndex = index + 1;
			}
		});
		importSectionEndOffset = commentRanges[bodyCommentIndex]?.pos
			?? commentRanges[bodyCommentIndex - 1]?.end
			?? getStartEnd(ts, node, sourceFile).start;
		foundNonImportExportNode = true;
	});
	for (const node of sourceFile.statements) {
		const { start, end } = getStartEnd(ts, node, sourceFile);
		// what is in the import section is at module scope already
		if (start < importSectionEndOffset || ts.isImportDeclaration(node) || ts.isImportEqualsDeclaration(node)) {
			continue;
		}
		const declareKeyword = ts.canHaveModifiers(node)
			&& ts.getModifiers(node)?.find(mod => mod.kind === ts.SyntaxKind.DeclareKeyword);
		if (declareKeyword) {
			const comment = ts.getLeadingCommentRanges(text, node.pos)?.find(({ pos }) => pos >= leadingCommentEndOffset);
			ambientStatements.push({
				node,
				start: comment?.pos ?? start,
				end,
				modifiers: { start, end: declareKeyword.end },
			});
		}
	}
	ts.forEachChild(sourceFile, node => visitNode(node, [sourceFile]));

	if (defineEmits?.name) {
		defineEmits.emittedNames.push(...getEmittedEventNames(ts, sourceFile, defineEmits.name, sourceFile));
	}

	return {
		bindings: parseBindings(ts, sourceFile, vueCompilerOptions.extensions),
		leadingCommentEndOffset,
		importSectionEndOffset,
		importsAfterSection,
		ambientStatements,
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
			const callText = ts.idText(node.expression);
			if (vueCompilerOptions.macros.defineModel.includes(callText)) {
				let localName: TextRange | undefined;
				let propName: ts.Expression | undefined;
				let options: ts.Expression | undefined;
				let type: TextRange | undefined;
				let modifierType: TextRange | undefined;
				let emitType: TextRange | undefined;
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
					if (ts.isStringLiteralLike(node.arguments[0]!)) {
						propName = node.arguments[0];
					}
					else {
						options = node.arguments[0];
					}
				}

				// With a `get` option, the ref has the type that `get` returns rather than the type of the prop.
				if (ts.isVariableDeclaration(parent) && !(options && mayHaveOption(options, 'get'))) {
					if (ts.isIdentifier(parent.name)) {
						localName = _getStartEnd(parent.name);
					}
					else if (ts.isArrayBindingPattern(parent.name)) {
						const [model] = parent.name.elements;
						if (model && ts.isBindingElement(model) && !model.dotDotDotToken && ts.isIdentifier(model.name)) {
							localName = _getStartEnd(model.name);
						}
					}
				}

				// the event gives the parent what the `set` option returns, of which Vue has no type
				if (node.typeArguments?.[3] && !(options && mayHaveOption(options, 'set'))) {
					emitType = _getStartEnd(node.typeArguments[3]);
				}

				if (options && ts.isObjectLiteralExpression(options)) {
					for (const property of options.properties) {
						const name = property.name && getPropertyName(ts, property.name);
						let initializer: ts.Node;
						if (ts.isPropertyAssignment(property)) {
							initializer = property.initializer;
						}
						else if (ts.isMethodDeclaration(property) && name === 'default') {
							initializer = property;
						}
						else {
							continue;
						}

						switch (name) {
							case 'type': {
								runtimeType = _getStartEnd(property);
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
				if (propName && ts.isStringLiteralLike(propName)) {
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
						const name = ts.idText(id);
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
						if (key && !element.dotDotDotToken && element.initializer && !ts.isComputedPropertyName(key)) {
							defineProps.destructuredDefaults.push({
								key: _getNodeText(key),
								value: _getStartEnd(element.initializer),
							});
						}
					}
				}
				else if (
					ts.isCallExpression(parent)
					&& vueCompilerOptions.macros.withDefaults.includes(_getNameOrText(parent.expression))
				) {
					const grand = parents.at(-2);
					if (grand && ts.isVariableDeclaration(grand) && ts.isIdentifier(grand.name)) {
						defineProps.name = ts.idText(grand.name);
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
				const call = parseCallExpression(node);
				// the generated code has the argument in a type
				if (!hasSyntaxError(call.arg)) {
					useCssModule.push(call);
				}
			}
			else if (vueCompilerOptions.composables.useSlots.includes(callText)) {
				useSlots.push(parseCallExpression(node));
			}
			else if (
				vueCompilerOptions.composables.useTemplateRef.includes(callText)
				&& !node.typeArguments?.length
			) {
				const call = parseCallExpressionAssignment(node, parent);
				useTemplateRef.push(hasSyntaxError(call.arg) ? { ...call, arg: undefined } : call);
			}
		}

		ts.forEachChild(node, child => {
			if (ts.isFunctionLike(node)) {
				return;
			}
			parents.push(node);
			visitNode(child, parents);
			parents.pop();
		});
	}

	/** A variable, a spread or a computed name may provide the `get` or `set` option of a model, too. */
	function mayHaveOption(options: ts.Expression, option: 'get' | 'set') {
		return !ts.isObjectLiteralExpression(options)
			|| options.properties.some(({ name }) => {
				const text = name && getPropertyName(ts, name);
				return text === undefined || text === option;
			});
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
			name: ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)
				? ts.idText(parent.name)
				: undefined,
			...parseCallExpression(node),
		};
	}

	function parseNames(node: ts.Expression | undefined) {
		// an empty array gives a component of any props
		if (!node || !ts.isArrayLiteralExpression(node) || !node.elements.length) {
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

	function hasSyntaxError(range: TextRange | undefined) {
		return !!range && !!getSyntaxError(ts, sourceFile, range.start, range.end);
	}

	function _getStartEnd(node: ts.Node) {
		return getStartEnd(ts, node, sourceFile);
	}

	function _getNodeText(node: ts.Node) {
		return getNodeText(ts, node, sourceFile);
	}

	/** The name of an identifier, and the source text of any other node. */
	function _getNameOrText(node: ts.Node) {
		return ts.isIdentifier(node) ? ts.idText(node) : _getNodeText(node);
	}
}

function getStatementRange(
	ts: typeof import('typescript'),
	parents: ts.Node[],
	node: ts.Node,
	ast: ts.SourceFile,
) {
	let statementRange: TextRange | undefined;
	for (let i = parents.length - 1; i >= 0; i--) {
		const statement = parents[i]!;
		if (ts.isStatement(statement)) {
			ts.forEachChild(statement, child => {
				const range = getStartEnd(ts, child, ast);
				statementRange ??= range;
				statementRange.end = range.end;
			});
			break;
		}
	}
	if (!statementRange) {
		statementRange = getStartEnd(ts, node, ast);
	}
	return statementRange;
}
