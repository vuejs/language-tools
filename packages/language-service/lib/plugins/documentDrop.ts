import type { InsertTextFormat, LanguageServicePlugin, TextEdit } from '@volar/language-service';
import { URI } from 'vscode-uri';
import { getDefaultImports, getScriptNames } from '../componentImports.js';
import { getTagNameCasing, toTag, toTagName } from '../nameCasing.js';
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
					// TypeScript adds the import with the path that the file has for it, also if the file has it by default already
					const existing = getDefaultImports(info.root).filter(({ specifier }) => specifier === added.path);
					const component = existing.find(({ edits }) => !edits.length)
						?? existing.find(({ name }) => name === added.name)
						?? (added.name && !getScriptNames(info.root).has(added.name) ? added : undefined);
					if (!component) {
						return;
					}
					const { name } = component;

					const sfcDocument = info.script.document;
					const sfcEdits = [
						...component.edits,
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
						insertText: `<${toTag(name, tagNameCasing)}$0 />`,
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

/** `edits`, which import a component by default, with the name that a tag of it has, empty if there is none. */
function nameImport(edits: readonly ImportEdit[]) {
	for (const edit of edits) {
		const [, before, importedName, , path] = defaultImportRE.exec(edit.newText) ?? [];
		if (importedName !== undefined) {
			const name = toTagName(importedName);
			const newText = before + name + edit.newText.slice(before!.length + importedName.length);
			return { name, path, edits: edits.map(other => other === edit ? { ...edit, newText } : other) };
		}
	}
}
