import { createSourceRewrite, type Piece, type RewriteOrigin, type Source } from 'muggle-string';
import { completionFeatures, placeFeatures } from '../../mappings/features.js';
import { SpanMapFeature, SpanMapKind } from '../../protocol.js';
import { type EventName, getEventKey } from '../../script/eventNames.js';
import { DecodedOffsets, mapDecoded } from '../../template/characterReferences.js';
import { notParameters } from '../../template/expressionRepair.js';
import type { TemplateReference } from '../../template/templateScope.js';
import type { PieceSource, VueCodeMarker, VueCompilerOptions } from '../../types.js';
import { names } from '../names.js';
import { Boundary, mapped, mappedRange, type TsCode, type TsCodeData, type TsPiece } from '../tsCode.js';
import { type FeatureRange, generateEventKey, generateEventLink, getEventRange } from '../writers/eventNames.js';
import { asType, getRefBrandArgument, isTsLang } from '../writers/index.js';
import type { TemplateCodegenContext } from './context.js';

/**
 * The code of the expression `code` at `start` of `block`: a rewrite of `code` that replaces its references with their
 * accesses. The ranges of `omit` (offsets in `code`, sorted and disjoint) generate no code; the references inside them
 * are skipped. The code out of references has fewer features in `featureRanges` (offsets in `code`).
 *
 * `code` is the expression as the template compiler reads it, the source text with its character references decoded:
 * a decoded reference maps to the reference as a whole, the code around it to its own place.
 */
export function* generateInterpolation(
	options: IdentifierOptions,
	ctx: TemplateCodegenContext,
	block: PieceSource,
	features: VueCodeMarker,
	code: string,
	start: number,
	prefix: string = '',
	suffix: string = '',
	omit: readonly (readonly [start: number, end: number])[] = [],
	featureRanges: readonly FeatureRange[] = [],
): Generator<TsPiece> {
	const memberFeatures: VueCodeMarker = { features: features.features & completionFeatures };
	const featuresWithoutCompletion: VueCodeMarker = {
		...features,
		features: features.features & ~completionFeatures,
	};

	const { runs, references, hasError, repair, missingNames, readsAsParameters } = ctx.getExpression(
		block,
		start,
		code,
	);
	if (prefix) {
		yield readsAsParameters && prefix.endsWith('(') ? prefix + notParameters : prefix;
	}
	const offsets = new DecodedOffsets(runs!, start);
	const toSource = (offset: number) => offsets.toSource(offset);
	/** The code from `from` to `end`, mapped by `data`. */
	const mapCode = (from: number, end: number, data: VueCodeMarker) => mapDecoded(offsets, code, block, from, end, data);
	const expression = { content: code };
	const rewrite = createSourceRewrite<Source, { data: TsCodeData }>(expression);
	for (const [omitStart, omitEnd] of omit) {
		rewrite.replace(omitStart, omitEnd, '');
	}
	// the code that TypeScript does not take into the expression is not written
	if (repair && repair.end < code.length) {
		rewrite.replace(repair.end, code.length, '');
	}

	const removedFeatures = [...featureRanges];
	for (const reference of references) {
		const { name, offset, end, isShorthand, local, member, eventNames } = reference;
		const omitted = omit.some(([omitStart, omitEnd]) => omitStart <= offset && offset < omitEnd);
		if (member && !omitted) {
			ctx.setMemberFeatures(block, toSource(offset), isShorthand ? { ...memberFeatures, isShorthand } : memberFeatures);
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

		if (!local && eventNames && options.emitVariables?.has(name) && features.features & SpanMapFeature.Rename) {
			eventNames.forEach(linkEvent);
		}
		const identifierFeatures = member ? featuresWithoutCompletion : features;
		// the code before the name, the trivia before a missing name, stays where the code of the expression has it:
		// TypeScript reports the missing name at the next token, where its empty name maps
		const nameStart = name ? offset : end;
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
	// with the chars that share its offsets
	const noCompletion = references
		.filter(({ isObjectKey }) => isObjectKey)
		.map(({ offset, end }) => [offset - 1, end + 1] as const)
		.sort((a, b) => a[0] - b[0]);
	// the kept code renders by views, which give the features of its ranges
	let viewEnd = 0;
	const renderView = (end: number, removed: number) => {
		// an empty expression renders its inserts too
		if (viewEnd < end || !code.length) {
			rewrite.render(viewEnd, end, sink, { data: { ...features, features: features.features & ~removed } });
			viewEnd = end;
		}
	};
	const renderUntil = (end: number, removed: number) => {
		end = Math.min(end, code.length);
		for (const [keyStart, keyEnd] of noCompletion) {
			renderView(Math.min(keyStart, end), removed);
			renderView(Math.min(keyEnd, end), removed | completionFeatures);
		}
		renderView(end, removed);
	};
	for (const { start, end, removed } of removedFeatures.sort((a, b) => a.start - b.start)) {
		renderUntil(start, 0);
		renderUntil(end, removed);
	}
	renderUntil(code.length, 0);
	yield* pieces;

	if (repair) {
		// what closes the code maps to its end with the suffix, as a whole: TypeScript reports a name missing at the end at
		// its first char, which is a token then
		const end = toSource(code.length);
		const text = repair.closers.map(closer => closer === `:` ? `: (${asType(`never`, options.scriptLang)})` : closer)
			.join(``) + suffix;
		if (text) {
			yield mappedRange(text, block, end, end, { features: 0 });
		}
		// the syntax error, from a statement of its own: a segment of its own, as no segment may start where the empty
		// name of a missing reference does
		if (repair.report) {
			const { text, errorOffset, at } = repair.report;
			ctx.syntaxReports.push(
				text.slice(0, errorOffset),
				mappedRange(text.slice(errorOffset), block, toSource(at), toSource(at), { features: 0 }),
				`\n`,
			);
		}
	}
	else if (hasError) {
		// TypeScript reports what an expression that does not parse misses at the code after it, which the expression
		// may also take as its own, like `foo(` the `)` of the suffix: that code maps to the end of the expression.
		const end = toSource(code.length);
		if (suffix) {
			yield mappedRange(suffix, block, end, end, { features: 0 });
		}
	}
	else if (suffix) {
		yield suffix;
	}

	/** Leads from the name of an event that the code emits to its declaration. */
	function linkEvent(name: EventName) {
		const key = getEventKey(name.text);
		removedFeatures.push(getEventRange(name, key !== undefined && !!options.declaredEventKeys?.has(key)));
		if (key !== undefined) {
			const start = toSource(name.start);
			const end = toSource(name.end);
			// a character reference is longer than what it stands for
			const isAsWritten = end - start === name.end - name.start;
			ctx.bindingReferences.push(...generateEventLink(
				generateEventKey(
					key,
					{ ...name, start, end },
					block,
					isAsWritten ? code.slice(name.start, name.end) : undefined,
				),
			));
		}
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

interface IdentifierOptions {
	setupRefs: ReadonlySet<string>;
	setupConsts: ReadonlySet<string>;
	setupBindings: ReadonlySet<string>;
	dotValueBindings: ReadonlySet<string>;
	dollarVars: ReadonlySet<string>;
	vueCompilerOptions: VueCompilerOptions;
	scriptLang: string;
	emitVariables?: ReadonlySet<string>;
	declaredEventKeys?: ReadonlySet<string>;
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
	source: PieceSource,
	start: number,
	end: number,
): Generator<Code | TsPiece> {
	if (options.setupConsts.has(name) || local) {
		yield* codes;
		return;
	}
	if (options.setupRefs.has(name)) {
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
		return;
	}
	const { rest: nameCodes, taken: placeData } = takeFeatures(codes, placeFeatures);
	/** The code that the access starts with, which is at the place of the expression. */
	const atPlace = (text: string) => placeData ? mappedRange(text, source, start, end, placeData) : text;
	if (options.setupBindings.has(name)) {
		if (inTypeQuery || options.dotValueBindings.has(name)) {
			// The template reads a wrapper that shadows the binding. A type query outside
			// the template function links the source to the binding without reading it;
			// the tuple keeps a `const` enum from being the type of an expression (TS2475).
			const isTs = isTsLang(options.scriptLang);
			// TypeScript gives no semantic token in a JSDoc: in JavaScript, the name of the read has it
			const { rest: linkCodes, taken: token } = takeFeatures(nameCodes, isTs ? 0 : SpanMapFeature.SemanticTokens);
			ctx.bindingReferences.push(
				...isTs
					? [`void ({} as unknown as [typeof `, ...linkCodes, `]);\n`]
					: [`void /** @type {[typeof `, ...linkCodes, `]} */ (/** @type {unknown} */ ({}));\n`],
			);
			yield accessEdge;
			const boundary = yield* Boundary.start(source, start, end, { features: 0 });
			if (token) {
				yield mappedRange(name, source, start, end, { features: token.features | (placeData?.features ?? 0) });
				yield `.value`;
			}
			else {
				yield atPlace(`${name}.value`);
			}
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
			yield atPlace(names.unwrap);
			yield `(`;
			yield* nameCodes;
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
		yield atPlace(`${options.dollarVars.has(name) ? names.dollars : names.ctx}.`);
		yield* nameCodes;
		yield boundary.end();
	}
}

/**
 * `codes` without `features`, and the data of those of them that they had, for the code that gives them instead. A piece
 * that has none is the same one: a missing name is known by its piece (`missingNames`).
 */
function takeFeatures<Code extends TsCode>(codes: Iterable<Code>, features: number) {
	let found = 0;
	const rest = [...codes].map(code => {
		if (typeof code !== 'object' || !('data' in code) || !code.data || !('features' in code.data)) {
			return code;
		}
		const taken = code.data.features & features;
		if (!taken) {
			return code;
		}
		found |= taken;
		return { ...code, data: { ...code.data, features: code.data.features & ~taken } };
	});
	return { rest, taken: found ? { features: found } : undefined };
}
