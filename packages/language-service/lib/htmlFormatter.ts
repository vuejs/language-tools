// @ts-expect-error
import * as beautify from 'vscode-html-languageservice/lib/umd/beautify/beautify-html.js';
// @ts-expect-error
import * as strings from 'vscode-html-languageservice/lib/umd/utils/strings.js';

/*
 * original file: https://github.com/microsoft/vscode-html-languageservice/blob/main/src/services/htmlFormatter.ts
 * commit: b03e81d137118fff3e7357cab7ab33ab8613f3d3 (2026-09-10)
 * purpose: override to add void_elements option, and to tell from the parse of the template whether a range starts
 *   inside a tag
 * not ported: a2b18150 (css.format.* forwarding): HTMLFormatConfiguration.css is absent from the installed vscode-html-languageservice 5.x
 * changed: `Position.create` and `Range.create` are object literals, as the main module of vscode-html-languageservice,
 *   which is UMD, does not give them to an ES module
 */

/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { HTMLFormatConfiguration, Range, TextDocument, TextEdit } from 'vscode-html-languageservice';

export function format(
	document: TextDocument,
	range: Range | undefined,
	options: HTMLFormatConfiguration,
	voidElements: string[] | undefined,
	// whether a range that starts at an offset cuts a tag
	isInsideTag: (offset: number) => boolean,
): TextEdit[] {
	let value = document.getText();
	let includesEnd = true;
	let initialIndentLevel = 0;
	const tabSize = options.tabSize || 4;
	if (range) {
		let startOffset = document.offsetAt(range.start);
		let endOffset = document.offsetAt(range.end);

		// If the range falls within a <!-- beautify ignore:start/end --> block,
		// expand the range to include the ignore boundaries so js-beautify can
		// recognise them and skip formatting the ignored content.
		const ignoreExpanded = expandRangeToIgnoreBlock(value, startOffset, endOffset);
		if (ignoreExpanded) {
			startOffset = ignoreExpanded.start;
			endOffset = ignoreExpanded.end;
		}

		// include all leading whitespace iff at the beginning of the line
		let extendedStart = startOffset;
		while (extendedStart > 0 && isWhitespace(value, extendedStart - 1)) {
			extendedStart--;
		}
		if (extendedStart === 0 || isEOL(value, extendedStart - 1)) {
			startOffset = extendedStart;
		}
		else {
			// else keep at least one whitespace
			if (extendedStart < startOffset) {
				startOffset = extendedStart + 1;
			}
		}

		// include all following whitespace until the end of the line
		let extendedEnd = endOffset;
		while (extendedEnd < value.length && isWhitespace(value, extendedEnd)) {
			extendedEnd++;
		}
		if (extendedEnd === value.length || isEOL(value, extendedEnd)) {
			endOffset = extendedEnd;
		}
		range = { start: document.positionAt(startOffset), end: document.positionAt(endOffset) };

		// Do not modify if substring starts in inside an element
		// Ending inside an element is fine as it doesn't cause formatting errors
		if (isInsideTag(startOffset)) {
			// return without modification
			value = value.substring(startOffset, endOffset);
			return [{
				range: range,
				newText: value,
			}];
		}

		includesEnd = endOffset === value.length;
		value = value.substring(startOffset, endOffset);

		if (startOffset !== 0) {
			const startOfLineOffset = document.offsetAt({ line: range.start.line, character: 0 });
			initialIndentLevel = computeIndentLevel(document.getText(), startOfLineOffset, options);
		}
	}
	else {
		range = { start: { line: 0, character: 0 }, end: document.positionAt(value.length) };
	}
	const htmlOptions = {
		indent_size: tabSize,
		indent_char: options.insertSpaces ? ' ' : '\t',
		indent_empty_lines: getFormatOption(options, 'indentEmptyLines', false),
		wrap_line_length: getFormatOption(options, 'wrapLineLength', 120),
		unformatted: getTagsFormatOption(options, 'unformatted', void 0),
		content_unformatted: getTagsFormatOption(options, 'contentUnformatted', void 0),
		indent_inner_html: getFormatOption(options, 'indentInnerHtml', false),
		preserve_newlines: getFormatOption(options, 'preserveNewLines', true),
		max_preserve_newlines: getFormatOption(options, 'maxPreserveNewLines', 32786),
		indent_handlebars: getFormatOption(options, 'indentHandlebars', false),
		end_with_newline: includesEnd && getFormatOption(options, 'endWithNewline', false),
		extra_liners: getTagsFormatOption(options, 'extraLiners', void 0),
		wrap_attributes: getFormatOption(options, 'wrapAttributes', 'auto'),
		wrap_attributes_indent_size: getFormatOption(options, 'wrapAttributesIndentSize', void 0),
		eol: '\n',
		indent_scripts: getFormatOption(options, 'indentScripts', 'normal'),
		templating: getTemplatingFormatOption(options, 'all'),
		unformatted_content_delimiter: getFormatOption(options, 'unformattedContentDelimiter', ''),
		...voidElements !== undefined && { void_elements: voidElements },
	};

	let result = beautify.html_beautify(trimLeft(value), htmlOptions);
	if (initialIndentLevel > 0) {
		const indent = options.insertSpaces
			? strings.repeat(' ', tabSize * initialIndentLevel)
			: strings.repeat('\t', initialIndentLevel);
		result = result.split('\n').join('\n' + indent);
		if (range.start.character === 0) {
			result = indent + result; // keep the indent
		}
	}
	if (result === value) {
		return [];
	}
	// Clamp the range end to the document end to avoid returning a range that exceeds the document length
	const documentEnd = document.positionAt(document.getText().length);
	if (
		range.end.line > documentEnd.line
		|| (range.end.line === documentEnd.line && range.end.character > documentEnd.character)
	) {
		range = { start: range.start, end: documentEnd };
	}
	return [{
		range: range,
		newText: result,
	}];
}

function trimLeft(str: string) {
	return str.replace(/^\s+/, '');
}

function getFormatOption(options: HTMLFormatConfiguration, key: keyof HTMLFormatConfiguration, dflt: any): any {
	if (options && options.hasOwnProperty(key)) {
		const value = options[key];
		if (value !== null) {
			return value;
		}
	}
	return dflt;
}

function getTagsFormatOption(
	options: HTMLFormatConfiguration,
	key: keyof HTMLFormatConfiguration,
	dflt: string[] | undefined,
): string[] | undefined {
	const list = <string> getFormatOption(options, key, null);
	if (typeof list === 'string') {
		if (list.length > 0) {
			return list.split(',').map(t => t.trim().toLowerCase());
		}
		return [];
	}
	return dflt;
}

function getTemplatingFormatOption(
	options: HTMLFormatConfiguration,
	dflt: string,
): ('auto' | 'none' | 'angular' | 'django' | 'erb' | 'handlebars' | 'php' | 'smarty')[] | undefined {
	const value = getFormatOption(options, 'templating', dflt);
	if (value === true) {
		return ['auto'];
	}
	if (value === false || value === dflt || Array.isArray(value) === false) {
		return ['none'];
	}
	return value;
}

function computeIndentLevel(content: string, offset: number, options: HTMLFormatConfiguration): number {
	let i = offset;
	let nChars = 0;
	const tabSize = options.tabSize || 4;
	while (i < content.length) {
		const ch = content.charAt(i);
		if (ch === ' ') {
			nChars++;
		}
		else if (ch === '\t') {
			nChars += tabSize;
		}
		else {
			break;
		}
		i++;
	}
	return Math.floor(nChars / tabSize);
}

function isEOL(text: string, offset: number) {
	return '\r\n'.indexOf(text.charAt(offset)) !== -1;
}

function isWhitespace(text: string, offset: number) {
	return ' \t'.indexOf(text.charAt(offset)) !== -1;
}

const ignoreStartPattern = /<!--\s*beautify\s+ignore:start\s*-->/g;
const ignoreEndPattern = /<!--\s*beautify\s+ignore:end\s*-->/g;

function expandRangeToIgnoreBlock(
	text: string,
	startOffset: number,
	endOffset: number,
): { start: number; end: number } | null {
	// Find all ignore:start markers before (or at) the range start
	ignoreStartPattern.lastIndex = 0;
	let lastIgnoreStart: RegExpExecArray | null = null;
	let match: RegExpExecArray | null;
	while ((match = ignoreStartPattern.exec(text)) !== null) {
		if (match.index > startOffset) {
			break;
		}
		lastIgnoreStart = match;
	}

	if (!lastIgnoreStart) {
		return null;
	}

	// Find the matching ignore:end after the ignore:start
	ignoreEndPattern.lastIndex = lastIgnoreStart.index + lastIgnoreStart[0].length;
	const ignoreEnd = ignoreEndPattern.exec(text);
	if (!ignoreEnd) {
		return null;
	}

	const blockEnd = ignoreEnd.index + ignoreEnd[0].length;

	// Check that the range falls within this ignore block
	if (startOffset >= lastIgnoreStart.index && endOffset <= blockEnd) {
		return { start: lastIgnoreStart.index, end: blockEnd };
	}

	return null;
}
