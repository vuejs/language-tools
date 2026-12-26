import type { EmbeddedDocument, LanguageServiceContext, SourceScript, TextDocument } from '@volar/language-service';
import type { VueVirtualCode } from '@vue/language-core';
import type { URI } from 'vscode-uri';

export interface VueEmbeddedDocument extends EmbeddedDocument {
	script: Required<SourceScript<URI>>;
	root: VueVirtualCode;
}

export function resolveEmbeddedCode(
	context: LanguageServiceContext,
	document: TextDocument | URI,
): VueEmbeddedDocument | undefined {
	const embedded = context.getEmbeddedDocument(document);
	return embedded && {
		...embedded,
		script: embedded.script as Required<SourceScript<URI>>,
		root: embedded.script.generated!.root as VueVirtualCode,
	};
}
