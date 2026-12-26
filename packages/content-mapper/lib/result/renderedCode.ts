import { rewritePieceText } from 'muggle-string';
import { PlacedCode, type TsPiece } from '../codegen/tsCode.js';
import type { DiagnosticDirectiveMapping, SpanMapping } from '../protocol.js';
import type { CodeSource } from '../types.js';
import { selectMappings } from './spanMappings.js';
import { buildMappings, collectDiagnosticDirectives } from './tsCodeMappings.js';

/** The char that stands for a child in the text of the code around it, so that what is before it and after it do not meet. */
const childChar = '\0';

const noFills: ReadonlySet<number> = new Set();

/**
 * Generated code whose text and mappings are made: plain data, which holds nothing of the source it was made from. All
 * of it is at offsets from its own start in the generated code, and at those of the source when it was made: its places
 * in the generated code and in the source now follow from where it is placed (`PlacedCode`).
 */
export interface RenderedCode {
	/** The text, with one char for each of the `children`. */
	readonly text: string;
	/** The length of the text with that of the children. */
	readonly length: number;
	/** The mappings of the code between the children, at offsets of `text`, in order. */
	readonly mappings: readonly SpanMapping[];
	/** Where the mappings start that fill what the others leave of a range, which none does where an empty one is. */
	readonly fills: ReadonlySet<number>;
	/** The diagnostic directives of the code between the children, at offsets of `text`. */
	readonly directives: readonly DiagnosticDirectiveMapping[];
	readonly children: readonly RenderedChild[];
}

/** Rendered code within other: where it is in the `text`, and how far its source is from where it was made. */
interface RenderedChild {
	at: number;
	code: RenderedCode;
	shift: number;
}

/** Renders `codes`, whose pieces are at offsets of `sourceText`. A range of it that no piece copies as it is has no text. */
export function renderCode(
	codes: readonly (TsPiece | PlacedCode)[],
	sourceText: string,
	languageFeatures: boolean,
): RenderedCode {
	const [first] = codes;
	if (codes.length === 1 && first instanceof PlacedCode && !first.shift) {
		return first.code;
	}
	let text = '';
	let length = 0;
	let hasMappings = false;
	let hasDirectives = false;
	const children: RenderedChild[] = [];
	let source: CodeSource | undefined;
	/** The source with its content, which that of a block computes at each read. */
	let readSource = { content: '' };
	for (const code of codes) {
		if (code instanceof PlacedCode) {
			children.push({ at: text.length, code: code.code, shift: code.shift });
			length += code.code.length - childChar.length;
			text += childChar;
		}
		else {
			if (typeof code === 'string') {
				text += code;
				continue;
			}
			hasMappings = true;
			hasDirectives ||= !!code.data && 'start' in code.data && Array.isArray(code.data.start);
			const { start, end, text: written } = code;
			if (code.source !== source) {
				({ source } = code);
				readSource = { content: source.content };
			}
			text += rewritePieceText({ source: readSource, start, end, text: written });
		}
	}
	length += text.length;
	// a string of its own: the text of one piece can be a part of the source, which would keep all of it
	text = (text + childChar).slice(0, text.length);
	if (!hasMappings) {
		return { text, length, mappings: [], fills: noFills, directives: [], children };
	}
	const pieces = children.length
		? codes.map(code => code instanceof PlacedCode ? childChar : code)
		: codes as readonly TsPiece[];
	const { mappings, fills } = selectMappings(buildMappings(pieces), text, sourceText, languageFeatures);
	return {
		text,
		length,
		mappings,
		fills: fills.size ? fills : noFills,
		directives: hasDirectives ? collectDiagnosticDirectives(pieces) : [],
		children,
	};
}

/** The whole text of `code`, and all of its mappings and diagnostic directives at the offsets of the text and the source. */
export function placeCode(code: RenderedCode) {
	const texts: string[] = [];
	const mappings: SpanMapping[] = [];
	const directives: DiagnosticDirectiveMapping[] = [];
	place(code, 0, 0);
	return { text: texts.join(''), mappings, directives };

	/** `start`: where `code` starts in the generated code; `shift`: how far its source is from where it was made. */
	function place(code: RenderedCode, start: number, shift: number) {
		const { children } = code;
		/** Where the generated code has the offset 0 of the text, as the next char is placed. */
		let textStart = start;
		let textOffset = 0;
		let mapping = 0;
		const placeMappings = (end: number) => {
			for (; mapping < code.mappings.length && code.mappings[mapping]![0] <= end; mapping++) {
				addMapping(code.mappings[mapping]!, textStart, shift, code.fills);
			}
		};
		for (const { at, code: child, shift: childShift } of children) {
			texts.push(code.text.slice(textOffset, at));
			placeMappings(at);
			const last = code.mappings[mapping - 1];
			if (last && last[0] + last[1] > at) {
				throw new Error(`Generated code of its own is within the mapping of the code around it.`);
			}
			place(child, textStart + at, shift + childShift);
			textStart += child.length - childChar.length;
			textOffset = at + childChar.length;
		}
		texts.push(code.text.slice(textOffset));
		placeMappings(Infinity);

		const toGenerated = (offset: number) => {
			let generated = start + offset;
			for (const { at, code: child } of children) {
				if (at >= offset) {
					break;
				}
				generated += child.length - childChar.length;
			}
			return generated;
		};
		for (const [sourceStart, sourceLength, from, end, policy] of code.directives) {
			directives.push([sourceStart + shift, sourceLength, toGenerated(from), toGenerated(end), policy]);
		}
	}

	/** Adds a mapping after the others, in the order that `selectMappings` has where codes with empty mappings meet. */
	function addMapping(mapping: SpanMapping, textStart: number, shift: number, fills: ReadonlySet<number>) {
		const [from, length, sourceStart, sourceLength, kind, features] = mapping;
		const start = from + textStart;
		let index = mappings.length;
		if (index && mappings[index - 1]![0] === start) {
			if (fills.has(from)) {
				return;
			}
			while (index && mappings[index - 1]![0] === start && compareAtSameStart(mapping, mappings[index - 1]!) < 0) {
				index--;
			}
		}
		const placed: SpanMapping = textStart || shift
			? [start, length, sourceStart + shift, sourceLength, kind, features]
			: mapping;
		if (index === mappings.length) {
			mappings.push(placed);
		}
		else {
			mappings.splice(index, 0, placed);
		}
	}
}

function compareAtSameStart(left: SpanMapping, right: SpanMapping) {
	return left[4] - right[4] || left[1] - right[1];
}
