import type {
	DocumentSymbol,
	FoldingRange,
	LanguageServiceContext,
	LanguageServicePlugin,
	Position,
	SelectionRange,
	TextDocument,
} from '@volar/language-service';
import type { IRScript } from '@vue/content-mapper';
import { embeddedCodeIds } from '../virtualCode';
import { resolveEmbeddedCode } from '../virtualCodeQueries';

type SourceFile = IRScript['ast'];

/**
 * The structure of a script block, computed from its parsed AST alone: no language
 * service, program or project. They wait on a project-free syntactic API of TypeScript 7.1 `typescript/sync` for a
 * RetainedSourceFile, which does not exist yet, so no implementation is passed and the providers return nothing.
 *
 * They ran on classic TypeScript (5/6) before. It stays out even as an interim solution: it is a second TypeScript
 * that parses each block again, a second syntax tree that can disagree with the one of TS 7.1 that every other feature
 * reads, so the same file gets different results by feature; it keeps a second compiler loaded in the server; and it
 * implements beside TS 7.1 what TS 7.1 owns, which leaves TypeScript nothing to answer. Porting the Go code is the
 * same parallel implementation. So the interface stays and the features wait: the tests of them are expected
 * failures, and the shape of this interface is ours, a guess at the upstream API to adapt when it lands.
 */
export interface SyntacticApi {
	getFoldingRanges(sourceFile: SourceFile): FoldingRange[];
	getSelectionRanges(sourceFile: SourceFile, positions: Position[]): SelectionRange[];
	getDocumentSymbols(sourceFile: SourceFile): DocumentSymbol[];
	getJsxClosingTag(sourceFile: SourceFile, position: Position): string | undefined;
}

export function create(api: Partial<SyntacticApi> = {}): LanguageServicePlugin {
	return {
		name: 'vue-typescript-syntactic',
		capabilities: {
			autoInsertionProvider: {
				triggerCharacters: ['>'],
			},
			foldingRangeProvider: true,
			selectionRangeProvider: true,
			documentSymbolProvider: true,
		},
		create(context) {
			return {
				provideAutoInsertSnippet(document, selection, change) {
					if (
						document.offsetAt(selection) !== change.rangeOffset + change.text.length
						|| !change.text.endsWith('>')
						|| (document.languageId !== 'javascriptreact' && document.languageId !== 'typescriptreact')
					) {
						return;
					}
					const sourceFile = api.getJsxClosingTag && getScriptAST(context, document);
					const close = sourceFile && api.getJsxClosingTag!(sourceFile, selection);
					if (close) {
						return '$0' + close;
					}
				},
				provideFoldingRanges(document) {
					const sourceFile = api.getFoldingRanges && getScriptAST(context, document);
					return sourceFile && api.getFoldingRanges!(sourceFile);
				},
				provideSelectionRanges(document, positions) {
					const sourceFile = api.getSelectionRanges && getScriptAST(context, document);
					return sourceFile && api.getSelectionRanges!(sourceFile, positions);
				},
				provideDocumentSymbols(document) {
					const sourceFile = api.getDocumentSymbols && getScriptAST(context, document);
					return sourceFile && api.getDocumentSymbols!(sourceFile);
				},
			};
		},
	};
}

/** The AST of the script block that `document` holds verbatim, as the IR parsed it. */
function getScriptAST(context: LanguageServiceContext, document: TextDocument) {
	const info = resolveEmbeddedCode(context, document.uri);
	if (info?.code.id === embeddedCodeIds.scriptRaw) {
		return info.root.ir.script?.ast;
	}
	if (info?.code.id === embeddedCodeIds.scriptSetupRaw) {
		return info.root.ir.scriptSetup?.ast;
	}
}
