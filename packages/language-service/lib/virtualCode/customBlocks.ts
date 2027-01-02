import { allFeatures, type IR } from '@vue/content-mapper';
import { embeddedCodeIds, type EmbeddedDocument } from './embeddedDocument.js';

/** Each custom block, in its own `lang`. */
export function getCustomBlockDocuments(ir: IR): EmbeddedDocument[] {
	return ir.customBlocks.map((customBlock, i) => ({
		id: embeddedCodeIds.customBlockPrefix + i,
		lang: customBlock.lang,
		content: [{ source: customBlock, start: 0, end: customBlock.content.length, data: { features: allFeatures } }],
	}));
}
