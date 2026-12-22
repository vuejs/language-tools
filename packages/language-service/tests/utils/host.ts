import type { LanguageServiceHost } from '@volar/language-service';
import type { URI } from 'vscode-uri';

/** A host with the documents that a test sets, which `getLanguagePlugin` gives to a plugin. */
export function createTestHost(getLanguagePlugin: LanguageServiceHost['getLanguagePlugin']) {
	const documents = new Map<string, { uri: string; languageId: string; text: string; getText(): string }>();
	return {
		getDocument: uri => documents.get(uri.toString()),
		getLanguagePlugin,
		/** Opens the document, or changes it in place, as the documents of a language server do. */
		set(uri: URI, text: string, languageId = 'vue') {
			const document = documents.get(uri.toString());
			if (document) {
				Object.assign(document, { text, languageId });
			}
			else {
				documents.set(uri.toString(), {
					uri: uri.toString(),
					languageId,
					text,
					getText() {
						return this.text;
					},
				});
			}
		},
	} satisfies LanguageServiceHost & Record<string, unknown>;
}
