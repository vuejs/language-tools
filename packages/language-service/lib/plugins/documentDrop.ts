import type { InsertTextFormat, LanguageServicePlugin, TextEdit } from '@volar/language-service';
import type { ts, TypeScript } from '@vue/content-mapper';
import { hyphenate } from '@vue/shared';
import { URI } from 'vscode-uri';
import { getTagNameCasing, TagNameCasing, toTagName } from '../nameCasing.js';
import type { Requests, TextEdit as ImportEdit } from '../requests.js';
import { embeddedCodeIds } from '../virtualCode/index.js';
import {
	getRegistrationEdits,
	getWrittenScript,
	placeScriptImportEdits,
	resolveEmbeddedCode,
} from '../virtualCodeQueries.js';

export function create(
	{ getDefaultImportEdits }: Requests,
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
					const added = importEdits && nameImport(importEdits);
					if (!added) {
						return;
					}
					const { ts, ir } = info.root;
					// TypeScript adds the import with the path that the file has for it, also if the file has it by default already
					const imported = added.path && findDefaultImport(
						ts,
						[ir.scriptSetup, ir.script].flatMap(script => script?.ast ?? []),
						added.path,
					);
					const name = imported || added.name;

					const sfcDocument = info.script.document;
					const sfcEdits = [
						...imported ? [] : added.edits,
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

/** An import by default as TypeScript writes it: a statement, or a name in front of the others that the file imports from `path`. */
const defaultImportRE = /^(\s*(?:import\s+)?)([\p{ID_Start}$_][\p{ID_Continue}$]*)(?:,|\s+from\s+(["'])(.+?)\3)/u;

/** `edits`, which import a component by default, with the name that a tag of it has. */
function nameImport(edits: readonly ImportEdit[]) {
	for (const edit of edits) {
		const [, before, importedName, , path] = defaultImportRE.exec(edit.newText) ?? [];
		if (importedName !== undefined) {
			const tagName = toTagName(importedName);
			const name = /^\p{Lu}/u.test(tagName) ? tagName : importedName;
			const newText = before + name + edit.newText.slice(before!.length + importedName.length);
			return { name, path, edits: edits.map(other => other === edit ? { ...edit, newText } : other) };
		}
	}
}

/** The name that `sourceFiles` import from the module `path` by default. */
function findDefaultImport(ts: TypeScript, sourceFiles: readonly ts.SourceFile[], path: string) {
	for (const statement of sourceFiles.flatMap(({ statements }) => [...statements])) {
		if (
			ts.isImportDeclaration(statement)
			&& ts.isStringLiteral(statement.moduleSpecifier)
			&& statement.moduleSpecifier.text === path
			&& statement.importClause?.name
			&& statement.importClause.phaseModifier !== ts.SyntaxKind.TypeKeyword
		) {
			return statement.importClause.name.text;
		}
	}
}
