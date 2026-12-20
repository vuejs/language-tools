import { DecodingMode, EntityDecoder, htmlDecodeTree } from 'entities/decode';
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
 *
 * `code` is the expression as the template compiler reads it, with the character references of the source
 * decoded; a decoded character maps to no source, the text around it to its own place.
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

	const references = findCharacterReferences(block.content, start, code);
	const toSource = (offset: number) => start + toSourceOffset(references, offset);

	function* generateCodeUntil(from: number, end: number): Generator<Code> {
		for (const [omitStart, omitEnd] of omit) {
			if (omitEnd <= from || omitStart >= end) {
				continue;
			}
			yield* generateText(from, Math.min(omitStart, end));
			from = Math.max(from, omitEnd);
		}
		yield* generateText(from, end);
	}

	function* generateText(from: number, end: number, data = features): Generator<Code> {
		for (const reference of references) {
			if (reference.end <= from) {
				continue;
			}
			if (reference.start >= end) {
				break;
			}
			if (from < reference.start) {
				yield [code.slice(from, reference.start), block.name, toSource(from), data];
			}
			yield code.slice(Math.max(from, reference.start), Math.min(end, reference.end));
			from = reference.end;
		}
		if (from < end) {
			yield [code.slice(from, end), block.name, toSource(from), data];
		}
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
			yield* generateCodeUntil(prevEnd, offset);
			prevEnd = offset + name.length;
			continue;
		}
		if (isShorthand) {
			yield* generateCodeUntil(prevEnd, offset + name.length);
			yield `: `;
		}
		else {
			yield* generateCodeUntil(prevEnd, offset);
		}

		const codes = [
			...generateText(
				offset,
				offset + name.length,
				isShorthand
					? { ...features, __shorthandExpression: 'js' as const }
					: features,
			),
		];

		yield* generateIdentifier(
			options,
			ctx,
			codes,
			name,
			block.name,
			toSource(offset),
			toSource(offset + name.length),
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

interface CharacterReference {
	/** range of the decoded text in the code */
	start: number;
	end: number;
	/** length of the reference in the source */
	sourceLength: number;
}

/**
 * The character references of `source` from `start` that `code` has decoded. The template compiler decodes
 * them in attribute values and interpolations, so the code of an expression differs from its source text there.
 */
function findCharacterReferences(source: string, start: number, code: string): CharacterReference[] {
	if (source.startsWith(code, start)) {
		return [];
	}
	const references: CharacterReference[] = [];
	let sourceOffset = start;
	let offset = 0;
	while (offset < code.length && sourceOffset < source.length) {
		const reference = source[sourceOffset] === '&'
			? decodeCharacterReference(source, sourceOffset, code, offset)
			: undefined;
		if (reference) {
			references.push({
				start: offset,
				end: offset + reference.decoded.length,
				sourceLength: reference.length,
			});
			offset += reference.decoded.length;
			sourceOffset += reference.length;
		}
		else {
			offset++;
			sourceOffset++;
		}
	}
	return references;
}

/**
 * The character reference at `sourceOffset` if `code` has it decoded at `offset`. An attribute value keeps a
 * reference without `;` that is followed by a letter, a digit or `=`; an interpolation decodes it.
 */
function decodeCharacterReference(source: string, sourceOffset: number, code: string, offset: number) {
	for (const mode of [DecodingMode.Attribute, DecodingMode.Legacy]) {
		let decoded = '';
		const decoder = new EntityDecoder(htmlDecodeTree, codePoint => decoded += String.fromCodePoint(codePoint));
		decoder.startEntity(mode);
		let length = decoder.write(source, sourceOffset + 1);
		if (length < 0) {
			length = decoder.end();
		}
		if (length <= 0 || !code.startsWith(decoded, offset)) {
			continue;
		}
		// decoded only by an interpolation; a text that is the same in both is the kept reference
		if (mode === DecodingMode.Legacy && code.startsWith(source.slice(sourceOffset, sourceOffset + length), offset)) {
			return;
		}
		return { decoded, length };
	}
}

function toSourceOffset(references: CharacterReference[], offset: number) {
	let sourceOffset = offset;
	for (const reference of references) {
		if (reference.start >= offset) {
			break;
		}
		if (reference.end > offset) {
			// inside a reference that decodes to more than one character
			return sourceOffset - (offset - reference.start);
		}
		sourceOffset += reference.sourceLength - (reference.end - reference.start);
	}
	return sourceOffset;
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
