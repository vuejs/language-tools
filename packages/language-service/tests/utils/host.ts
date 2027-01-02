import type { LanguageServiceHost } from '@volar/language-service';
import htmlLanguageService from 'vscode-html-languageservice';
import type { URI } from 'vscode-uri';

// a CommonJS module whose named exports Node cannot detect
const { TextDocument } = htmlLanguageService;

/** A host with the documents that a test sets, which `getLanguagePlugin` gives to a plugin. */
export function createTestHost(getLanguagePlugin: LanguageServiceHost['getLanguagePlugin']) {
	const documents = new Map<string, htmlLanguageService.TextDocument>();
	return {
		getDocument: uri => documents.get(uri.toString()),
		getLanguagePlugin,
		/** Opens the document, or changes it in place, as the documents of a language server do. */
		set(uri: URI, text: string, languageId = 'vue') {
			const id = uri.toString();
			let document = documents.get(id);
			if (document?.languageId === languageId) {
				TextDocument.update(document, [{ text }], document.version + 1);
			}
			else {
				document = TextDocument.create(id, languageId, 0, text);
				documents.set(id, document);
			}
			return document;
		},
	} satisfies LanguageServiceHost & Record<string, unknown>;
}

export const applyEdits = TextDocument.applyEdits;
