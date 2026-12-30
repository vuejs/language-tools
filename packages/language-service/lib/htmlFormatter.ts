// @ts-expect-error
import * as beautify from 'vscode-html-languageservice/lib/umd/beautify/beautify-html.js';

/*
 * original file: https://github.com/microsoft/vscode-html-languageservice/blob/main/src/services/htmlFormatter.ts
 * commit: b03e81d137118fff3e7357cab7ab33ab8613f3d3 (2026-09-10)
 * purpose: override to add void_elements option
 * left out: the formatting of a range. Volar formats a code as a whole, and takes the changes in the selection
 * not ported: a2b18150 (css.format.* forwarding): HTMLFormatConfiguration.css is absent from the installed vscode-html-languageservice 5.x
 * changed: `Range.create` is an object literal, as the main module of vscode-html-languageservice, which is UMD, does
 *   not give it to an ES module
 */

/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { HTMLFormatConfiguration, TextDocument, TextEdit } from 'vscode-html-languageservice';

export function format(
	document: TextDocument,
	options: HTMLFormatConfiguration,
	voidElements: string[] | undefined,
): TextEdit[] {
	const value = document.getText();
	const tabSize = options.tabSize || 4;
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
		end_with_newline: getFormatOption(options, 'endWithNewline', false),
		extra_liners: getTagsFormatOption(options, 'extraLiners', void 0),
		wrap_attributes: getFormatOption(options, 'wrapAttributes', 'auto'),
		wrap_attributes_indent_size: getFormatOption(options, 'wrapAttributesIndentSize', void 0),
		eol: '\n',
		indent_scripts: getFormatOption(options, 'indentScripts', 'normal'),
		templating: getTemplatingFormatOption(options, 'all'),
		unformatted_content_delimiter: getFormatOption(options, 'unformattedContentDelimiter', ''),
		...voidElements !== undefined && { void_elements: voidElements },
	};

	const result = beautify.html_beautify(trimLeft(value), htmlOptions);
	if (result === value) {
		return [];
	}
	return [{
		range: { start: { line: 0, character: 0 }, end: document.positionAt(value.length) },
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
