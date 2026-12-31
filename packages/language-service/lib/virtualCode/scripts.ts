import { completionFeatures, type IR, type IRBlock, SpanMapFeature } from '@vue/content-mapper';
import { embeddedCodeIds, type EmbeddedDocument, structureFeatures } from './embeddedDocument.js';

/**
 * Each script block verbatim, for its outline, its folds, its formatting and the define assignment suggestions, whichever
 * content mapper serves the file to TypeScript.
 */
export function getScriptDocuments(ir: IR): EmbeddedDocument[] {
	const result: EmbeddedDocument[] = [];
	if (ir.script) {
		result.push(getScriptDocument(embeddedCodeIds.scriptRaw, ir.script));
	}
	if (ir.scriptSetup) {
		result.push(getScriptDocument(embeddedCodeIds.scriptSetupRaw, ir.scriptSetup));
	}
	for (const script of ir.droppedScripts) {
		const id = script.setup ? embeddedCodeIds.scriptSetupRaw : embeddedCodeIds.scriptRaw;
		if (!result.some(document => document.id === id)) {
			result.push(getScriptDocument(id, script));
		}
	}
	return result;
}

function getScriptDocument(id: string, script: IRBlock): EmbeddedDocument {
	return {
		id,
		lang: script.lang,
		content: [{
			source: script,
			start: 0,
			end: script.content.length,
			data: { features: structureFeatures | SpanMapFeature.Formatting | completionFeatures },
		}],
	};
}
