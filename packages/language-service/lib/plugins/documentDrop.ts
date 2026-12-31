import type { InsertTextFormat, LanguageServicePlugin, TextEdit } from '@volar/language-service';
import type { ts, TypeScript } from '@vue/content-mapper';
import { hyphenate } from '@vue/shared';
import { URI } from 'vscode-uri';
import { getTagNameCasing, TagNameCasing } from '../nameCasing.js';
import { embeddedCodeIds } from '../virtualCode/index.js';
import {
	getRegistrationEdits,
	getWrittenScript,
	placeScriptImportEdits,
	resolveEmbeddedCode,
} from '../virtualCodeQueries.js';

export function create(
	{ getDefaultImportEdits }: import('../requests.js').Requests,
): LanguageServicePlugin {
	return {
		name: 'vue-document-drop',
		capabilities: {
			documentDropEditsProvider: true,
		},
		create(context) {
			return {
				async provideDocumentDropEdits(document, _position, dataTransfer) {
					if (document.languageId !== 'html') {
						return;
					}
					const info = resolveEmbeddedCode(context, document);
					if (info?.code?.id !== embeddedCodeIds.template) {
						return;
					}

					let importUri: string | undefined;
					for (const [mimeType, item] of dataTransfer) {
						if (mimeType === 'text/uri-list') {
							importUri = item.value as string;
						}
					}
					if (!importUri) {
						return;
					}

					if (!getWrittenScript(info.root.ir)) {
						return;
					}

					const incomingFileName = URI.parse(importUri).fsPath.replace(/\\/g, '/');
					const importEdits = placeScriptImportEdits(
						info.root,
						await getDefaultImportEdits(info.root.fileName, incomingFileName, info.root),
					);
					const { ts, ir } = info.root;
					const added = importEdits && findDefaultImport(
						ts,
						importEdits.map(({ newText }) => ts.createSourceFile('drop.ts', newText, ts.ScriptTarget.Latest)),
					);
					if (!added) {
						return;
					}
					// TypeScript adds the import with the path that the file has for it, also if the file has it by default already
					const imported = findDefaultImport(
						ts,
						[ir.scriptSetup, ir.script].flatMap(script => script?.ast ?? []),
						added.path,
					);
					const { name } = imported ?? added;

					const sfcDocument = info.script.document;
					const sfcEdits = [
						...imported ? [] : importEdits,
						...getRegistrationEdits(info.root, name),
					].map((edit): TextEdit => ({
						range: {
							start: sfcDocument.positionAt(edit.pos),
							end: sfcDocument.positionAt(edit.end),
						},
						newText: edit.newText,
					}));

					const tagNameCasing = await getTagNameCasing(context, info.script.uri, info.root);

					return {
						insertText: `<${tagNameCasing === TagNameCasing.Kebab ? hyphenate(name) : name}$0 />`,
						insertTextFormat: 2 satisfies typeof InsertTextFormat.Snippet,
						...sfcEdits.length && { additionalEdit: { changes: { [sfcDocument.uri]: sfcEdits } } },
					};
				},
			};
		},
	};
}

/** The first default import in `sourceFiles`, of the module `path` if that is given. */
function findDefaultImport(ts: TypeScript, sourceFiles: readonly ts.SourceFile[], path?: string) {
	for (const statement of sourceFiles.flatMap(({ statements }) => [...statements])) {
		if (
			ts.isImportDeclaration(statement)
			&& ts.isStringLiteral(statement.moduleSpecifier)
			&& (path === undefined || statement.moduleSpecifier.text === path)
			&& statement.importClause?.name
			&& statement.importClause.phaseModifier !== ts.SyntaxKind.TypeKeyword
		) {
			return { name: statement.importClause.name.text, path: statement.moduleSpecifier.text };
		}
	}
}
