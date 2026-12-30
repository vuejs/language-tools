import type { VueLanguagePlugin } from '../types';
import { parse } from '../utils/parseSfc';

const plugin: VueLanguagePlugin = ({ vueCompilerOptions }) => {
	return {
		version: 2.2,

		getLanguageId(fileName) {
			if (vueCompilerOptions.extensions.some(ext => fileName.endsWith(ext))) {
				return 'vue';
			}
		},

		isValidFile(_fileName, languageId) {
			return languageId === 'vue';
		},

		parseSFC2(_fileName, languageId, content) {
			if (languageId !== 'vue') {
				return;
			}
			const sfc = parse(content);
			for (const error of sfc.errors) {
				// Handle 'Element is missing end tag.' error, see #4893
				if (
					'code' in error && error.code === 24 && sfc.descriptor.template
					&& error.loc?.start.line === sfc.descriptor.template.loc.start.line
				) {
					const template = sfc.descriptor.template;
					const templateText = template.content;
					const endTagOffset = templateText.lastIndexOf('<');
					const endTagText = templateText.slice(endTagOffset).trimEnd();
					if ('</template>'.startsWith(endTagText)) {
						sfc.descriptor.template.loc.end.offset = template.loc.start.offset + endTagOffset;
						template.content = templateText.slice(0, endTagOffset);
					}
				}
			}
			return sfc;
		},
	};
};

export default plugin;
