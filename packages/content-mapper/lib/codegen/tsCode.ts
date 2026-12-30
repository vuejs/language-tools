import { rewritePieceText } from 'muggle-string';
import { type DiagnosticDirectiveMapping, DiagnosticDirectivePolicy } from '../protocol.js';
import type { RenderedCode } from '../result/renderedCode.js';
import type { CodePiece, CodeSource, IRTemplate, PieceSource, TemplateSource, VueCodeMarker } from '../types.js';
import type { PluginSlice } from './plugin.js';

/**
 * The data of an empty piece bounding a range of generated code. A start carries what the range is: the span
 * from its source offset to the one of its end, which the enclosed pieces without data map only as part of,
 * or a diagnostic directive covering the range, whose original start is the source offset of the start.
 * An end closes the innermost open range.
 */
export type CodeBoundary = { start: VueCodeMarker | DiagnosticDirectiveMapping } | { end: true };

/** The data of a piece of generated TypeScript code. */
export type TsCodeData = VueCodeMarker | CodeBoundary | undefined;

/** A piece of generated TypeScript code. */
export type TsPiece = CodePiece<TsCodeData>;

/**
 * Generated TypeScript code: a piece, code of the template that is rendered, or a slice of a codegen plugin, which
 * renders once all edits of the rewrites of the script blocks are made.
 */
export type TsCode = TsPiece | PlacedCode | PluginSlice;

/** Rendered code of `source`, which is `shift` chars from where it was when the code was made. */
export class PlacedCode {
	constructor(
		readonly source: IRTemplate,
		readonly code: RenderedCode,
		readonly shift: number,
	) {}
}

/** Renders code of the template at offsets of `sourceText`, for the one who reads the code of the file. */
export type CodeRenderer = (codes: readonly (TsPiece | PlacedCode)[], sourceText: string) => RenderedCode;

/** The texts that `code` consists of, in order. */
export function* getTexts(code: TsPiece | PlacedCode | RenderedCode): Generator<string> {
	if (code instanceof PlacedCode) {
		yield* getTexts(code.code);
	}
	else if (typeof code === 'object' && 'children' in code) {
		let end = 0;
		for (const child of code.children) {
			yield code.text.slice(end, child.at);
			yield* getTexts(child.code);
			end = child.at + 1;
		}
		yield code.text.slice(end);
	}
	else {
		yield rewritePieceText(code);
	}
}

/** A piece whose `text` maps char by char from `start`. */
export interface MappedPiece<Data extends TsCodeData, Source extends CodeSource = CodeSource> {
	source: Source;
	start: number;
	end: number;
	data: Data;
	text: string;
}

/** The source of a piece that is made from `Source`: what renders the piece reads the text of the template. */
type SourceOf<Source extends PieceSource> = Source extends TemplateSource ? IRTemplate : Source & CodeSource;

/** `text`, which maps by `data` char by char from `offset` of `source`. */
export function mapped<Data extends TsCodeData, Source extends PieceSource>(
	text: string,
	source: Source,
	offset: number,
	data: Data,
): MappedPiece<Data, SourceOf<Source>> {
	return mappedRange(text, source, offset, offset + text.length, data);
}

/** `text`, which stands for the range from `start` to `end` of `source`. */
export function mappedRange<Data extends TsCodeData, Source extends PieceSource>(
	text: string,
	source: Source,
	start: number,
	end: number,
	data: Data,
): MappedPiece<Data, SourceOf<Source>> {
	return { source: source as SourceOf<Source>, start, end, data, text };
}

const end: CodeBoundary = Object.freeze({ end: true as const });

/**
 * An ignore directive without an original range, for generated code whose diagnostics are not the user's;
 * the explicit directives of directive comments take precedence over it.
 */
export const synthesizedIgnore: DiagnosticDirectiveMapping = [0, 0, 0, 0, DiagnosticDirectivePolicy.Ignore];

export function isSynthesizedIgnore(directive: DiagnosticDirectiveMapping) {
	return directive[4] === DiagnosticDirectivePolicy.Ignore && directive[1] === 0;
}

/** A range of generated code, bounded by empty pieces that pair by nesting. */
export class Boundary<Source extends CodeSource = CodeSource> {
	private constructor(
		private source: Source,
		private endOffset: number,
	) {}

	static *start<Source extends PieceSource>(
		source: Source,
		start: number,
		end: number,
		data: VueCodeMarker | DiagnosticDirectiveMapping,
	): Generator<MappedPiece<CodeBoundary, SourceOf<Source>>, Boundary<SourceOf<Source>>> {
		yield mapped(``, source, start, { start: data });
		return new Boundary(source as SourceOf<Source>, end);
	}

	/** The start piece of the range and the range, for code that is not generated in order. */
	static open<Source extends PieceSource>(
		source: Source,
		start: number,
		end: number,
		data: VueCodeMarker | DiagnosticDirectiveMapping,
	): [MappedPiece<CodeBoundary, SourceOf<Source>>, Boundary<SourceOf<Source>>] {
		return [mapped(``, source, start, { start: data }), new Boundary(source as SourceOf<Source>, end)];
	}

	end(): MappedPiece<CodeBoundary, Source> {
		return { source: this.source, start: this.endOffset, end: this.endOffset, data: end, text: `` };
	}
}

type OpenRange<M> =
	| { mapping: M; directive?: undefined }
	| { mapping?: undefined; directive: DiagnosticDirectiveMapping };

/** The ranges open at a point of a segment sequence, paired by nesting. */
export class OpenRanges<M> {
	private ranges: OpenRange<M>[] = [];
	private mappings: M[] = [];

	/** The innermost open mapping range, which a segment without data maps as part of. */
	get mapping(): M | undefined {
		return this.mappings.at(-1);
	}

	get size() {
		return this.ranges.length;
	}

	start(range: OpenRange<M>) {
		this.ranges.push(range);
		if (range.mapping !== undefined) {
			this.mappings.push(range.mapping);
		}
	}

	/** Closes the innermost open range; `undefined` if none is open. */
	end(): OpenRange<M> | undefined {
		const range = this.ranges.pop();
		if (range?.mapping !== undefined) {
			this.mappings.pop();
		}
		return range;
	}
}
