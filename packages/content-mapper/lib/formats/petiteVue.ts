import * as CompilerDOM from '@vue/compiler-dom';
import { setInnerLocs } from '../template/compileTemplate.js';
import { forEachElementNode } from '../template/forEachTemplateNode.js';
import type { VueFormat, VueFormatBlock, VueFormatRange, VueFormatResult } from '../types.js';
import { blankOutside } from './blankOutside.js';

/**
 * Treats a file as a petite-vue HTML page: the scripts and `<style>` blocks are lifted out and the rest of the page
 * becomes the template, over the whole file. A module script is treated as `<script setup>`, and a classic script as
 * `<script>`, which the template reads as it does its globals. No code is read from a `<script src="...">`, a
 * `<script>` of another type, which is data, and one in a `<template>`, which does not run.
 */
export const petiteVueParser: VueFormat = {
	parse(_fileName, content) {
		const result: VueFormatResult = {
			comments: [],
			errors: [],
			warnings: [],
			template: undefined,
			script: undefined,
			scriptSetup: undefined,
			styles: [],
			customBlocks: [],
		};

		// the blocks are the elements of the page as the parser reads it; the template compiler reports its errors
		const ast = CompilerDOM.parse(content, { comments: true, onError() {} });
		setInnerLocs(ast, content);

		const template: VueFormatRange[] = [];
		let templateStart = 0;
		let inertEnd = 0;

		for (const node of forEachElementNode(ast)) {
			const { loc, innerLoc } = node;
			if (node.tag === 'template') {
				inertEnd = Math.max(inertEnd, loc.end.offset);
			}
			if (node.tag !== 'script' && node.tag !== 'style') {
				continue;
			}
			template.push({ start: templateStart, end: loc.start.offset });
			templateStart = loc.end.offset;

			const attrs = new Map(
				node.props
					.filter(prop => prop.type === CompilerDOM.NodeTypes.ATTRIBUTE)
					.map(prop => [prop.name, prop.value?.content]),
			);
			const block: VueFormatBlock = {
				content: innerLoc!.source,
				offset: innerLoc!.start.offset,
				lang: attrs.get('lang') ?? (node.tag === 'style' ? 'css' : 'js'),
				element: { start: loc.start.offset, end: loc.end.offset },
			};
			if (node.tag === 'style') {
				result.styles.push(block);
				continue;
			}
			const kind = getScriptKind(attrs.has('type') ? attrs.get('type') ?? '' : undefined);
			if (!kind || attrs.has('src') || loc.start.offset < inertEnd) {
				continue;
			}
			const key = kind === 'module' ? 'scriptSetup' : 'script';
			const replaced = result[key];
			if (replaced?.content.trim()) {
				result.warnings!.push(createUncheckedScriptWarning(ast, replaced, kind));
			}
			result[key] = block;
		}
		template.push({ start: templateStart, end: content.length });

		// the template sees the names of a `<script>` through the `<script setup>` beside it
		if (result.script) {
			const { lang, offset } = result.script;
			result.scriptSetup ??= { content: '', offset, lang };
		}
		result.template = { ...blankOutside(content, template), offset: 0, lang: 'html' };

		return result;
	},
};

/** The JavaScript MIME types of the MIME Sniffing Standard. */
const javaScriptMimeTypes = new Set([
	'application/ecmascript',
	'application/javascript',
	'application/x-ecmascript',
	'application/x-javascript',
	'text/ecmascript',
	'text/javascript',
	'text/javascript1.0',
	'text/javascript1.1',
	'text/javascript1.2',
	'text/javascript1.3',
	'text/javascript1.4',
	'text/javascript1.5',
	'text/jscript',
	'text/livescript',
	'text/x-ecmascript',
	'text/x-javascript',
]);

/** What the HTML Standard makes of a `<script>` by its `type`, or `undefined` for a script that holds data. */
function getScriptKind(type: string | undefined) {
	const name = type?.trim().toLowerCase();
	if (name === 'module') {
		return 'module';
	}
	return !type || javaScriptMimeTypes.has(name!) ? 'classic' : undefined;
}

function createUncheckedScriptWarning(
	ast: CompilerDOM.RootNode,
	{ element, offset }: VueFormatBlock,
	kind: 'module' | 'classic',
): CompilerDOM.CompilerError {
	const at = (end: number) => CompilerDOM.advancePositionWithClone(ast.loc.start, ast.source, end);
	return Object.assign(
		new SyntaxError(
			`This script is not checked: of the ${kind} scripts of a petite-vue page, only the last one is.`,
		),
		{ code: 'unchecked-script', loc: { start: at(element!.start), end: at(offset), source: '' } },
	);
}
