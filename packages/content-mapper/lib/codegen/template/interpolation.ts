import { createSourceRewrite, type Piece, type RewriteOrigin, type Source } from 'muggle-string';
import { completionFeatures } from '../../mappings/features.js';
import { SpanMapFeature, SpanMapKind } from '../../protocol.js';
import { DecodedOffsets } from '../../template/characterReferences.js';
import type { TemplateReference } from '../../template/templateScope.js';
import type { CodeSource, IRBlock, VueCodeMarker, VueCompilerOptions } from '../../types.js';
import { names } from '../names.js';
import { Boundary, mapped, type MappedPiece, type TsCode, type TsCodeData, type TsPiece } from '../tsCode.js';
import { asType, getRefBrandArgument, isTsLang } from '../writers/index.js';
import type { TemplateCodegenContext } from './context.js';

/**
 * The code of the expression `code` at `start` of `block`: a rewrite of `code` that replaces its references with their
 * accesses. The ranges of `omit` (offsets in `code`, sorted and disjoint) generate no code; the references inside them
 * are skipped. The code out of references in the ranges of `noRename` (sorted and disjoint too) takes no rename.
 *
 * `code` is the expression as the template compiler reads it, the source text with its character references decoded:
 * a decoded reference maps to the reference as a whole, the code around it to its own place.
 */
export function* generateInterpolation(
	options: IdentifierOptions,
	ctx: TemplateCodegenContext,
	block: IRBlock,
	features: VueCodeMarker,
	code: string,
	start: number,
	prefix: string = '',
	suffix: string = '',
	omit: readonly (readonly [start: number, end: number])[] = [],
	noRename: readonly (readonly [start: number, end: number])[] = [],
): Generator<TsPiece> {
	if (prefix) {
		yield prefix;
	}

	const memberFeatures: VueCodeMarker = { features: features.features & completionFeatures };
	const featuresWithoutCompletion: VueCodeMarker = {
		...features,
		features: features.features & ~completionFeatures,
	};

	const { references, hasError, repair, missingNames } = ctx.getExpression(block, start, code);
	const offsets = new DecodedOffsets(block.content, start, code);
	const toSource = (offset: number) => offsets.toSource(offset);
	/** The code from `from` to `end`, mapped by `data`. */
	const mapCode = <Data extends TsCodeData>(from: number, end: number, data: Data) =>
		mapDecoded(offsets, code, block, from, end, data);
	const expression = { content: code };
	const rewrite = createSourceRewrite<Source, { data: TsCodeData }>(expression);
	for (const [omitStart, omitEnd] of omit) {
		rewrite.replace(omitStart, omitEnd, '');
	}
	// the code that TypeScript does not take into the expression is not written
	if (repair && repair.end < code.length) {
		rewrite.replace(repair.end, code.length, '');
	}

	const isOmitted = (offset: number) => omit.some(([omitStart, omitEnd]) => omitStart <= offset && offset < omitEnd);
	/** Whether a name typed at `offset` would be in code that is not written: with a char around it, all of them omitted. */
	const isInOmitted = (offset: number) => {
		const hasBefore = offset > 0 && offset <= code.length;
		const hasAfter = offset >= 0 && offset < code.length;
		return (hasBefore || hasAfter) && (!hasBefore || isOmitted(offset - 1)) && (!hasAfter || isOmitted(offset));
	};
	for (const reference of references) {
		const { name, offset, end, isShorthand, local, member } = reference;
		// the blanks of a reference with no name end where the next token starts, which may be omitted
		const omitted = name ? isOmitted(offset) : isInOmitted(offset) || isInOmitted(end);
		if (member && !omitted) {
			ctx.setMemberFeatures(block, toSource(offset), memberFeatures);
		}
		// the code is as written where a statement, an argument or an array element may go on
		if (local && (!member || !name)) {
			continue;
		}
		if (omitted) {
			if (name) {
				rewrite.replace(offset, end, '');
			}
			continue;
		}

		const identifierFeatures = member ? featuresWithoutCompletion : features;
		// the code before the name, the trivia before a missing name, stays where the code of the expression has it:
		// TypeScript reports the missing name at the next token, where its empty name maps
		const nameStart = end - name.length;
		// a missing name and the blanks before it have nothing to show or go to, only the completion of the name being
		// typed, which its member in the block scope gives first
		const nameCodes = [
			...mapCode(offset, nameStart, memberFeatures),
			...mapCode(nameStart, end, name ? identifierFeatures : memberFeatures),
		];
		if (!name) {
			const nameCode = mapped(``, block, toSource(nameStart), memberFeatures);
			ctx.missingNames.set(nameCode, [0]);
			nameCodes.push(nameCode);
		}
		if (local || (isShorthand && options.setupConsts.has(name))) {
			replaceReference(offset, end, nameCodes);
			continue;
		}
		const marker = isShorthand ? { ...identifierFeatures, kind: SpanMapKind.Atom } : identifierFeatures;

		const codes: TsPiece[] = isShorthand ? [accessEdge, ...mapCode(offset, end, marker), `: `] : [];
		codes.push(...generateIdentifier(
			options,
			ctx,
			isShorthand ? mapCode(offset, end, marker) : nameCodes,
			reference,
			block,
			toSource(offset),
			toSource(end),
		));
		replaceReference(offset, end, codes);
	}
	const pieces: TsPiece[] = [];
	const sink = (piece: Piece<RewriteOrigin<Source, { data: TsCodeData }>>) => {
		if (typeof piece === 'string' || piece.source !== expression) {
			pieces.push(piece as TsPiece);
			return;
		}
		for (const kept of mapCode(piece.start, piece.end, piece.data as VueCodeMarker)) {
			// a name missing after the code of the piece, like the name of a member after its `.`
			const keptStart = offsets.toCode(kept.start);
			const keptEnd = keptStart + kept.text.length;
			const missing = missingNames?.filter(offset => keptStart < offset && offset <= keptEnd);
			if (missing?.length) {
				ctx.missingNames.set(kept, missing.map(offset => offset - keptStart));
			}
			pieces.push(kept);
		}
	};
	// the kept code renders by views, which give the features of its ranges
	const noRenameFeatures: VueCodeMarker = { ...features, features: features.features & ~SpanMapFeature.Rename };
	let viewEnd = 0;
	const renderUntil = (end: number, data: VueCodeMarker) => {
		end = Math.min(end, code.length);
		// an empty expression renders its inserts too
		if (viewEnd < end || !code.length) {
			rewrite.render(viewEnd, end, sink, { data });
			viewEnd = end;
		}
	};
	for (const [rangeStart, rangeEnd] of noRename) {
		renderUntil(rangeStart, features);
		renderUntil(rangeEnd, noRenameFeatures);
	}
	renderUntil(code.length, features);
	yield* pieces;

	if (repair) {
		// what closes the code maps to its end with the suffix, as a whole: TypeScript reports a name missing at the end at
		// its first char, which is a token then
		const end = toSource(code.length);
		const text = repair.closers.map(closer => closer === `:` ? `: (${asType(`never`, options.scriptLang)})` : closer)
			.join(``) + suffix;
		if (text) {
			yield { source: block, start: end, end, data: { features: 0 }, text };
		}
		// the syntax error, from a statement of its own: a segment of its own, as no segment may start where the empty
		// name of a missing reference does
		if (repair.report) {
			const { text, errorOffset, at } = repair.report;
			ctx.syntaxReports.push(
				text.slice(0, errorOffset),
				{ source: block, start: toSource(at), end: toSource(at), data: { features: 0 }, text: text.slice(errorOffset) },
				`\n`,
			);
		}
	}
	else if (hasError) {
		// TypeScript reports what an expression that does not parse misses at the code after it, which the expression
		// may also take as its own, like `foo(` the `)` of the suffix: that code maps to the end of the expression.
		const end = toSource(code.length);
		if (suffix) {
			yield { source: block, start: end, end, data: { features: 0 }, text: suffix };
		}
	}
	else if (suffix) {
		yield suffix;
	}

	/**
	 * Replaces the reference at `from`..`to` with `codes`. A reference of no char, which a parse error gives, maybe
	 * past the end of `code`, inserts them.
	 */
	function replaceReference(from: number, to: number, codes: TsPiece | TsPiece[]) {
		if (from < to) {
			rewrite.replace(from, to, codes);
		}
		else {
			rewrite.writer(0).insertBefore(Math.min(from, code.length), codes);
		}
	}
}

/**
 * The code from `from` to `end` of the decoded `code` of an expression, mapped by `data`: the text between the
 * character references maps char by char, each decoded reference to the reference as a whole.
 */
function mapDecoded<Data extends TsCodeData>(
	offsets: DecodedOffsets,
	code: string,
	block: IRBlock,
	from: number,
	end: number,
	data: Data,
): MappedPiece<Data>[] {
	const pieces: MappedPiece<Data>[] = [];
	for (const reference of offsets.references) {
		if (reference.end <= from) {
			continue;
		}
		if (reference.start >= end) {
			break;
		}
		if (from < reference.start) {
			pieces.push(mapped(code.slice(from, reference.start), block, offsets.toSource(from), data));
		}
		const sourceStart = offsets.toSource(reference.start);
		pieces.push({
			source: block,
			start: sourceStart,
			end: sourceStart + reference.sourceLength,
			data,
			text: code.slice(Math.max(from, reference.start), Math.min(end, reference.end)),
		});
		from = Math.min(end, reference.end);
	}
	if (from < end) {
		pieces.push(mapped(code.slice(from, end), block, offsets.toSource(from), data));
	}
	return pieces;
}

interface IdentifierOptions {
	setupRefs: Set<string>;
	setupConsts: Set<string>;
	setupBindings: Set<string>;
	dotValueBindings: Set<string>;
	vueCompilerOptions: VueCompilerOptions;
	scriptLang: string;
}

/**
 * The code between an access and the code around it, on each side where the access does not end with the name: the
 * code around a reference maps up to the name, and the host asks at its end too, which is not next to the access then.
 * The same goes for the key of a shorthand, at which a rename that starts there would fail without a message, so that
 * the editor asks no other server.
 */
const accessEdge = ` `;

// Access strategy, in precedence order:
// - setup consts → direct reference
// - locals and globals of the template scope → direct reference (the interpolation
//   path filters these earlier; the v-bind shorthand path relies on this branch)
// - template refs → direct `.value`
// - dotValue bindings (narrowed at least once anywhere) → `.value` of the wrapper
//   that shadows the binding in the template function, at every position;
//   narrowing then works on the `.value` reference chain
// - other bindings → `__VLS_helpers.unwrap` (plain reads keep the original type)
// - otherwise → `__VLS_ctx.<name>`
export function* generateIdentifier<Code extends TsCode>(
	options: IdentifierOptions,
	ctx: TemplateCodegenContext,
	codes: Iterable<Code>,
	{ name, local, inTypeQuery, isNewOperand }: TemplateReference,
	source: CodeSource,
	start: number,
	end: number,
): Generator<Code | TsPiece> {
	if (options.setupConsts.has(name) || local) {
		yield* codes;
	}
	else if (options.setupRefs.has(name)) {
		yield* codes;
		yield `.`;
		const boundary = yield* Boundary.start(
			source,
			start,
			end,
			{ features: 0 },
		);
		yield `value`;
		yield boundary.end();
		yield accessEdge;
	}
	else if (options.setupBindings.has(name)) {
		if (inTypeQuery || options.dotValueBindings.has(name)) {
			// The template reads a wrapper that shadows the binding. A type query outside
			// the template function links the source to the binding without reading it;
			// the tuple keeps a `const` enum from being the type of an expression (TS2475).
			ctx.bindingReferences.push(
				...isTsLang(options.scriptLang)
					? [`void ({} as unknown as [typeof `, ...codes, `]);\n`]
					: [`void /** @type {[typeof `, ...codes, `]} */ (/** @type {unknown} */ ({}));\n`],
			);
			yield accessEdge;
			const boundary = yield* Boundary.start(source, start, end, { features: 0 });
			yield `${name}.value`;
			yield boundary.end();
			yield accessEdge;
		}
		else {
			// `new __VLS_helpers.unwrap(Foo)()` parses as `new (__VLS_helpers.unwrap(Foo)())`,
			// whose target lacks a construct signature; keep the operand parenthesized.
			yield accessEdge;
			if (isNewOperand) {
				yield `(`;
			}
			// A diagnostic on the whole call, e.g. as an argument of a wrong type,
			// starts at `__VLS_helpers.unwrap`; map it to the binding.
			const boundary = yield* Boundary.start(
				source,
				start,
				end,
				{ features: 0 },
			);
			yield `${names.unwrap}(`;
			yield* codes;
			yield `, ${getRefBrandArgument(options.vueCompilerOptions, options.scriptLang)})[0]`;
			yield boundary.end();
			if (isNewOperand) {
				yield `)`;
			}
			yield accessEdge;
		}
	}
	else {
		// #1205, #1264
		yield accessEdge;
		const boundary = yield* Boundary.start(
			source,
			start,
			end,
			{ features: 0 },
		);
		if (ctx.dollarVars.has(name)) {
			yield names.dollars;
		}
		else {
			yield names.ctx;
		}
		yield `.`;
		yield* codes;
		yield boundary.end();
	}
}
