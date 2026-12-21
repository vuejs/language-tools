import * as CompilerDOM from '@vue/compiler-dom';
import {
	forEachElementNode,
	type IR,
	type IRTemplate,
	normalizeAttributeValue,
	scriptFeatures,
} from '@vue/content-mapper';
import { mapDecodedText } from '@vue/content-mapper/lib/template/characterReferences.js';
import { type Code, embeddedCodeIds, type EmbeddedDocument } from './embeddedDocument.js';

/** The `style` attributes of the template elements, as CSS rules. */
export function getTemplateInlineCssDocument(ir: IR): EmbeddedDocument | undefined {
	if (!ir.template?.ast) {
		return;
	}
	return { id: embeddedCodeIds.templateInlineCss, lang: 'css', content: [...generate(ir.template, ir.template.ast)] };
}

function* generate(template: IRTemplate, templateAst: NonNullable<CompilerDOM.RootNode>): Generator<Code> {
	for (const node of forEachElementNode(templateAst)) {
		for (const prop of node.props) {
			if (
				prop.type === CompilerDOM.NodeTypes.ATTRIBUTE
				&& prop.name === 'style'
				&& prop.value
			) {
				yield `x { `;
				const [, offset] = normalizeAttributeValue(prop.value);
				yield* mapDecodedText(prop.value.content, template, offset, { features: scriptFeatures });
				yield ` }\n`;
			}
		}
	}
}
