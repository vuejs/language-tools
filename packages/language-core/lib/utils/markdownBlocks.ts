/** What a line has to be in to be read: a quote, or an item of a list with the width of its marker. */
type Container = { type: 'quote' } | { type: 'item'; indent: number };

export interface MarkdownTextBlock {
	type: 'code' | 'html';
	start: number;
	end: number;
}

interface OpenBlock {
	type: MarkdownTextBlock['type'];
	start: number;
	isOneLine: boolean;
	isLastLine: (text: string, indent: number) => boolean;
}

// the HTML that can have blank lines, with what ends it
const htmlBlocks: [start: RegExp, end: RegExp][] = [
	[/^<(?:script|pre|style|textarea)(?=[\s>]|$)/i, /<\/(?:script|pre|style|textarea)>/i],
	[/^<!--/, /-->/],
];
// a line of at least as many of the same characters ends what this starts
const fenceRE = /^(?:(`{3,})[^`]*|(~{3,}).*|(:{3,})[ \t]*v-pre(?:[ \t].*)?)$/;
const thematicBreakRE = /^([-*_])[ \t]*(?:\1[ \t]*){2,}$/;
const headingRE = /^#{1,6}(?:[ \t]|$)/;
const headingUnderlineRE = /^(?:=+|-+)[ \t]*$/;
const listMarkerRE = /^(?:[-+*]|(\d{1,9})[.)])(?=[ \t]|$)/;

/**
 * The blocks of a Markdown page from the offset `start` whose lines are not read for blocks of their own: code, which
 * VitePress does not give to Vue, and the HTML that goes on after a blank line, like that of a `<script>`. Code is that
 * of a fence, math (`$$`) and all that a container `::: v-pre` has.
 *
 * What a line starts depends on what the line is in: these are the blocks of CommonMark
 * (https://spec.commonmark.org/0.31.2/#blocks-and-inlines), as far as they decide it. Two are not of CommonMark: math is
 * as in `markdown-it-mathjax3`, which VitePress has for its option `markdown.math`, and a container as in
 * `markdown-it-container`. HTML that a blank line ends is read like text, so a fence in it counts as one.
 */
export function getMarkdownTextBlocks(content: string, start: number) {
	const blocks: MarkdownTextBlock[] = [];
	let containers: Container[] = [];
	let openBlock: OpenBlock | undefined;
	let isInParagraph = false;
	let previousLineEnd = start;

	while (start < content.length) {
		let lineEnd = content.indexOf('\n', start);
		if (lineEnd === -1) {
			lineEnd = content.length;
		}
		readLine(start, content[lineEnd - 1] === '\r' ? lineEnd - 1 : lineEnd);
		start = lineEnd + 1;
	}
	closeBlock(previousLineEnd);
	return blocks;

	function closeBlock(end: number) {
		if (openBlock) {
			blocks.push({ type: openBlock.type, start: openBlock.start, end });
		}
		openBlock = undefined;
	}

	function readLine(offset: number, lineEnd: number) {
		// columns, as a tab goes on to the next multiple of 4
		let column = 0;
		let contentColumn = 0;
		let indent = 0;

		function skipSpaces() {
			for (; offset < lineEnd; offset++) {
				if (content[offset] === ' ') {
					column++;
				}
				else if (content[offset] === '\t') {
					column += 4 - column % 4;
				}
				else {
					break;
				}
			}
			indent = column - contentColumn;
		}

		function skipMarker(length: number) {
			offset += length;
			column += length;
			contentColumn = column;
			skipSpaces();
		}

		function skipQuoteMarker() {
			skipMarker(1);
			if (indent) {
				contentColumn++;
				indent--;
			}
		}

		skipSpaces();
		let depth = 0;
		for (const container of containers) {
			if (container.type === 'quote') {
				if (indent >= 4 || content[offset] !== '>' || offset === lineEnd) {
					break;
				}
				skipQuoteMarker();
			}
			else if (offset < lineEnd) {
				if (indent < container.indent) {
					break;
				}
				contentColumn += container.indent;
				indent -= container.indent;
			}
			depth++;
		}

		if (openBlock) {
			if (depth === containers.length) {
				if (openBlock.isLastLine(content.slice(offset, lineEnd), indent)) {
					closeBlock(lineEnd);
				}
				previousLineEnd = lineEnd;
				return;
			}
			closeBlock(previousLineEnd);
		}
		previousLineEnd = lineEnd;

		while (offset < lineEnd) {
			// a line that is more indented goes on with a paragraph, or is code without a fence
			if (indent < 4) {
				const text = content.slice(offset, lineEnd);
				const block = readBlockStart(text, offset);
				if (block) {
					leaveContainers();
					openBlock = block;
					if (block.isOneLine) {
						closeBlock(lineEnd);
					}
					return;
				}
				if (text[0] === '>') {
					leaveContainers();
					containers.push({ type: 'quote' });
					skipQuoteMarker();
					continue;
				}
				// the line can only be more of the paragraph if it is in all that the paragraph is in
				const isParagraphText = isInParagraph && depth === containers.length;
				if (thematicBreakRE.test(text) || headingRE.test(text) || isParagraphText && headingUnderlineRE.test(text)) {
					leaveContainers();
					return;
				}
				const marker = text.match(listMarkerRE);
				if (
					marker
					// an empty item, or a number other than 1, is text there
					&& !(isParagraphText
						&& (marker[0].length === text.trimEnd().length || marker[1] !== undefined && Number(marker[1]) !== 1))
				) {
					leaveContainers();
					const markerIndent = indent + marker[0].length;
					skipMarker(marker[0].length);
					const space = offset === lineEnd || indent > 4 ? 1 : indent;
					containers.push({ type: 'item', indent: markerIndent + space });
					contentColumn += space;
					indent -= space;
					continue;
				}
			}
			if (!isInParagraph) {
				leaveContainers();
				isInParagraph = indent < 4;
			}
			return;
		}
		leaveContainers();

		function leaveContainers() {
			containers = containers.slice(0, depth);
			depth = Infinity;
			isInParagraph = false;
		}
	}
}

function readBlockStart(text: string, start: number): OpenBlock | undefined {
	const fence = text.match(fenceRE);
	if (fence) {
		const marker = fence[1] ?? fence[2] ?? fence[3]!;
		return {
			type: 'code',
			start,
			isOneLine: false,
			isLastLine: (line, indent) => {
				line = line.trimEnd();
				return indent < 4 && line.length >= marker.length && line === marker[0]!.repeat(line.length);
			},
		};
	}
	if (text.startsWith('$$')) {
		const isLastLine = (line: string) => line.trimEnd().endsWith('$$');
		return { type: 'code', start, isOneLine: isLastLine(text.slice(2)), isLastLine };
	}
	const html = htmlBlocks.find(([startRE]) => startRE.test(text));
	if (html) {
		const isLastLine = (line: string) => html[1].test(line);
		return { type: 'html', start, isOneLine: isLastLine(text), isLastLine };
	}
}
