import * as CompilerDOM from '@vue/compiler-dom';
import type { SFCParseResult } from '@vue/compiler-sfc';
import { setInnerLocs } from '../template/utils';
import type { VueLanguagePlugin } from '../types';
import { forEachElementNode } from '../utils/forEachTemplateNode';

const plugin: VueLanguagePlugin = ({ vueCompilerOptions }) => {
	return {
		version: 2.2,

		getLanguageId(fileName) {
			if (vueCompilerOptions.petiteVueExtensions.some(ext => fileName.endsWith(ext))) {
				return 'html';
			}
		},

		isValidFile(_fileName, languageId) {
			return languageId === 'html';
		},

		parseSFC2(fileName, languageId, content) {
			if (languageId !== 'html') {
				return;
			}

			let sfc: SFCParseResult = {
				descriptor: {
					filename: fileName,
					source: content,
					comments: [],
					template: null,
					script: null,
					scriptSetup: null,
					styles: [],
					customBlocks: [],
					cssVars: [],
					shouldForceReload: () => false,
					slotted: false,
				},
				errors: [],
			};

			let templateContent = content;

			// the blocks are the elements of the page as the parser reads it; the template compiler reports its errors
			const ast = CompilerDOM.parse(content, { comments: true, onError() {} });
			setInnerLocs(ast, content);

			for (const node of forEachElementNode(ast)) {
				if (node.tag !== 'script' && node.tag !== 'style') {
					continue;
				}
				const attrs = new Map(
					node.props
						.filter(prop => prop.type === CompilerDOM.NodeTypes.ATTRIBUTE)
						.map(prop => [prop.name, prop.value?.content]),
				);
				const lang = attrs.get('lang');
				const { loc, innerLoc } = node;
				const blockLoc = {
					start: { column: -1, line: -1, offset: innerLoc!.start.offset },
					end: { column: -1, line: -1, offset: innerLoc!.end.offset },
					source: innerLoc!.source,
				};

				if (node.tag === 'style') {
					sfc.descriptor.styles.push({
						attrs: {},
						content: innerLoc!.source,
						loc: blockLoc,
						type: 'style',
						lang,
					});
				}
				// ignore `<script src="...">`
				else if (!attrs.has('src')) {
					const type: 'script' | 'scriptSetup' = attrs.has('type') ? 'scriptSetup' : 'script';
					sfc.descriptor[type] = {
						attrs: {},
						content: innerLoc!.source,
						loc: blockLoc,
						type: 'script',
						lang,
					};
				}

				templateContent = templateContent.slice(0, loc.start.offset) + ' '.repeat(loc.end.offset - loc.start.offset)
					+ templateContent.slice(loc.end.offset);
			}

			sfc.descriptor.template = {
				attrs: {},
				content: templateContent,
				loc: {
					start: { column: -1, line: -1, offset: 0 },
					end: { column: -1, line: -1, offset: templateContent.length },
					source: templateContent,
				},
				type: 'template',
				ast: {} as any,
			};

			return sfc;
		},
	};
};

export default plugin;
