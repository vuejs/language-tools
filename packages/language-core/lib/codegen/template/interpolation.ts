import { type EventName, getStringEventNames } from '../../parsers/eventNames';
import type { Code, IRBlock, VueCodeInformation, VueCompilerOptions } from '../../types';
import { getStartEnd } from '../../utils/shared';
import { codeFeatures } from '../codeFeatures';
import { names } from '../names';
import { endOfLine, getRefBrandArgument, getTypeScriptAST, identifierRE, isTsLang } from '../utils';
import { Boundary } from '../utils/boundary';
import { useDecodedText } from '../utils/decodedText';
import { type EventString, generateWithEventStrings, getEventKey, getEventString } from '../utils/eventNames';
import { forEachDeclarations, shouldIdentifierSkipped } from './bindingReferences';
import type { TemplateCodegenContext } from './context';

/**
 * The code of the expression `code` at `start` of `block`. The ranges of `omit` (offsets in `code`, sorted and
 * disjoint) generate no code; the references inside them are skipped.
 *
 * `code` is the expression as the template compiler reads it, with the character references of the source
 * decoded (`useDecodedText`).
 */
export function* generateInterpolation(
	options: InterpolationOptions,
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
	const eventStrings: EventString[] = [];
	const codes = [
		...generateInterpolationWorker(
			options,
			ctx,
			block,
			features,
			code,
			start,
			prefix,
			suffix,
			inNarrowing,
			omit,
			eventStrings,
		),
	];
	yield* generateWithEventStrings(codes, block.name, eventStrings);
}

function* generateInterpolationWorker(
	options: InterpolationOptions,
	ctx: TemplateCodegenContext,
	block: IRBlock,
	features: VueCodeInformation,
	code: string,
	start: number,
	prefix: string,
	suffix: string,
	inNarrowing: boolean,
	omit: readonly (readonly [start: number, end: number])[],
	/** Takes the names of the events that the expression emits. */
	eventStrings: EventString[],
): Generator<Code> {
	if (prefix === `(`) {
		prefix = getOpeningParenthesis(options.typescript, block, code);
	}
	if (prefix) {
		yield prefix;
	}

	// an empty expression still maps to its place, where the first character is typed
	if (!code) {
		yield ['', block.name, start, features];
	}

	const { generateText, toSource } = useDecodedText(block, code, start);

	function* generateCodeUntil(from: number, end: number): Generator<Code> {
		for (const [omitStart, omitEnd] of omit) {
			if (omitEnd <= from || omitStart >= end) {
				continue;
			}
			yield* generateText(from, Math.min(omitStart, end), features);
			from = Math.max(from, omitEnd);
		}
		yield* generateText(from, end, features);
	}

	let prevEnd = 0;
	for (
		const [name, offset, end, isShorthand, isNarrowing, inTypeQuery, isNewOperand, emitted] of forEachIdentifiers(
			options.typescript,
			ctx,
			block,
			code,
			prefix,
			suffix,
			inNarrowing,
			options.emitVariables,
		)
	) {
		if (omit.some(([omitStart, omitEnd]) => omitStart <= offset && offset < omitEnd)) {
			yield* generateCodeUntil(prevEnd, offset);
			prevEnd = end;
			continue;
		}
		for (const { node, start, end } of emitted) {
			const range = { node, start: toSource(start), end: toSource(end) };
			const text = code.slice(start, end);
			// not one that is written with a character reference
			if (features.navigation && block.content.slice(range.start, range.end) === text) {
				eventStrings.push(getEventString(range, !!options.declaredEvents?.has(text)));
				const key = getEventKey(text, block.name, range.start);
				if (key) {
					ctx.eventLinks.push(key);
				}
			}
		}
		if (isShorthand) {
			yield* generateCodeUntil(prevEnd, end);
			yield `: `;
		}
		else {
			yield* generateCodeUntil(prevEnd, offset);
		}

		const codes = [
			...generateText(
				offset,
				end,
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
			toSource(end),
			isNarrowing,
			inTypeQuery,
			isNewOperand,
			code.slice(offset, end),
		);

		prevEnd = end;
	}

	yield* generateCodeUntil(prevEnd, code.length);

	if (suffix) {
		yield suffix;
	}
}

/**
 * What opens parentheses around the expression `code`. TypeScript reads `(a ? : b)`, a conditional whose value is still
 * to be typed, as the parameters of an arrow function, which would declare `a`.
 */
export function getOpeningParenthesis(ts: typeof import('typescript'), block: IRBlock, code: string) {
	if (identifierRE.test(code)) {
		return `(`;
	}
	const [statement] = getTypeScriptAST(ts, block, `(${code})`).statements;
	const isParameterList = statement
		&& ts.isExpressionStatement(statement)
		&& ts.isArrowFunction(statement.expression)
		&& statement.expression.parameters.pos === 1;
	return isParameterList ? `(void 0, ` : `(`;
}

interface InterpolationOptions extends IdentifierOptions {
	typescript: typeof import('typescript');
	/** The variables that emit the events of `defineEmits`. */
	emitVariables?: Set<string>;
	/** The names of the events that `defineEmits` declares in place. */
	declaredEvents?: Set<string>;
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
	sourceName = name,
): Generator<Code> {
	if (options.setupConsts.has(name) || shouldIdentifierSkipped(ctx, name)) {
		ctx.readVariable(name);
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
		ctx.accessVariable(source, name, start, inTypeQuery || isNarrowing, sourceName);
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
			ctx.accessVariable(source, name, start, false, sourceName);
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
	emitVariables: Set<string> | undefined,
): Generator<IdentifierAccess> {
	if (identifierRE.test(code) && !shouldIdentifierSkipped(ctx, code)) {
		yield [code, 0, code.length, false, inNarrowing, false, false, []];
		return;
	}

	const scope = ctx.scope();
	const ast = getTypeScriptAST(ts, block, prefix + code + suffix);
	for (
		const { id, isShorthand, isNarrowing, skipped, inTypeQuery, isNewOperand, call } of forEachDeclarations(
			ts,
			ast,
			ast,
			ctx,
			scope,
			inNarrowing,
		)
	) {
		if (skipped) {
			ctx.readVariable(ts.idText(id));
			continue;
		}
		yield [
			ts.idText(id),
			getStartEnd(ts, id, ast).start - prefix.length,
			id.end - prefix.length,
			isShorthand,
			isNarrowing,
			inTypeQuery,
			isNewOperand,
			call && emitVariables?.has(ts.idText(id))
				? [...getStringEventNames(ts, call.arguments[0], ast)].map(name => ({
					...name,
					start: name.start - prefix.length,
					end: name.end - prefix.length,
				}))
				: [],
		];
	}
	scope.end();
}

type IdentifierAccess = [
	name: string,
	offset: number,
	end: number,
	isShorthand: boolean,
	isNarrowing: boolean,
	inTypeQuery: boolean,
	isNewOperand: boolean,
	/** The names of the events that a call of it emits. */
	emitted: EventName[],
];
