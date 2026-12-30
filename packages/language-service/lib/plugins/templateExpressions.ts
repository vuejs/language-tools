import {
	type CompletionItem,
	type CompletionItemKind,
	type LanguageServicePlugin,
	transformCompletionItem,
} from '@volar/language-service';
import { getSourceRange } from '@volar/language-service/lib/utils/featureWorkers.js';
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
import { URI } from 'vscode-uri';
import type { AutoImportExport } from '../requests.js';
import type { VueVirtualCode } from '../virtualCode/index.js';
import {
	forEachScopeExpressions,
	getExpressionBlock,
	getStyleBindingAt,
	resolveEmbeddedCode,
} from '../virtualCodeQueries.js';
import { getWordsStartingWith } from '../wordMatch.js';

const identifierRE = /^[A-Za-z_$][\w$]*$/;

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
		entry: AutoImportExport;
	};
}

interface VariableData {
	__vue__variable: {
		uri: string;
		fileName: string;
		/** The place of the name in the source text. */
		position: number;
		isUnwrapped: boolean;
	};
}

/**
 * Completes, at the start of an identifier in the expressions of the template and of `v-bind()` in the styles, the
 * JavaScript keywords, the setup bindings and template locals in scope, and the not yet imported value exports of the
 * project. The TypeScript completion of these expressions lists only the template scope, which names a binding or local
 * once one of them uses it, and where a shorthand property is being typed, only the template scope: there the keys of
 * the object come from here.
 */
export function create(
	{ getAutoImportValues, getComponentImportEdits, getExpectedValues, getObjectLiteralKeys, getVariableInfo }:
		import('../requests.js').Requests,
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
					const block = info && getExpressionBlock(info.root.ir, info.code.id);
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
					const { member } = place;
					const attributeQuote = /(['"])\s*$/.exec(document.getText().slice(0, start))?.[1];
					const quote = attributeQuote === "'" ? '"' : "'";
					const enums = new Set<string>();
					if (member?.isShorthand) {
						const keys = await getObjectLiteralKeys(
							fileName,
							block.offset + offset - word.length,
							info.root,
						) ?? [];
						for (const { name, optional } of keys) {
							items.push({
								label: optional ? `${name}?` : name,
								kind: 5 satisfies typeof CompletionItemKind.Field,
								// before the template scope that TypeScript lists, the required keys first, as TypeScript sorts them
								sortText: optional ? '101' : '10',
								filterText: name,
								textEdit: getTextEdit(identifierRE.test(name) ? name : quote + name + quote),
							});
						}
					}
					else {
						for (
							const keyword of [...keywords, ...member?.statementStart ? statementKeywords[member.statementStart] : []]
						) {
							items.push({
								label: keyword,
								kind: 14 satisfies typeof CompletionItemKind.Keyword,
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
					const bindings = getSetupBindings();
					const { expressionLocals = [] } = member ?? {};
					// A name that is the whole handler is a function to Vue, whose code has no `$event`: what follows the name can make
					// it a statement, like `$event.preventDefault()`, which has it.
					const handlerLocals = member?.statementStart === 'handler' ? ['$event'] : [];
					const allLocals = new Set([...expressionLocals, ...locals, ...handlerLocals]);
					// what TypeScript lists at the place: of the names around it none that a nearer variable hides
					const listed = new Set([
						...[...getScopeBindings()].filter(name => !allLocals.has(name)),
						...place.scopeLocals.filter(name => !expressionLocals.includes(name)),
						...keywords,
						...Object.values(info.root.vueCompilerOptions.macros).flat(),
					]);
					for (const name of new Set([...allLocals, ...bindings])) {
						if (!listed.has(name)) {
							items.push({
								label: name,
								kind: 6 satisfies typeof CompletionItemKind.Variable,
								textEdit: getTextEdit(name),
								...enums.has(name) && { preselect: true },
								data: {
									__vue__variable: {
										uri: document.uri,
										fileName,
										position: block.offset + offset - word.length,
										isUnwrapped: !allLocals.has(name) && !getSetupConsts().has(name),
									},
								} satisfies VariableData,
							});
						}
					}
					// Like TypeScript's auto imports, exports are listed once a name is being typed, and only those that it can find:
					// a large project has thousands.
					if (word) {
						for (const entry of await getAutoImportValues(fileName) ?? []) {
							if (bindings.has(entry.name) || !getWordsStartingWith(entry.name, word[0]!).length) {
								continue;
							}
							items.push({
								label: entry.name,
								kind: entry.kind === 'class'
									? 7 satisfies typeof CompletionItemKind.Class
									: entry.kind === 'function'
									? 3 satisfies typeof CompletionItemKind.Function
									: 6 satisfies typeof CompletionItemKind.Variable,
								labelDetails: { description: entry.description },
								textEdit: getTextEdit(entry.name),
								data: {
									__vue__autoImportValue: { uri: document.uri, fileName, entry },
								} satisfies AutoImportData,
							});
						}
					}
					return { isIncomplete: !word, items };
				},

				async resolveCompletionItem(item) {
					const variable = (item.data as VariableData | undefined)?.__vue__variable;
					if (variable) {
						const { uri, fileName, position, isUnwrapped } = variable;
						const root = resolveEmbeddedCode(context, uri)?.root;
						const info = root && await getVariableInfo(fileName, position, item.label, isUnwrapped, root);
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
					const info = resolveEmbeddedCode(context, data.uri);
					const edits = info && await getComponentImportEdits(data.fileName, data.entry, info.root);
					if (!info || !edits) {
						return item;
					}
					const sourceDocument = context.documents.get(info.script.id, info.script.languageId, info.script.snapshot);
					const embeddedDocument = context.documents.get(URI.parse(data.uri), info.code.languageId, info.code.snapshot);
					const map = context.language.maps.get(info.code);
					item = transformCompletionItem(
						item,
						embeddedRange => getSourceRange([sourceDocument, embeddedDocument, map], embeddedRange),
						embeddedDocument,
						context,
					);
					// The import edits are in the source document already.
					item.additionalTextEdits = edits.map(edit => ({
						range: {
							start: sourceDocument.positionAt(edit.pos),
							end: sourceDocument.positionAt(edit.end),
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
 * TypeScript answers any other place from the code alone: a type, the key of an object, the name of a declaration.
 * `scopeLocals`: the names of the template's `v-for`s and slots that the template scope lists there.
 */
function getPlaceAt(
	root: VueVirtualCode,
	block: IRBlock,
	start: number,
	wordStart: number,
	offset: number,
): { member?: TemplateReference; scopeLocals: readonly string[]; toSource(offset: number): number } | undefined {
	// an expression is the same in each block scope that has it, and TypeScript answers from the first one
	for (const { block: scopeBlock, expressions, locals: scopeLocals } of forEachScopeExpressions(root)) {
		for (const [codeStart, { code, offsets, references, repair }] of scopeBlock === block ? expressions : []) {
			if (!offsets || codeStart < start || codeStart > wordStart || offset > offsets.toSource(code.length)) {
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
			if (isName || isUnwritten || getMember(offsets.toCode(offset))) {
				return { member, scopeLocals, toSource: offset => offsets.toSource(offset) };
			}
			return;
		}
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
					// v-slot values are parameters; the v-for source is on the FOR node
					if (prop.exp && prop.name !== 'slot' && prop.name !== 'for') {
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
