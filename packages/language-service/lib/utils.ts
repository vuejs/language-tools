import type { EmbeddedDocument, LanguageServiceContext, SourceScript, TextDocument } from '@volar/language-service';
import type { VueVirtualCode } from '@vue/language-core';
import { ContentModifiedError } from 'volar-service-typescript/lib/shared';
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

/**
 * The answer of tsserver to a question about the whole file of `embedded`. tsserver knows the newest text only: if an edit came
 * since the request, the answer can be about either text, and the request ends as LSP has it for that.
 */
export async function askTsserver<T>(
	context: LanguageServiceContext,
	{ script, source }: VueEmbeddedDocument,
	answer: T,
) {
	const result = await answer;
	if (context.getScript(script.id) !== script) {
		throw new ContentModifiedError(source);
	}
	return result;
}

/**
 * For an answer of tsserver about one place of many: whether an edit since the request changed the text up to there. The place
 * is then another one in the newest text, which tsserver answers about.
 */
export function isEditedBefore(
	context: LanguageServiceContext,
	{ script, root }: VueEmbeddedDocument,
	end: number,
	getText: (root: VueVirtualCode) => string | undefined,
) {
	const current = context.getScript(script.id)?.generated?.root as VueVirtualCode | undefined;
	return current !== root
		&& !(current && getText(current)?.startsWith(getText(root)!.slice(0, end)));
}
