import type { InsertTextFormat, LanguageServicePlugin, WorkspaceEdit } from '@volar/language-service';
import { forEachEmbeddedCode } from '@vue/language-core';
import { camelize, capitalize, hyphenate } from '@vue/shared';
import { posix as path } from 'path-browserify';
import { URI } from 'vscode-uri';
import { getTagNameCasing, TagNameCasing } from '../nameCasing';
import { createAddComponentToOptionEdit, getLastImportNode } from '../plugins/vue-extract-file';
import { resolveEmbeddedCode } from '../utils';

export function create(
	ts: typeof import('typescript'),
	{ getImportPathForFile }: import('@vue/typescript-plugin/lib/requests').Requests,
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
					if (info?.code.id !== 'template') {
						return;
					}

					let importUri: string | undefined;
					for (const [mimeType, item] of dataTransfer) {
						if (mimeType === 'text/uri-list') {
							importUri = item.value as string;
						}
					}
					if (!importUri || !info.root.vueCompilerOptions.extensions.some(ext => importUri.endsWith(ext))) {
						return;
					}

					const { ir } = info.root;
					// The IR fills in an empty `scriptSetup` for an SFC without script.
					const descriptor = info.root.vueSfc?.descriptor;
					if (!descriptor?.scriptSetup && !descriptor?.script) {
						return;
					}
					const script = (ir.scriptSetup ?? ir.script)!;

					const tagNameCasing = await getTagNameCasing(context, info.script.id, info.root);
					const baseName = path.basename(importUri);

					const additionalEdit: WorkspaceEdit = {};
					const code = [...forEachEmbeddedCode(info.root)].find(code =>
						code.id === (ir.scriptSetup ? 'scriptsetup_raw' : 'script_raw')
					)!;
					const lastImportNode = getLastImportNode(ts, script.ast);
					const incomingFileName = toPath(URI.parse(importUri));

					let importPath = await getImportPathForFile(info.root.fileName, incomingFileName);

					if (!importPath) {
						// not the name of the file: that of a document which is not on disk is no path
						importPath = path.relative(path.dirname(toPath(info.script.id)), incomingFileName)
							|| importUri.slice(importUri.lastIndexOf('/') + 1);

						if (!importPath.startsWith('./') && !importPath.startsWith('../')) {
							importPath = './' + importPath;
						}
					}

					const importedName = getDefaultImportName(ts, [ir.scriptSetup, ir.script], importPath);
					const newName = importedName ?? capitalize(camelize(baseName.slice(0, baseName.lastIndexOf('.'))));

					additionalEdit.changes ??= {};
					if (!importedName) {
						const embeddedDocumentUriStr = context.encodeEmbeddedDocumentUri(info.script.id, code.id).toString();
						const position = script.ast.getLineAndCharacterOfPosition(lastImportNode?.end ?? 0);
						additionalEdit.changes[embeddedDocumentUriStr] = [{
							range: { start: position, end: position },
							newText: `\nimport ${newName} from '${importPath}'`
								+ (lastImportNode ? '' : '\n'),
						}];
					}

					if (ir.script) {
						const edit = createAddComponentToOptionEdit(ts, ir, ir.script.ast, newName);
						if (edit) {
							const scriptDocumentUriStr = context.encodeEmbeddedDocumentUri(info.script.id, 'script_raw')
								.toString();
							(additionalEdit.changes[scriptDocumentUriStr] ??= []).push({
								range: {
									start: ir.script.ast.getLineAndCharacterOfPosition(edit.range.start),
									end: ir.script.ast.getLineAndCharacterOfPosition(edit.range.end),
								},
								newText: edit.newText,
							});
						}
					}

					return {
						insertText: `<${tagNameCasing === TagNameCasing.Kebab ? hyphenate(newName) : newName}$0 />`,
						insertTextFormat: 2 satisfies typeof InsertTextFormat.Snippet,
						additionalEdit,
					};
				},
			};
		},
	};
}

/** The name by which `scripts` import the default export of the module `specifier`. */
function getDefaultImportName(
	ts: typeof import('typescript'),
	scripts: ({ ast: import('typescript').SourceFile } | undefined)[],
	specifier: string,
) {
	for (const statement of scripts.flatMap(script => script?.ast.statements ?? [])) {
		if (
			ts.isImportDeclaration(statement)
			&& ts.isStringLiteral(statement.moduleSpecifier)
			&& statement.moduleSpecifier.text === specifier
			&& statement.importClause?.name
			&& !statement.importClause.isTypeOnly
		) {
			return statement.importClause.name.text;
		}
	}
}

function toPath(uri: URI) {
	return uri.fsPath.replace(/\\/g, '/');
}
