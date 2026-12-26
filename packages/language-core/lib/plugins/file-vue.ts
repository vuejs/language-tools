import type { VueLanguagePlugin } from '../types';
import { isIgnoredEmptyBlock, parse } from '../utils/parseSfc';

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

		updateSFC(sfc, change) {
			const { source } = sfc.descriptor;
			const blocks = [
				sfc.descriptor.template,
				sfc.descriptor.script,
				sfc.descriptor.scriptSetup,
				...sfc.descriptor.styles,
				...sfc.descriptor.customBlocks,
			].filter(block => !!block);

			const hitBlock = blocks.find(block =>
				change.start >= block.loc.start.offset && change.end <= block.loc.end.offset
			);
			// the parser reads the elements of a template too, and reports their errors
			if (!hitBlock || hitBlock.type === 'template') {
				return;
			}

			const newContent = hitBlock.content = hitBlock.content.slice(0, change.start - hitBlock.loc.start.offset)
				+ change.newText
				+ hitBlock.content.slice(change.end - hitBlock.loc.start.offset);

			// the edit leaves the block empty, which `parse` drops
			if (isIgnoredEmptyBlock(hitBlock)) {
				return;
			}

			// #3449
			if (new RegExp(`</${hitBlock.type}[\\s/>]`, 'i').test(newContent)) {
				return;
			}

			const lengthDiff = change.newText.length - (change.end - change.start);

			for (const block of blocks) {
				if (block.loc.start.offset > change.end) {
					block.loc.start.offset += lengthDiff;
				}
				if (block.loc.end.offset >= change.end) {
					block.loc.end.offset += lengthDiff;
				}
			}

			const positions = blocks.flatMap(block => [block.loc.start, block.loc.end]).sort((a, b) => a.offset - b.offset);
			let line = 1;
			let lineStart = 0;
			for (const position of positions) {
				for (
					let next = source.indexOf('\n', lineStart);
					next !== -1 && next < position.offset;
					next = source.indexOf('\n', lineStart)
				) {
					line++;
					lineStart = next + 1;
				}
				position.line = line;
				position.column = position.offset - lineStart + 1;
			}
			hitBlock.loc.source = newContent;

			return sfc;
		},
	};
};

export default plugin;
