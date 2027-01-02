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
// as many backticks end it as start it
const inlineCodeRE = /(?<ticks>`+)(?!`)[^\n]*?[^`\n]\k<ticks>(?!`)/;
// backticks that start no code: one after a backslash that is not itself after one, and those that nothing ends
const textRE = /\\[\\`]|`+/;
// an autolink, of a URL or an email address, but not a comment such as `<!--@vue-ignore-->`
const angleBracketRE = /<(?!!--)[^\s<>:@]+[:@][^\s<>]*>/;
// a quoted value can have a `>`, a dynamic argument a template string, and the end is missing while typing
const htmlTagRE = /<\/?[a-z](?:[:@#]\[`[^`]*`\]|[^<>=`]|=(?!\s*["'])|=\s*(?:"[^"]*"|'[^']*'))*>?/;
// the first `}}` ends it, but not that of a code span
const interpolationRE = /\{\{(?:(?!\}\})[^`]|`(?:(?!\}\})[^`])*`)*\}\}/;
// what starts first has the text up to its end: a code span its `<`, and a tag or an interpolation its backticks
const inlineRE = new RegExp(
	`(?<markdown>${inlineCodeRE.source}|${angleBracketRE.source})|${textRE.source}|${htmlTagRE.source}|${interpolationRE.source}`,
	'gi',
);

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
			content = content.replace(inlineRE, (match, markdown) => markdown ? ' '.repeat(match.length) : match);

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
