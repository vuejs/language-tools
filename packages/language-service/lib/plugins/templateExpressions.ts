import {
	type CompletionItem,
	type CompletionItemKind,
	getSourceRange,
	type LanguageServicePlugin,
	transformCompletionItem,
} from '@volar/language-service';
import type * as CompilerDOM from '@vue/compiler-dom';
import {
	collectBindingNames,
	forEachInterpolationNode,
	type IRBlock,
	parseVForNode,
	type TemplateReference,
	type ts,
	type TypeScript,
} from '@vue/content-mapper';
import { identifierRE } from '@vue/content-mapper/lib/names.js';
import { URI } from 'vscode-uri';
import { getScriptNames } from '../componentImports.js';
import type { AutoImport, NameKind, Requests } from '../requests.js';
import type { VueVirtualCode } from '../virtualCode/index.js';
import {
	forEachScopeExpression,
	getExpressionBlock,
	getStyleBindingAt,
	resolveEmbeddedCode,
} from '../virtualCodeQueries.js';
import { getClassNamesAt } from './scopedClassCompletion.js';

// Keywords that may appear in a single JavaScript expression
const keywords = [
	'async',
	'delete',
	'false',
	'function',
	'in',
	'instanceof',
	'new',
	'null',
	'this',
	'true',
	'typeof',
	'void',
];

// Keywords that start a statement in the code of an inline handler or in a function body, as TypeScript lists them at a
// statement, without the declarations that a function body cannot hold, and those that Vue's compiler rejects in the
// code of a handler, which it parses as a script, not a function body: `return`, `using`, `await`.
const handlerStatementKeywords = [
	'break',
	'class',
	'const',
	'continue',
	'debugger',
	'do',
	'for',
	'if',
	'let',
	'switch',
	'throw',
	'try',
	'var',
	'while',
];
const statementKeywords = {
	'handler': handlerStatementKeywords,
	'function': [...handlerStatementKeywords, 'return', 'using'],
	'async function': [...handlerStatementKeywords, 'await', 'return', 'using'],
};

interface AutoImportData {
	__vue__autoImportValue: {
		uri: string;
		fileName: string;
		entry: AutoImport;
	};
}

interface VariableData {
	__vue__variable: {
		uri: string;
		fileName: string;
		/** The place of the name in the source text. */
		position: number;
		kind: NameKind;
	};
}

/**
 * Completes, at the start of an identifier in the expressions of the template and of `v-bind()` in the styles, the
 * JavaScript keywords, the setup bindings and template locals in scope, and what TypeScript can import by the name. The
 * TypeScript completion of these expressions lists only the template scope, which names a binding or local once one of
 * them uses it, and nothing at the key of an object, where all comes from here: the keys of the object, or the names that
 * a shorthand property can read where it has no type.
 */
export function create(
	{ getAutoImports, getExpectedValues, getImportEdits, getObjectKeys, getVariableInfo }: Requests,
): LanguageServicePlugin {
	return {
		name: 'vue-template-expressions',
		capabilities: {
			completionProvider: {
				resolveProvider: true,
			},
		},
		create(context) {
			const resolvedItems = new WeakSet<CompletionItem>();

			return {
				async provideCompletionItems(document, position) {
					const info = resolveEmbeddedCode(context, document);
					const block = info && getExpressionBlock(info.root.ir, info.code?.id);
					if (!block) {
						return;
					}
					const offset = document.offsetAt(position);
					const locals: string[] = [];
					const start = 'bindings' in block
						? getStyleBindingAt(block, offset)?.offset
						: block.ast && getExpressionStartAt(info.root.ts, block.ast, offset, locals);
					if (start === undefined) {
						return;
					}
					const text = document.getText().slice(start, offset);
					const word = /(?<![\w$])[\w$]*$/.exec(text)![0];
					if (/^\d/.test(word) || !isIdentifierStart(info.root.ts, text.slice(0, text.length - word.length))) {
						return;
					}
					// The edits of TypeScript's items are the editor's own: the name up to the cursor or, where the user chose it, all
					// of it.
					const insert = { start: document.positionAt(offset - word.length), end: position };
					const { length: rest } = /^[\w$]*/.exec(document.getText().slice(offset))![0];
					const replace = { start: insert.start, end: document.positionAt(offset + rest) };
					const getTextEdit = (newText: string) => rest ? { insert, replace, newText } : { range: insert, newText };
					const { getSetupBindings, getSetupConsts, getScopeBindings } = info.root.scriptAnalysis;
					const place = getPlaceAt(info.root, block, start, offset - word.length, offset);
					if (!place) {
						return;
					}
					const { fileName } = info.root;
					const items: CompletionItem[] = [];
					// TypeScript answers a name that a member of the template scope reads from the member, which lists the template
					// scope: not the names that the expression declares around it, nor, at a shorthand property, the keys of the
					// object; a keyword is no shorthand property.
					const { member, objectKey } = place;
					const attributeQuote = /(['"])\s*$/.exec(document.getText().slice(0, start))?.[1];
					const quote = attributeQuote === "'" ? '"' : "'";
					const enums = new Set<string>();
					const bindings = getSetupBindings();
					const { expressionLocals = [] } = member ?? objectKey ?? {};
					// A name that is the whole handler is a function to Vue, whose code has no `$event`: what follows the name can make
					// it a statement, like `$event.preventDefault()`, which has it.
					const handlerLocals = member?.statementStart === 'handler' ? ['$event'] : [];
					const allLocals = new Set([
						...expressionLocals,
						...locals,
						...objectKey ? place.scopeLocals : handlerLocals,
					]);
					const data = { uri: document.uri, fileName, position: block.offset + offset - word.length };
					// what TypeScript lists at the place: of the names around it none that a nearer variable hides
					let scopeNames = [
						...[...getScopeBindings()].filter(name => !allLocals.has(name)),
						...place.scopeLocals.filter(name => !expressionLocals.includes(name)),
					];
					if (objectKey || member?.isShorthand) {
						const keys = await getObjectKeys(fileName, data.position, info.root);
						// TypeScript lists the template scope where a shorthand property is being typed
						const entries = (keys?.entries ?? [])
							.filter(({ name }) => keys!.isTyped || objectKey && !allLocals.has(name));
						for (const { name, insertText = name, kind, sortText } of entries) {
							const [, quoted] = /^['"](.*)['"]$/.exec(insertText) ?? [];
							items.push({
								label: name,
								kind,
								// the keys before the names
								sortText: keys!.isTyped ? `10${sortText}` : sortText,
								filterText: quoted ?? insertText,
								textEdit: getTextEdit(
									quoted === undefined ? insertText : toStringLiteral(quoted, quote, attributeQuote),
								),
								data: {
									__vue__variable: { ...data, kind: keys!.isTyped ? 'objectKey' : 'scopeMember' },
								} satisfies VariableData,
							});
						}
						const { classNames = [] } = block === info.root.ir.template ? getClassNamesAt(info.root, offset) ?? {} : {};
						const names = new Set([
							...items.map(({ filterText }) => filterText),
							// not listed beside the keys of a type
							...objectKey && keys?.isTyped
								? []
								: [...keys?.entries.map(({ name }) => name) ?? [], ...allLocals, ...bindings, ...scopeNames],
						]);
						for (const name of classNames) {
							if (!names.has(name)) {
								items.push({
									label: name,
									kind: 12 satisfies typeof CompletionItemKind.Value,
									// before the names
									sortText: '10',
									textEdit: getTextEdit(
										identifierRE.test(name) ? name : toStringLiteral(name, quote, attributeQuote),
									),
								});
							}
						}
						if (objectKey) {
							if (!keys || keys.isTyped) {
								return { isIncomplete: !word || !keys, items };
							}
							scopeNames = entries.map(({ name }) => name);
						}
					}
					else {
						for (
							const keyword of [...keywords, ...member?.statementStart ? statementKeywords[member.statementStart] : []]
						) {
							items.push({
								label: keyword,
								kind: 14 satisfies typeof CompletionItemKind.Keyword,
								sortText: '15',
								textEdit: getTextEdit(keyword),
							});
						}
					}
					if (member?.isMissingValue && !word) {
						const values = await getExpectedValues(
							fileName,
							block.offset + place.toSource(member.offset),
							info.root,
						);
						for (const { kind, text } of values ?? []) {
							if (kind === 'enum') {
								enums.add(text);
								continue;
							}
							const label = kind === 'string' ? toStringLiteral(text, quote, attributeQuote) : text;
							items.push({
								label,
								kind: 12 satisfies typeof CompletionItemKind.Value,
								// before the template scope that TypeScript lists
								sortText: '10',
								textEdit: getTextEdit(label),
							});
						}
					}
					const listed = new Set([
						...scopeNames,
						...keywords,
						...Object.values(info.root.vueCompilerOptions.macros).flat(),
					]);
					for (const name of new Set([...allLocals, ...bindings])) {
						if (!listed.has(name)) {
							items.push({
								label: name,
								kind: 6 satisfies typeof CompletionItemKind.Variable,
								// like the template scope, before the keywords and what can be imported
								sortText: '11',
								textEdit: getTextEdit(name),
								...enums.has(name) && { preselect: true },
								data: {
									__vue__variable: {
										...data,
										kind: allLocals.has(name) || getSetupConsts().has(name) ? 'variable' : 'unwrappedVariable',
									},
								} satisfies VariableData,
							});
						}
					}
					// Like in a script, what can be imported is listed once a name is being typed. A file whose script is another file
					// has no place for an import.
					const autoImports = word && !objectKey && typeof info.root.ir.script?.src !== 'object'
						? await getAutoImports(fileName, word[0]!.toLowerCase(), info.root)
						: undefined;
					// also those that the template does not have, as a type
					const scriptNames = getScriptNames(info.root);
					for (const entry of autoImports?.imports ?? []) {
						if ([allLocals, bindings, scriptNames, listed].some(names => names.has(entry.name))) {
							continue;
						}
						items.push({
							label: entry.name,
							kind: entry.kind,
							sortText: entry.sortText,
							labelDetails: { description: entry.specifier },
							textEdit: getTextEdit(entry.name),
							data: {
								__vue__autoImportValue: { uri: document.uri, fileName, entry },
							} satisfies AutoImportData,
						});
					}
					return { isIncomplete: !word || !!autoImports?.isIncomplete, items };
				},

				async resolveCompletionItem(item) {
					const variable = (item.data as VariableData | undefined)?.__vue__variable;
					if (variable) {
						const { uri, fileName, position, kind } = variable;
						const root = resolveEmbeddedCode(context, URI.parse(uri))?.root;
						const info = root && await getVariableInfo(fileName, position, item.label, kind, root);
						if (info) {
							// as TypeScript shows a name that the template reads
							item.detail = `(property) ${item.label}: ${info.type}`;
							item.documentation = info.description
								? { kind: 'markdown', value: info.description }
								: undefined;
						}
						return item;
					}
					const data = (item.data as AutoImportData | undefined)?.__vue__autoImportValue;
					if (!data) {
						return item;
					}
					const info = resolveEmbeddedCode(context, URI.parse(data.uri));
					const { name } = data.entry;
					// not what was imported by hand after it was listed
					const edits = info && !info.root.scriptAnalysis.getSetupBindings().has(name)
							&& !info.root.scriptAnalysis.getScriptRanges()?.bindings.has(name)
						? await getImportEdits(data.fileName, data.entry, info.root)
						: undefined;
					if (!info || !edits) {
						return item;
					}
					const { embedded } = info;
					item = transformCompletionItem(
						item,
						embeddedRange => getSourceRange(embedded, embeddedRange),
						embedded.document,
						context,
					);
					// The import edits are in the source document already.
					item.additionalTextEdits = edits.map(edit => ({
						range: {
							start: embedded.source.positionAt(edit.pos),
							end: embedded.source.positionAt(edit.end),
						},
						newText: edit.newText,
					}));
					resolvedItems.add(item);
					return item;
				},

				transformCompletionItem(item) {
					if (resolvedItems.has(item)) {
						return item;
					}
				},
			};
		},
	};
}

/** The code of a string in an attribute value, in whose code its quote cannot stand. */
function toStringLiteral(text: string, quote: string, attributeQuote: string | undefined) {
	const code = JSON.stringify(text).slice(1, -1).replace(/\\"/g, '"').replaceAll(quote, `\\${quote}`);
	return quote + (attributeQuote ? code.replaceAll(attributeQuote, attributeQuote === '"' ? '\\x22' : '\\x27') : code)
		+ quote;
}

/**
 * The place of the word from `wordStart` to `offset` in the expression at `start` of the block, if the names of the
 * template scope belong there: where a member of the scope takes it (`member`), at the start of its name and in the
 * blanks that are its place, before it or, where no name is, before or after an expression or a statement; at the end of
 * a keyword that such a place follows; and in the rest of code that does not parse, which TypeScript does not have.
 * TypeScript answers any other place from the code alone: a type, the name of a declaration; but none at the key of an
 * object (`objectKey`), other than one in quotes.
 * `scopeLocals`: the names of the template's `v-for`s and slots that the template scope lists there.
 */
function getPlaceAt(
	root: VueVirtualCode,
	block: IRBlock,
	start: number,
	wordStart: number,
	offset: number,
): {
	member?: TemplateReference;
	objectKey?: TemplateReference;
	scopeLocals: readonly string[];
	toSource(offset: number): number;
} | undefined {
	// an expression is the same in each block scope that has it, and TypeScript answers from the first one
	for (const { block: scopeBlock, expression, offsets, scopeLocals } of forEachScopeExpression(root)) {
		const { code, references, repair } = expression;
		if (
			scopeBlock !== block || offsets.start < start || offsets.start > wordStart
			|| offset > offsets.toSource(code.length)
		) {
			continue;
		}
		const nameStart = offsets.toCode(wordStart);
		const getMember = (offset: number) =>
			references.find(({ member, offset: start, leading = 0, end }) =>
				member && start - leading <= offset && offset <= end
			);
		const member = getMember(nameStart);
		// a word at a place without a name is no name: a keyword, or the parameter of an arrow function
		const isName = member && (member.name || wordStart === offset);
		const isUnwritten = repair && repair.end < code.length && repair.end <= nameStart;
		const objectKey = references.find(({ isObjectKey, offset: start, end }) =>
			isObjectKey && start <= nameStart && offsets.toCode(offset) <= end
		);
		if (isName || isUnwritten || objectKey || getMember(offsets.toCode(offset))) {
			return { member, objectKey, scopeLocals, toSource: offset => offsets.toSource(offset) };
		}
		return;
	}
}

/** Whether a name may start at the end of `textBefore`, the code of an expression from its start. */
function isIdentifierStart(ts: TypeScript, textBefore: string) {
	const { SyntaxKind } = ts;
	const scanner = ts.createScanner(false, ts.LanguageVariant.Standard, textBefore);
	// for each `{` that is open, whether it is the one of a `${`
	const braces: boolean[] = [];
	let last: ts.SyntaxKind | undefined;
	let lastEnd = 0;
	for (let kind = scanner.scan(); kind !== SyntaxKind.EndOfFile; kind = scanner.scan()) {
		if (kind === SyntaxKind.CloseBraceToken && braces.pop()) {
			kind = scanner.reScanTemplateToken(false);
		}
		if (
			scanner.isUnterminated()
			|| (kind === SyntaxKind.SingleLineCommentTrivia && scanner.getTokenEnd() === textBefore.length)
		) {
			return false;
		}
		if (kind === SyntaxKind.OpenBraceToken) {
			braces.push(false);
		}
		else if (kind === SyntaxKind.TemplateHead || kind === SyntaxKind.TemplateMiddle) {
			braces.push(true);
		}
		if (kind > SyntaxKind.LastTriviaToken) {
			last = kind;
			lastEnd = scanner.getTokenEnd();
		}
	}
	switch (last) {
		case SyntaxKind.DotToken:
		case SyntaxKind.QuestionDotToken:
			return false;
		case SyntaxKind.NumericLiteral:
		case SyntaxKind.StringLiteral:
		case SyntaxKind.NoSubstitutionTemplateLiteral:
		case SyntaxKind.TemplateTail:
			return lastEnd < textBefore.length;
	}
	return true;
}

/** Also pushes to `locals` the names that the `v-for` and `v-slot` around the expression declare. */
export function getExpressionStartAt(
	ts: TypeScript,
	node: CompilerDOM.RootNode | CompilerDOM.TemplateChildNode,
	offset: number,
	locals: string[],
): number | undefined {
	// The location of a node does not tell whether the expression is in it: that of a `v-if` or `v-for` does not cover all
	// its branches or children, and the body of a pug mixin is out of the elements that call it. A body that several
	// calls have is read at the first one, as TypeScript reads it.
	switch (node.type) {
		case 5 satisfies CompilerDOM.NodeTypes.INTERPOLATION:
		case 8 satisfies CompilerDOM.NodeTypes.COMPOUND_EXPRESSION: {
			for (const { loc } of forEachInterpolationNode(node)) {
				if (offset >= loc.start.offset + 2 && offset <= loc.end.offset - 2) {
					return loc.start.offset + 2;
				}
			}
			return;
		}
		case 9 satisfies CompilerDOM.NodeTypes.IF: {
			for (const branch of node.branches) {
				const start = getExpressionStartAt(ts, branch, offset, locals);
				if (start !== undefined) {
					return start;
				}
			}
			return;
		}
		case 10 satisfies CompilerDOM.NodeTypes.IF_BRANCH:
		case 11 satisfies CompilerDOM.NodeTypes.FOR:
		case 1 satisfies CompilerDOM.NodeTypes.ELEMENT:
		case 0 satisfies CompilerDOM.NodeTypes.ROOT: {
			const expressions: CompilerDOM.ExpressionNode[] = [];
			if (node.type === 10 satisfies CompilerDOM.NodeTypes.IF_BRANCH && node.condition) {
				expressions.push(node.condition);
			}
			if (node.type === 11 satisfies CompilerDOM.NodeTypes.FOR) {
				expressions.push(node.parseResult.source);
			}
			if (node.type === 1 satisfies CompilerDOM.NodeTypes.ELEMENT) {
				for (const prop of node.props) {
					if (prop.type !== 7 satisfies CompilerDOM.NodeTypes.DIRECTIVE) {
						continue;
					}
					if (
						prop.arg && !(prop.arg.type === 4 satisfies CompilerDOM.NodeTypes.SIMPLE_EXPRESSION && prop.arg.isStatic)
					) {
						expressions.push(prop.arg);
					}
					// the v-for source is on the FOR node
					if (prop.exp && prop.name !== 'for') {
						expressions.push(prop.exp);
					}
				}
			}
			for (const expression of expressions) {
				if (offset >= expression.loc.start.offset && offset <= expression.loc.end.offset) {
					return expression.loc.start.offset;
				}
			}
			for (const child of node.children) {
				const start = getExpressionStartAt(ts, child, offset, locals);
				if (start !== undefined) {
					locals.unshift(...getDeclaredNames(ts, node));
					return start;
				}
			}
			return;
		}
	}
}

/** The names that the `v-for` or `v-slot` of `node` declares. */
function getDeclaredNames(ts: TypeScript, node: CompilerDOM.TemplateChildNode | CompilerDOM.RootNode): string[] {
	if (node.type === 11 satisfies CompilerDOM.NodeTypes.FOR) {
		const { leftExpressionText } = parseVForNode(node);
		return leftExpressionText ? getBindingNames(ts, `const [${leftExpressionText}]`) : [];
	}
	const names: string[] = [];
	if (node.type === 1 satisfies CompilerDOM.NodeTypes.ELEMENT) {
		for (const prop of node.props) {
			if (
				prop.type === 7 satisfies CompilerDOM.NodeTypes.DIRECTIVE
				&& prop.name === 'slot'
				&& prop.exp?.type === 4 satisfies CompilerDOM.NodeTypes.SIMPLE_EXPRESSION
			) {
				names.push(...getBindingNames(ts, `(${prop.exp.content}) => {}`));
			}
		}
	}
	return names;
}

function getBindingNames(ts: TypeScript, text: string) {
	const ast = ts.createSourceFile('/a.ts', text, ts.ScriptTarget.Latest);
	return collectBindingNames(ts, ast);
}
