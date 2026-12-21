import * as CompilerDOM from '@vue/compiler-dom';
import { codeFeatures } from '../codegen/codeFeatures';
import { useDecodedText } from '../codegen/utils/decodedText';
import type { Code, IRTemplate, VueLanguagePlugin } from '../types';
import { forEachElementNode } from '../utils/forEachTemplateNode';
import { normalizeAttributeValue } from '../utils/shared';

const plugin: VueLanguagePlugin = () => {
	return {
		version: 2.2,

		getEmbeddedCodes(_fileName, ir) {
			if (!ir.template?.ast) {
				return [];
			}
			return [{ id: 'template_inline_css', lang: 'css' }];
		},

		resolveEmbeddedCode(_fileName, ir, embeddedFile) {
			if (embeddedFile.id !== 'template_inline_css' || !ir.template?.ast) {
				return;
			}
			embeddedFile.parentCodeId = ir.template.lang === 'md' ? 'root_tags' : 'template';
			embeddedFile.content.push(...generate(ir.template, ir.template.ast));
		},
	};
};

export default plugin;

function* generate(template: IRTemplate, templateAst: CompilerDOM.RootNode): Generator<Code> {
	for (const node of forEachElementNode(templateAst)) {
		for (const prop of node.props) {
			if (
				prop.type === CompilerDOM.NodeTypes.ATTRIBUTE
				&& prop.name === 'style'
				&& prop.value
			) {
				yield `x { `;
				const { content } = prop.value;
				const [, offset] = normalizeAttributeValue(prop.value);
				yield* useDecodedText(template, content, offset).generateText(0, content.length, codeFeatures.all);
				yield ` }\n`;
			}
		}
	}
}
