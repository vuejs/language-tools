import type { Code, IRBlock, VueCodeInformation, VueCompilerOptions } from '../../types';
import { getNodeText, getStartEnd } from '../../utils/shared';
import { codeFeatures } from '../codeFeatures';
import { names } from '../names';
import { endOfLine, getRefBrandArgument, getTypeScriptAST, identifierRE, isTsLang } from '../utils';
import { Boundary } from '../utils/boundary';
import { forEachDeclarations, shouldIdentifierSkipped } from './bindingReferences';
import type { TemplateCodegenContext } from './context';

/**
 * The code of the expression `code` at `start` of `block`. The ranges of `omit` (offsets in `code`, sorted and
 * disjoint) generate no code; the references inside them are skipped.
 */
export function* generateInterpolation(
	options: IdentifierOptions & {
		typescript: typeof import('typescript');
	},
	ctx: TemplateCodegenContext,
	block: IRBlock,
	features: VueCodeInformation,
	code: string,
	start: number,
	prefix: string = '',
	suffix: string = '',
	inNarrowing: boolean = false,
	omit: readonly (readonly [start: number, end: number])[] = [],
): Generator<Code> {
	if (prefix) {
		yield prefix;
	}

	function* generateCodeUntil(from: number, end: number, cutEnd = false): Generator<Code> {
		yield* omitRanges(
			generateNonIdentifierCode(code.slice(from, end), block.name, start + from, features, from > 0, cutEnd),
			start,
			omit,
		);
	}

	let prevEnd = 0;
	for (
		const [name, offset, isShorthand, isNarrowing, inTypeQuery, isNewOperand] of forEachIdentifiers(
			options.typescript,
			ctx,
			block,
			code,
			prefix,
			suffix,
			inNarrowing,
		)
	) {
		if (omit.some(([omitStart, omitEnd]) => omitStart <= offset && offset < omitEnd)) {
			yield* generateCodeUntil(prevEnd, offset, true);
			prevEnd = offset + name.length;
			continue;
		}
		if (isShorthand) {
			yield* generateCodeUntil(prevEnd, offset + name.length);
			yield `: `;
		}
		else {
			yield* generateCodeUntil(prevEnd, offset, true);
		}

		const codes: Code[] = [[
			name,
			block.name,
			start + offset,
			isShorthand
				? { ...features, __shorthandExpression: 'js' as const }
				: features,
		]];

		yield* generateIdentifier(
			options,
			ctx,
			codes,
			name,
			block.name,
			start + offset,
			start + offset + name.length,
			isNarrowing,
			inTypeQuery,
			isNewOperand,
		);

		prevEnd = offset + name.length;
	}

	yield* generateCodeUntil(prevEnd, code.length);

	if (suffix) {
		yield suffix;
	}
}

/** The parts of the source `segments` of an expression at `start` out of the ranges of `omit`. */
function* omitRanges(
	segments: Iterable<Code>,
	start: number,
	omit: readonly (readonly [start: number, end: number])[],
): Generator<Code> {
	for (const segment of segments) {
		// text-less segments (such as the ends of a boundary) have nothing to cut
		if (typeof segment === 'string' || !segment[0].length) {
			yield segment;
			continue;
		}
		const [text, source, offset, data] = segment;
		const end = offset + text.length;
		let kept = offset;
		for (const [omitStart, omitEnd] of omit) {
			if (start + omitEnd <= kept || start + omitStart >= end) {
				continue;
			}
			if (kept < start + omitStart) {
				yield [text.slice(kept - offset, start + omitStart - offset), source, kept, data];
			}
			kept = start + omitEnd;
		}
		if (kept < end) {
			yield [text.slice(kept - offset), source, kept, data];
		}
	}
}

/**
 * Yield a code chunk, cutting boundary characters off as verification-only.
 *
 * Adjacent mappings share the boundary offset (closed interval), so both the
 * neighbouring token's end and this chunk's start (or vice versa) claim the same
 * source offset. Downgrading the boundary character to verification-only keeps
 * content-sensitive features (rename / navigation) from firing on the
 * neighbouring chunk.
 *
 * Completion is mapped separately as one range over the whole chunk: TypeScript's
 * replacement spans can start at the boundary character (e.g. the `.` replaced
 * by `?.foo`, or `.fo` replaced by `['foo-bar']`), and Volar only maps a span back
 * when both of its ends fall inside a single completion-enabled mapping.
 */
function* generateNonIdentifierCode(
	code: string,
	source: string,
	offset: number,
	data: VueCodeInformation,
	cutStart = true,
	cutEnd = false,
): Generator<Code> {
	if (!code.length) {
		return;
	}
	if (!cutStart && !cutEnd) {
		yield [code, source, offset, data];
		return;
	}
	const completionRange = data.completion
		? yield* Boundary.start(source, offset, offset + code.length, {
			completion: data.completion,
			__combineRange: true,
		})
		: undefined;
	const lead = cutStart ? 1 : 0;
	const trail = cutEnd ? 1 : 0;
	if (code.length <= lead + trail) {
		yield [code, source, offset, { verification: data.verification }];
	}
	else {
		if (lead) {
			yield [code.slice(0, 1), source, offset, { verification: data.verification }];
		}
		yield [code.slice(lead, code.length - trail), source, offset + lead, { ...data, completion: false }];
		if (trail) {
			yield [code.slice(code.length - 1), source, offset + code.length - 1, { verification: data.verification }];
		}
	}
	if (completionRange) {
		yield completionRange.end();
	}
}

interface IdentifierOptions {
	setupRefs: Set<string>;
	setupConsts: Set<string>;
	setupBindings: Set<string>;
	dotValueBindings: Set<string>;
	vueCompilerOptions: VueCompilerOptions;
	scriptLang: string;
}

// Access strategy, in precedence order:
// - setup consts → direct reference
// - local-scope / global names → direct reference (the interpolation path
//   filters these earlier; the v-bind shorthand path relies on this branch)
// - template refs → direct `.value`
// - dotValue bindings (narrowed at least once anywhere) → `.value` of the wrapper
//   that shadows the binding in the template function, at every position;
//   narrowing then works on the `.value` reference chain
// - other bindings → `__VLS_unwrap` (plain reads keep the original type)
// - otherwise → `__VLS_ctx.<name>`
export function* generateIdentifier(
	options: IdentifierOptions,
	ctx: TemplateCodegenContext,
	codes: Iterable<Code>,
	name: string,
	source: string,
	start: number,
	end: number,
	isNarrowing = false,
	inTypeQuery = false,
	isNewOperand = false,
): Generator<Code> {
	if (options.setupConsts.has(name) || shouldIdentifierSkipped(ctx, name)) {
		yield* codes;
	}
	else if (options.setupRefs.has(name)) {
		yield* codes;
		yield `.`;
		const boundary = yield* Boundary.start(
			source,
			start,
			end,
			codeFeatures.verification,
		);
		yield `value`;
		yield boundary.end();
	}
	else if (options.setupBindings.has(name)) {
		// First pass records narrowing accesses here; the second pass emits from dotValueBindings.
		ctx.accessVariable(source, name, start, inTypeQuery || isNarrowing);
		if (inTypeQuery || options.dotValueBindings.has(name)) {
			// The template reads a wrapper that shadows the binding. A type query outside
			// the template function links the source to the binding without reading it;
			// the tuple keeps a `const` enum from being the type of an expression (TS2475).
			// Navigation goes through the link, to the binding itself. The rest stays on the read:
			// only there are the variables of the template in scope, and only there does the
			// binding have the type the template gives it.
			const reference: Code[] = [];
			const read: Code[] = [];
			const combineToken = Symbol();
			for (const code of codes) {
				if (typeof code === 'string') {
					reference.push(code);
					read.push(code);
					continue;
				}
				const { navigation, __shorthandExpression, ...readFeatures } = code[3];
				const referenceFeatures: VueCodeInformation = { verification: code[3].verification };
				if (navigation) {
					referenceFeatures.navigation = navigation;
				}
				if (__shorthandExpression) {
					referenceFeatures.__shorthandExpression = __shorthandExpression;
				}
				if (code[3].__combineToken) {
					referenceFeatures.__combineToken = combineToken;
				}
				reference.push([code[0], code[1], code[2], ctx.resolveCodeFeatures(referenceFeatures)]);
				read.push([code[0], code[1], code[2], readFeatures]);
			}
			ctx.bindingReferences.push(
				...isTsLang(options.scriptLang)
					? [`void ({} as unknown as [typeof `, ...reference, `])${endOfLine}`]
					: [`void /** @type {[typeof `, ...reference, `]} */ (/** @type {unknown} */ ({}))${endOfLine}`],
			);
			yield* read;
			yield `.`;
			const boundary = yield* Boundary.start(
				source,
				start,
				end,
				codeFeatures.verification,
			);
			yield `value`;
			yield boundary.end();
		}
		else {
			// `new __VLS_unwrap(Foo)()` parses as `new (__VLS_unwrap(Foo)())`,
			// whose target lacks a construct signature; keep the operand parenthesized.
			if (isNewOperand) {
				yield `(`;
			}
			yield `${names.unwrap}(`;
			yield* codes;
			yield `, ${getRefBrandArgument(options.vueCompilerOptions, options.scriptLang)})[0]`;
			if (isNewOperand) {
				yield `)`;
			}
		}
	}
	else {
		// #1205, #1264
		const boundary = yield* Boundary.start(
			source,
			start,
			end,
			codeFeatures.verification,
		);
		if (ctx.dollarVars.has(name)) {
			yield names.dollars;
		}
		else {
			ctx.accessVariable(source, name, start);
			yield names.ctx;
		}
		yield `.`;
		yield* codes;
		yield boundary.end();
	}
}

function* forEachIdentifiers(
	ts: typeof import('typescript'),
	ctx: TemplateCodegenContext,
	block: IRBlock,
	code: string,
	prefix: string,
	suffix: string,
	inNarrowing: boolean,
): Generator<IdentifierAccess> {
	if (identifierRE.test(code) && !shouldIdentifierSkipped(ctx, code)) {
		yield [code, 0, false, inNarrowing, false, false];
		return;
	}

	const scope = ctx.scope();
	const ast = getTypeScriptAST(ts, block, prefix + code + suffix);
	for (
		const { id, isShorthand, isNarrowing, skipped, inTypeQuery, isNewOperand } of forEachDeclarations(
			ts,
			ast,
			ast,
			ctx,
			scope,
			inNarrowing,
		)
	) {
		if (skipped) {
			continue;
		}
		const text = getNodeText(ts, id, ast);
		yield [text, getStartEnd(ts, id, ast).start - prefix.length, isShorthand, isNarrowing, inTypeQuery, isNewOperand];
	}
	scope.end();
}

type IdentifierAccess = [
	name: string,
	offset: number,
	isShorthand: boolean,
	isNarrowing: boolean,
	inTypeQuery: boolean,
	isNewOperand: boolean,
];
