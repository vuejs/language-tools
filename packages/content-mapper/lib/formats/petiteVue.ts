import * as CompilerDOM from '@vue/compiler-dom';
import { setInnerLocs } from '../template/compileTemplate.js';
import { forEachElementNode } from '../template/forEachTemplateNode.js';
import type { VueFormat, VueFormatBlock, VueFormatRange, VueFormatResult } from '../types.js';

/**
 * Treats a file as a petite-vue HTML page: `<script>` / `<style>` blocks are lifted out and the
 * rest of the page becomes the template, over the whole file. A `<script>` with
 * a `type` attribute (e.g. `type="module"`) is treated as `<script setup>`; `<script src="...">` is ignored.
 */
export const petiteVueParser: VueFormat = {
	parse(_fileName, content) {
		const result: VueFormatResult = {
			comments: [],
			errors: [],
			template: undefined,
			script: undefined,
			scriptSetup: undefined,
			styles: [],
			customBlocks: [],
		};

		// the blocks are the elements of the page as the parser reads it; the template compiler reports its errors
		const ast = CompilerDOM.parse(content, { comments: true, onError() {} });
		setInnerLocs(ast, content);

		let templateContent = content;
		const blanks: VueFormatRange[] = [];

		for (const node of forEachElementNode(ast)) {
			if (node.tag !== 'script' && node.tag !== 'style') {
				continue;
			}
			const attrs = new Map(
				node.props
					.filter(prop => prop.type === CompilerDOM.NodeTypes.ATTRIBUTE)
					.map(prop => [prop.name, prop.value?.content]),
			);
			const { loc, innerLoc } = node;
			const block: VueFormatBlock = {
				content: innerLoc!.source,
				offset: innerLoc!.start.offset,
				lang: attrs.get('lang') ?? (node.tag === 'style' ? 'css' : 'js'),
				element: { start: loc.start.offset, end: loc.end.offset },
			};

			if (node.tag === 'style') {
				result.styles.push(block);
			}
			else if (!attrs.has('src')) {
				result[attrs.has('type') ? 'scriptSetup' : 'script'] = block;
			}

			templateContent = templateContent.slice(0, loc.start.offset) + ' '.repeat(loc.end.offset - loc.start.offset)
				+ templateContent.slice(loc.end.offset);
			blanks.push({ start: loc.start.offset, end: loc.end.offset });
		}

		result.template = { content: templateContent, blanks, offset: 0, lang: 'html' };

		return result;
	},
};
