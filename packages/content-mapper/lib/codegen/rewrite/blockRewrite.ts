import {
	createSourceRewrite,
	type Piece,
	type RewriteCode,
	type RewriteCutOptions,
	type RewriteOrigin,
	type RewriteSlice,
	type RewriteWriter,
} from 'muggle-string';
import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import {
	completionFeatures,
	navigationFeatures,
	scriptBlockFeatures,
	scriptFeatures,
} from '../../mappings/features.js';
import type { IR, IRBlock, IRScript, IRScriptSetup } from '../../types.js';
import { getStartEnd } from '../../typescript/nodes.js';
import type { TsCode, TsCodeData } from '../tsCode.js';
import { generateTerminator, newLine } from '../writers/index.js';

export type ScriptBlock = IRScript | IRScriptSetup;

/** The fields of the kept pieces of a script block. */
type BlockData = { data: TsCodeData };

export type BlockSlice = RewriteSlice<IRBlock, BlockData>;

export type BlockCode = RewriteCode<IRBlock, BlockData>;

export type BlockPiece = Piece<RewriteOrigin<IRBlock, BlockData>>;

/** The writer of a script block: edits at offsets of its content, and cuts of nodes of its AST. */
export interface BlockWriter {
	insertBefore(offset: number, code: BlockCode): void;
	insertAfter(offset: number, code: BlockCode): void;
	replace(start: number, end: number, code: BlockCode): void;
	/**
	 * The text of `node`, a node inside the AST of the block, from its start without trivia to its end, with the edits
	 * of all writers in it; it renders wherever the slice is placed, and `placeholder` takes its place.
	 */
	cut(node: ts.Node, options: RewriteCutOptions<IRBlock, BlockData>): BlockSlice;
}

/** A rewrite of a script block, which is itself the writer of the outermost rank. */
export interface BlockRewrite extends BlockWriter {
	/** The writer of `rank`, which sits inside the rewrite. */
	writer(rank: number): BlockWriter;
	/**
	 * The code of the text at `start`..`end`, with the edits in it, but for the text of the slices cut from it. `terminate`
	 * adds the terminator of a truncated copy of the block (#3632). With `lineEnd`, the code that follows is generated: it
	 * starts on a new line where the text ends its line of the block without a line break (#6346), and TypeScript can
	 * write below the statements of the text (`addEnds`). A caller that ends the statement of the text itself passes
	 * `false`.
	 */
	render(start: number, end: number, terminate?: boolean, lineEnd?: boolean): TsCode[];
	/** `cut` of the text at `start`..`end`. */
	cutRange(start: number, end: number, options: RewriteCutOptions<IRBlock, BlockData>): BlockSlice;
	/** The code of `slice`, which the rewrite cut, placed in the generated code by itself: generated code follows it. */
	renderSlice(slice: BlockSlice, terminate?: boolean): TsCode[];
	/** The slices that the writers cut and that have not rendered, which is an error once the code is generated. */
	unrendered(): BlockSlice[];
}

/**
 * An empty copy of the start of `block`, before its copies, so that an edit of the generated code there (e.g. an auto
 * import) maps back into the block even when it renders no source chars.
 *
 * TypeScript places an import at the top of the file at the first verbatim piece that has chars. When the script has
 * none, that would be one of the template, in whose code the import would land. So the anchor of the block that takes the
 * imports has the char before which they go, in a comment: the `<` of the end tag of the block, or the first char of the
 * file when there is no block to write in.
 */
export function* generateBlockAnchor(ir: IR, block: ScriptBlock): Generator<TsCode> {
	const hasEndTag = !!block.element && ir.content.startsWith('</', block.offset + block.content.length);
	// nothing can be typed in an empty block without an end tag, like a self-closing one
	const isWritable = !!block.content || hasEndTag;
	if (isWritable && !/^\s/.test(block.content)) {
		// TypeScript writes the first import of a file into the first piece that ends behind the header of the file
		// (`InsertAtTopOfFile` in tsc/internal/ls/change/tracker.go), and the anchor would end at the header.
		yield newLine;
	}
	// TypeScript asks the first piece about the name at a place, and a name can start here: only its copy has it
	yield { source: block, start: 0, end: 0, data: { features: isWritable ? completionFeatures : navigationFeatures } };
	if (ir.script?.content || ir.scriptSetup?.content || block !== (ir.scriptSetup ?? ir.script)) {
		return;
	}
	const start = hasEndTag ? block.offset : 0;
	const char = ir.content.codePointAt(start);
	if (char !== undefined) {
		yield `/* `;
		yield { source: ir, start, end: start + String.fromCodePoint(char).length, data: { features: 0 } };
		yield ` */${newLine}`;
	}
}

/**
 * An empty copy of `block` at `offset`, which makes the end of the code before it that place of the block, where TypeScript
 * completes and writes: it takes the end of a piece for a place of the block only where another piece starts. No code of
 * the user may start right behind it, as TypeScript reads the first piece at a place for all that starts there.
 */
export function createPlace(block: ScriptBlock, offset: number): BlockPiece {
	return { source: block, start: offset, end: offset, data: { features: completionFeatures } };
}

/** A rewrite of the content of `block`. */
export function createBlockRewrite(block: ScriptBlock): BlockRewrite {
	const rewrite = createSourceRewrite<IRBlock, BlockData>(block);
	const createWriter = (writer: RewriteWriter<IRBlock, BlockData>): BlockWriter => ({
		insertBefore: (offset, code) => writer.insertBefore(offset, code),
		insertAfter: (offset, code) => writer.insertAfter(offset, code),
		replace: (start, end, code) => writer.replace(start, end, code),
		cut(node, options) {
			const { start, end } = getStartEnd(node, block.ast);
			return rewrite.cut(start, end, options);
		},
	});
	return {
		...createWriter(rewrite),
		writer: rank => createWriter(rewrite.writer(rank)),
		render(start, end, terminate = true, lineEnd = true) {
			const codes = collect(
				block,
				terminate,
				sink => rewrite.render(start, end, sink, { data: { features: scriptBlockFeatures } }),
			);
			return lineEnd ? [...addEnds(block, codes, false), ...generateLineEnd(block, start, end)] : codes;
		},
		cutRange: (start, end, options) => rewrite.cut(start, end, options),
		renderSlice: (slice, terminate = true) => [
			...addEnds(block, collect(block, terminate, sink => slice.render(sink)), true),
		],
		unrendered: () => rewrite.unrendered(),
	};
}

function collect(
	block: ScriptBlock,
	terminate: boolean,
	render: (sink: (piece: Piece<RewriteOrigin<IRBlock, BlockData>>) => void) => void,
) {
	const out: BlockPiece[] = [];
	render(piece => {
		out.push(piece);
		if (typeof piece === 'string' || piece.text !== undefined || piece.source !== block) {
			return;
		}
		// TypeScript offers no auto import outside of the places of the block
		const { length } = block.content;
		if (piece.end === length && piece.start < length) {
			out.push(createPlace(block, length));
		}
		if (terminate) {
			out.push(...generateTerminator(block, piece.end));
		}
	});
	return [...separateNames(block, out)];
}

const nameStartRE = /^[\w$]/;

/**
 * `pieces`, with one more blank before each generated name that follows a blank of the block, where the text of the block
 * goes on in a later piece. TypeScript takes the name behind a place for the one that is asked for, and would not come to
 * that of the user.
 */
function* separateNames(block: ScriptBlock, pieces: readonly BlockPiece[]): Generator<BlockPiece> {
	const lastStarts = new Map<number, number>();
	for (const [index, piece] of pieces.entries()) {
		if (isTextOf(block, piece)) {
			lastStarts.set(piece.start, index);
		}
	}
	for (const [index, piece] of pieces.entries()) {
		yield piece;
		const next = pieces[index + 1];
		if (
			typeof next === 'string' && nameStartRE.test(next)
			&& isTextOf(block, piece) && /\s/.test(block.content[piece.end - 1]!)
			&& lastStarts.get(piece.end)! > index
		) {
			yield ` `;
		}
	}
}

/** Whether `piece` is a copy of text of `block`. */
function isTextOf(block: ScriptBlock, piece: BlockPiece): piece is Exclude<BlockPiece, string> {
	return typeof piece !== 'string' && piece.text === undefined && piece.source === block && piece.start < piece.end;
}

const lineBreakRE = /[\r\n]/;
const lineStartRE = /(?:^|[\r\n])[ \t]*$/;

/**
 * `pieces`, with the end of each copy of `block` that has generated code behind it as a place of the block. Without it,
 * TypeScript offers no auto import at the end of the copy, and drops an edit there, such as the import that it writes at the
 * start of the line below another one.
 *
 * Without `isCut`, the block goes on behind the last piece, and may lack the separator there, which is reported at the end of
 * that piece (#5071): it is a place only at the start of a line.
 */
function* addEnds(block: ScriptBlock, pieces: readonly BlockPiece[], isCut: boolean): Generator<BlockPiece> {
	for (const [index, piece] of pieces.entries()) {
		yield piece;
		if (!isTextOf(block, piece)) {
			continue;
		}
		const next = pieces[index + 1];
		if (
			next === undefined
				? isCut || lineStartRE.test(block.content.slice(piece.start, piece.end))
				: typeof next === 'string'
		) {
			yield createPlace(block, piece.end);
		}
	}
}

/**
 * The line break after the copy of `start`..`end` of `block`, if the text there is the last of its line and has no
 * line break of its own: it ends the block, or what follows it in the block is on a later line and is not part of the
 * copy. Without it the generated code after the copy joins the last statement, or a `//` comment, of the user. More
 * text on the same line gets none, as that would hide a missing separator between the two (#5071).
 *
 * The position after the line break maps to the end of the text, as TypeScript extends the edit of a statement
 * through its line break.
 */
function* generateLineEnd(block: ScriptBlock, start: number, end: number): Generator<TsCode> {
	const before = block.content.slice(start, end);
	const text = before.trimEnd();
	if (!text.length || lineBreakRE.test(before.slice(text.length))) {
		return;
	}
	const after = block.content.slice(end);
	const rest = after.trimStart();
	if (rest.length && !lineBreakRE.test(after.slice(0, after.length - rest.length))) {
		return;
	}
	yield newLine;
	yield { source: block, start: end, end, data: { features: scriptFeatures } };
}
