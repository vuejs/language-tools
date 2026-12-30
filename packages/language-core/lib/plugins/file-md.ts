import { SourceMap } from '@volar/language-core';
import type { SFCBlock } from '@vue/compiler-sfc';
import { type Segment, toString } from 'muggle-string';
import type { VueLanguagePlugin } from '../types';
import { buildMappings } from '../utils/buildMappings';
import { getMarkdownTextBlocks } from '../utils/markdownBlocks';
import { parse } from '../utils/parseSfc';

const frontmatterRE = /^---[\s\S]*?\n---(?:\r?\n|$)/;
const codeSnippetImportRE = /^\s*<<<\s*.+/gm;
const sfcBlockRE = /^<(script|style)\b[^>]*>[\s\S]*?<\/\1>/;
const htmlTagRE = /(?<=<\/?)([a-z][a-z0-9-]*)\b[^>]*(?=>)/gi;
const interpolationRE = /(?<=\{\{)[\s\S]*?(?=\}\})/g;
const inlineCodeRE = /(`{1,2})[^`\n]+\1/g;
// an autolink, of a URL or an email address, but not a comment such as `<!--@vue-ignore-->`
const angleBracketRE = /<(?!!--)[^\s<>:@]+[:@][^\s<>]*>/g;

const plugin: VueLanguagePlugin = ({ vueCompilerOptions }) => {
	return {
		version: 2.2,

		getLanguageId(fileName) {
			if (vueCompilerOptions.vitePressExtensions.some(ext => fileName.endsWith(ext))) {
				return 'markdown';
			}
		},

		isValidFile(_fileName, languageId) {
			return languageId === 'markdown';
		},

		parseSFC2(_fileName, languageId, content) {
			if (languageId !== 'markdown') {
				return;
			}

			const codes: Segment[] = [];
			const frontmatterEnd = content.match(frontmatterRE)?.[0].length ?? 0;
			const blank = (start: number, end: number) => {
				content = content.slice(0, start) + ' '.repeat(end - start) + content.slice(end);
			};

			blank(0, frontmatterEnd);
			for (const { type, start, end } of getMarkdownTextBlocks(content, frontmatterEnd)) {
				if (type === 'code') {
					blank(start, end);
					continue;
				}
				const sfcBlock = content.slice(start, end).match(sfcBlockRE)?.[0];
				if (sfcBlock) {
					codes.push([sfcBlock, undefined, start]);
					codes.push('\n\n');
					blank(start, start + sfcBlock.length);
				}
			}
			content = content.replace(codeSnippetImportRE, match => ' '.repeat(match.length));

			const ambiguousRanges: [number, number][] = [];
			for (const pattern of [inlineCodeRE, angleBracketRE]) {
				for (const { 0: text, index } of content.matchAll(pattern)) {
					ambiguousRanges.push([index, index + text.length]);
				}
			}

			const semanticRanges: [number, number][] = [];
			for (const pattern of [htmlTagRE, interpolationRE]) {
				for (const { 0: text, index } of content.matchAll(pattern)) {
					semanticRanges.push([index, index + text.length]);
				}
			}

			for (const [start, end] of ambiguousRanges) {
				if (semanticRanges.some(range => start >= range[0] && end <= range[1])) {
					continue;
				}
				blank(start, end);
			}

			codes.push('<template>\n');
			codes.push([content, undefined, 0]);
			codes.push('\n</template>');

			const mappings = buildMappings(codes);
			const mapper = new SourceMap(mappings);
			const sfc = parse(toString(codes));

			// the template is the page around its blocks, offset for offset
			if (sfc.descriptor.template) {
				sfc.descriptor.template.content = content;
				sfc.descriptor.template.loc = {
					start: { column: -1, line: -1, offset: 0 },
					end: { column: -1, line: -1, offset: content.length },
					source: content,
				};
			}

			for (
				const block of [
					sfc.descriptor.script,
					sfc.descriptor.scriptSetup,
					...sfc.descriptor.styles,
					...sfc.descriptor.customBlocks,
				]
			) {
				if (block) {
					transformRange(block);
				}
			}
			// an error in the text around the blocks has no offset in the page, and stays where it is
			for (const error of sfc.errors) {
				if ('code' in error && error.loc) {
					for (const position of [error.loc.start, error.loc.end]) {
						for (const [offset] of mapper.toSourceLocation(position.offset)) {
							position.offset = offset;
							break;
						}
					}
				}
			}

			return sfc;

			function transformRange(block: SFCBlock) {
				const { start, end } = block.loc;
				const startOffset = start.offset;
				const endOffset = end.offset;
				start.offset = -1;
				end.offset = -1;
				for (const [offset] of mapper.toSourceLocation(startOffset)) {
					start.offset = offset;
					break;
				}
				for (const [offset] of mapper.toSourceLocation(endOffset)) {
					end.offset = offset;
					break;
				}
			}
		},
	};
};

export default plugin;
