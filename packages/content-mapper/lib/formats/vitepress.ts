import { createHtmlBlockRule, htmlInlineRule } from '@mdit-vue/plugin-component';
import { createSfcRegexp } from '@mdit-vue/plugin-sfc';
// in one file with its dependencies, which loads in a fraction of the time of the main entry
import createMarkdownIt, { type Env, type MarkdownIt, type ParserInline } from 'markdown-it/browser';
// @ts-expect-error
import container from 'markdown-it-container';
import type { VueFormat, VueFormatRange } from '../types.js';
import { blankOutside } from './blankOutside.js';
import { parse } from './parseSfc.js';

/**
 * Treats a file as a page of VitePress: the template has the parts of the Markdown that VitePress gives the Vue
 * compiler as they are written, which are its HTML and its text with the interpolations. The `<script>` and `<style>`
 * elements that VitePress takes out of the page are the blocks of an SFC.
 */
export const vitePressParser: VueFormat = {
	parse(_fileName, source) {
		const { template, blocks } = readPage(source);
		const sfc = parse(blankOutside(source, blocks).content);
		sfc.template = { ...blankOutside(source, template), offset: 0, lang: 'html' };
		return sfc;
	},
};

/** The containers of VitePress, `containers.ts` of its Markdown plugins. */
const vPreContainer = 'v-pre';
const untitledContainers = ['raw', 'code-group'];
const titledContainers = ['tip', 'info', 'warning', 'danger', 'details', 'note', 'important', 'caution'];

/** A part of an inline content that is not its text, at offsets of the content. */
interface InlinePart {
	/** `html` is a tag or comment, `code` a code span, `hidden` what is no text of the page, like the destination of a link. */
	kind: 'html' | 'code' | 'hidden';
	start: number;
	end: number;
}

interface PageReader {
	markdown: MarkdownIt;
	/** Matches the content of an HTML block that is a block of the SFC. */
	sfcBlockRE: RegExp;
}

let pageReader: PageReader | undefined;

/** The Markdown parser of VitePress with the rules that decide what reaches Vue. */
function createPageReader(): PageReader {
	const markdown = createMarkdownIt({ html: true });
	const { core, block, inline } = markdown;

	// the content of the blocks is parsed where it is read, and only for its parts
	core.ruler.enableOnly(['normalize', 'block']);
	inline.ruler2.enableOnly([]);

	block.ruler.at('html_block', createHtmlBlockRule({ blockTags: [], inlineTags: [] }), {
		alt: ['paragraph', 'reference', 'blockquote'],
	});
	for (const name of [vPreContainer, ...untitledContainers, ...titledContainers]) {
		markdown.use(container, name);
	}

	// `<<< file`, `snippet.ts` of the Markdown plugins of VitePress
	block.ruler.before('fence', 'snippet', (state, startLine, _endLine, silent) => {
		const start = state.bMarks[startLine]! + state.tShift[startLine]!;
		if (state.sCount[startLine]! - state.blkIndent >= 4 || !state.src.startsWith('<<<', start)) {
			return false;
		}
		if (!silent) {
			state.line = startLine + 1;
		}
		return true;
	});

	// A block of math, as `markdown-it-mathjax3` reads it for the option `markdown.math` of VitePress. The page does not
	// say whether the option is on: without it, a line that starts with `$$` is text.
	block.ruler.after('blockquote', 'math_block', (state, startLine, endLine, silent) => {
		const lineText = (line: number) =>
			state.src.slice(state.bMarks[line]! + state.tShift[line]!, state.eMarks[line]).trim();
		const firstLine = lineText(startLine);
		if (!firstLine.startsWith('$$')) {
			return false;
		}
		if (!silent) {
			let line = startLine;
			let isClosed = firstLine.slice(2).endsWith('$$');
			while (!isClosed && ++line < endLine) {
				const text = lineText(line);
				if (text && state.tShift[line]! < state.blkIndent) {
					break;
				}
				isClosed = text.endsWith('$$');
			}
			state.line = Math.min(line + 1, endLine);
		}
		return true;
	}, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });

	recordPart('html_inline', htmlInlineRule, (_state, start, end) => ({ kind: 'html', start, end }));
	recordPart('backticks', getInlineRule('backticks'), (_state, start, end) => ({ kind: 'code', start, end }));
	recordPart('image', getInlineRule('image'), (_state, start, end) => ({ kind: 'hidden', start, end }));
	recordPart('link', getInlineRule('link'), (state, start, end) => ({
		kind: 'hidden',
		// the text of the link ends where the rule found the end of its label
		start: state.md.helpers.parseLinkLabel(state, start, true),
		end,
	}));

	return { markdown, sfcBlockRE: createSfcRegexp({ customBlocks: [] }) };

	/** Replaces a rule by one that adds the part of the content that it takes to the `InlineEnv`. */
	function recordPart(
		name: string,
		rule: InlineRule,
		getPart: (state: Parameters<InlineRule>[0], start: number, end: number) => InlinePart,
	) {
		inline.ruler.at(name, (state, silent) => {
			const start = state.pos;
			if (!rule(state, silent)) {
				return false;
			}
			if (!silent) {
				(state.env as InlineEnv).parts.push(getPart(state, start, state.pos));
			}
			return true;
		});
	}
}

type InlineRule = Parameters<ParserInline['ruler']['at']>[1];

interface InlineEnv extends Env {
	parts: InlinePart[];
}

function getInlineRule(name: string): InlineRule {
	const { ruler } = createMarkdownIt().inline;
	ruler.enableOnly(name);
	return ruler.getRules('')[0]!;
}

/** The ranges of the file that are the template of the page, and those of the blocks of its SFC. */
function readPage(source: string) {
	const { markdown, sfcBlockRE } = pageReader ??= createPageReader();
	const template: VueFormatRange[] = [];
	const blocks: VueFormatRange[] = [];

	const pageStart = getFrontmatterEnd(source);
	const lines: VueFormatRange[] = [];
	let lineStart = pageStart;
	// the line ends that the parser normalizes
	for (const { 0: lineEnd, index } of source.slice(pageStart).matchAll(/\r\n?|\n/g)) {
		lines.push({ start: lineStart, end: pageStart + index });
		lineStart = pageStart + index + lineEnd.length;
	}
	lines.push({ start: lineStart, end: source.length });

	const tokens = markdown.parse(source.slice(pageStart), {});
	let vPreDepth = 0;
	let tableRow = 0;
	let tableCellEnd = 0;

	for (const [i, token] of tokens.entries()) {
		const { type, content } = token;
		const firstLine = token.map?.[0] ?? 0;
		if (type === `container_${vPreContainer}_open`) {
			vPreDepth++;
		}
		else if (type === `container_${vPreContainer}_close`) {
			vPreDepth--;
		}
		else if (type === 'html_block' && sfcBlockRE.test(content)) {
			blocks.push(...locateLines(content, firstLine).map(toRange));
		}
		else if (vPreDepth) {
			continue;
		}
		else if (type === 'html_block' || type === 'html_inline') {
			template.push(...locateLines(content, firstLine).map(toRange));
		}
		else if (type === 'tr_open') {
			tableRow = firstLine;
			tableCellEnd = lines[tableRow]!.start;
		}
		else if (type === 'inline') {
			const previous = tokens[i - 1]?.type;
			const parts = parseInline(content);
			readText(
				content,
				parts,
				previous === 'th_open' || previous === 'td_open'
					? locateTableCell(content)
					: locateLines(content, firstLine),
			);
		}
		else if (type === 'code_block') {
			// VitePress sets `v-pre` on fences alone
			readCode(content, firstLine);
		}
		else if (type === 'fence' && isVueFence(token.info)) {
			readCode(content, firstLine + 1);
		}
		else {
			const container = titledContainers.find(name => type === `container_${name}_open`);
			if (container) {
				const title = token.info.trim().slice(container.length).trim();
				readText(title, parseInline(title), locateLines(title, firstLine));
			}
		}
	}

	return { template, blocks };

	function parseInline(content: string) {
		const env: InlineEnv = { parts: [] };
		markdown.inline.parse(content, markdown, env, []);
		return env.parts.sort((a, b) => a.start - b.start);
	}

	function readCode(content: string, firstLine: number) {
		readText(content, [{ kind: 'code', start: 0, end: content.length }], locateLines(content, firstLine));
	}

	/**
	 * Adds the text of a content and its HTML to the template. VitePress escapes the text, so a `<` of it starts no tag, but
	 * its interpolations are those of Vue: from `{{` to the next `}}`. Markdown in an interpolation, like the emphasis of
	 * `{{ a *b* c }}`, breaks the expression that Vue gets; the template has it as it is written.
	 */
	function readText(content: string, parts: InlinePart[], located: LocatedText[]) {
		const hidden: VueFormatRange[] = [];
		let offset = 0;
		let codeEnd = 0;
		let part = 0;
		while (offset < content.length) {
			const char = content[offset];
			if (char === '{' && content[offset + 1] === '{') {
				const end = content.indexOf('}}', offset + 2);
				offset = end < 0 ? content.length : end + 2;
				continue;
			}
			while (part < parts.length && parts[part]!.start < offset) {
				part++;
			}
			if (parts[part]?.start === offset) {
				const { kind, start, end } = parts[part]!;
				if (kind === 'code') {
					codeEnd = end;
					part++;
				}
				else {
					if (kind === 'hidden') {
						hidden.push({ start, end });
					}
					offset = end;
					continue;
				}
			}
			if (char === '<' && isTagStart(content[offset + 1])) {
				if (offset >= codeEnd && isOpenTag(content, offset)) {
					break;
				}
				hidden.push({ start: offset, end: offset + 1 });
			}
			offset++;
		}
		let start = 0;
		for (const { start: end, end: next } of [...hidden, { start: content.length, end: content.length }]) {
			for (const text of located) {
				const textStart = Math.max(start, text.start);
				const textEnd = Math.min(end, text.start + text.length);
				if (textStart < textEnd) {
					template.push({
						start: text.offset + textStart - text.start,
						end: text.offset + textEnd - text.start,
					});
				}
			}
			start = next;
		}
	}

	/**
	 * The lines of the content of a block without the white space around them. The parser takes the start of a line, like
	 * the markers of the blocks around it, and the white space and closing `#` of a heading at its end.
	 */
	function locateLines(content: string, firstLine: number) {
		const located: LocatedText[] = [];
		let start = 0;
		for (const [i, contentLine] of content.split('\n').entries()) {
			const text = contentLine.trim();
			if (text) {
				const line = lines[firstLine + i]!;
				located.push({
					start: start + contentLine.indexOf(text),
					length: text.length,
					offset: line.start + source.slice(line.start, line.end).lastIndexOf(text),
				});
			}
			start += contentLine.length + 1;
		}
		return located;
	}

	/** The parts of the content of the next cell of `tableRow`, where each `|` is written as `\|`. */
	function locateTableCell(content: string) {
		const located: LocatedText[] = [];
		let start = 0;
		tableCellEnd = source.indexOf(content.replaceAll('|', '\\|'), tableCellEnd);
		for (const text of content.split(/(?=\|)/)) {
			if (text.startsWith('|')) {
				tableCellEnd++;
			}
			located.push({ start, length: text.length, offset: tableCellEnd });
			start += text.length;
			tableCellEnd += text.length;
		}
		return located;
	}
}

/** A part of the content of a token that is in the file as it is, at `offset`. */
interface LocatedText {
	start: number;
	length: number;
	offset: number;
}

function toRange({ offset, length }: LocatedText): VueFormatRange {
	return { start: offset, end: offset + length };
}

/** The end of the frontmatter as `gray-matter`, which VitePress uses, reads it: that of the file if it is not closed. */
function getFrontmatterEnd(source: string) {
	if (!source.startsWith('---') || source[3] === '-') {
		return 0;
	}
	const closing = source.indexOf('\n---', 3);
	if (closing < 0) {
		return source.length;
	}
	let end = closing + '\n---'.length;
	if (source[end] === '\r') {
		end++;
	}
	if (source[end] === '\n') {
		end++;
	}
	return end;
}

/** Whether VitePress leaves the interpolations of a fence to Vue: its language ends in `-vue`, like `js-vue{1}`. */
function isVueFence(info: string) {
	return /^[\w-]*-vue(?![\w-])/i.test(info.trim());
}

function isTagStart(char: string | undefined) {
	return char !== undefined && /[a-z/!?]/i.test(char);
}

/**
 * Whether the text ends in the tag at `offset`, as while it is typed. It is no HTML for Markdown yet, but the editor
 * completes in it.
 */
function isOpenTag(content: string, offset: number) {
	return !/[<>]|\{\{/.test(content.slice(offset + 1));
}
