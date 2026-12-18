import type * as CompilerDOM from '@vue/compiler-dom';
import type { TemplateHTML } from '../types.js';
import { compileTemplate } from './compileTemplate.js';

/** Compiles the HTML of a template language into an AST at the offsets of the template (see `TemplateHTML`). */
export function compileTemplateHTML(
	{ pieces, ignoreError }: TemplateHTML,
	template: string,
	options: CompilerDOM.CompilerOptions,
): CompilerDOM.RootNode {
	let html = '';
	// pieces need not follow the order of the template, as those of a mixin do not: what meets at an offset of `html`
	// can be of two places of the template
	/** The template offset of the char after each offset of `html`, if it has one. */
	const startOffsets: number[] = [];
	/** The template offset of the end of the char before each offset of `html`, if it has one. */
	const endOffsets: number[] = [];
	for (const piece of pieces) {
		if (typeof piece === 'string') {
			html += piece;
			continue;
		}
		const text = piece.text ?? template.slice(piece.start, piece.end);
		for (let i = 0; i < text.length; i++) {
			startOffsets[html.length + i] = Math.min(piece.start + i, piece.end);
			endOffsets[html.length + i + 1] = Math.min(piece.start + i + 1, piece.end);
		}
		if (!text) {
			startOffsets[html.length] = piece.start;
			endOffsets[html.length] = piece.end;
		}
		html += text;
	}
	const errors: CompilerDOM.CompilerError[] = [];
	const warnings: CompilerDOM.CompilerError[] = [];
	const ast = compileTemplate(html, {
		...options,
		onError(error) {
			if (!ignoreError?.(error, html)) {
				errors.push(error);
			}
		},
		onWarn(warning) {
			warnings.push(warning);
		},
	});

	const locs = new Set<CompilerDOM.SourceLocation>();
	const visited = new Set<object>();
	collectLocs(ast);
	for (const { loc } of [...errors, ...warnings]) {
		if (loc) {
			locs.add(loc);
		}
	}

	const positions: [CompilerDOM.SourceLocation, CompilerDOM.Position, CompilerDOM.Position][] = [];
	for (const loc of locs) {
		const end = endOffsets[loc.end.offset] ?? startOffsets[loc.end.offset] ?? -1;
		// an empty range is at one place, the end of what is before it
		const start = loc.start.offset === loc.end.offset
			? end
			: startOffsets[loc.start.offset] ?? endOffsets[loc.start.offset] ?? -1;
		const located = start !== -1 && end !== -1;
		// the positions can be shared with other locations
		positions.push([loc, { ...loc.start, offset: located ? start : -1 }, { ...loc.end, offset: located ? end : -1 }]);
	}
	for (const [loc, start, end] of positions) {
		loc.start = start;
		loc.end = end;
	}

	for (const error of errors) {
		options.onError?.(error);
	}
	for (const warning of warnings) {
		options.onWarn?.(warning);
	}
	return ast;

	function collectLocs(obj: object) {
		if (visited.has(obj)) {
			return;
		}
		visited.add(obj);
		if (isLoc(obj)) {
			locs.add(obj);
			return;
		}
		for (const key in obj) {
			const value = (obj as Record<string, unknown>)[key];
			if (value && typeof value === 'object') {
				collectLocs(value);
			}
		}
	}
}

function isLoc(obj: any): obj is CompilerDOM.SourceLocation {
	return typeof obj.start?.offset === 'number' && typeof obj.end?.offset === 'number' && typeof obj.source === 'string';
}
