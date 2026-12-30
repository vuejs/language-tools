import { replaceSourceRange } from 'muggle-string';
import { codeFeatures } from '../codegen/codeFeatures';
import type { VueLanguagePlugin } from '../types';

const plugin: VueLanguagePlugin = () => {
	return {
		version: 2.2,

		getEmbeddedCodes(_fileName, ir) {
			if (ir.template?.lang === 'html') {
				return [{
					id: 'template',
					lang: ir.template.lang,
				}];
			}
			return [];
		},

		resolveEmbeddedCode(_fileName, ir, embeddedFile) {
			if (embeddedFile.id === 'template' && ir.template?.lang === 'html') {
				embeddedFile.content.push([
					ir.template.content,
					ir.template.name,
					0,
					codeFeatures.full,
				]);
				// the text of the other blocks of a page is formatted in their own code
				if (!ir.template.hasTags) {
					for (const block of [ir.script, ir.scriptSetup, ...ir.styles, ...ir.customBlocks]) {
						if (block && block.startTagEnd < block.endTagStart) {
							replaceSourceRange(
								embeddedFile.content,
								ir.template.name,
								block.startTagEnd,
								block.endTagStart,
								[
									ir.template.content.slice(block.startTagEnd, block.endTagStart),
									ir.template.name,
									block.startTagEnd,
									{ ...codeFeatures.full, format: false },
								],
							);
						}
					}
				}
			}
		},
	};
};

export default plugin;
