import type { InsertTextFormat, LanguageServicePlugin } from '@volar/language-service';
import { hyphenate } from '@vue/shared';
import { posix as path } from 'path-browserify';
import { URI } from 'vscode-uri';
import { importComponent, registerComponent } from '../componentImports';
import { getTagNameCasing, TagNameCasing, toComponentName } from '../nameCasing';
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

					const tagNameCasing = await getTagNameCasing(context, info.script.id, info.root);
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

					const component = importComponent(ts, ir, toComponentName(path.parse(incomingFileName).name), importPath);
					if (!component) {
						return;
					}

					const { name } = component;
					const { source } = info;
					const edits = [...component.edits, ...registerComponent(ts, ir, name)].map(({ start, end, newText }) => ({
						range: { start: source.positionAt(start), end: source.positionAt(end) },
						newText,
					}));

					return {
						insertText: `<${tagNameCasing === TagNameCasing.Kebab ? hyphenate(name) : name}$0 />`,
						insertTextFormat: 2 satisfies typeof InsertTextFormat.Snippet,
						additionalEdit: { changes: edits.length ? { [source.uri]: edits } : {} },
					};
				},
			};
		},
	};
}

function toPath(uri: URI) {
	return uri.fsPath.replace(/\\/g, '/');
}
