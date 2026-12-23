import * as CompilerDOM from '@vue/compiler-dom';
import { completionFeatures } from '../../mappings/features.js';
import { type DiagnosticDirectiveMapping, DiagnosticDirectivePolicy } from '../../protocol.js';
import {
	directiveCommentRE,
	type TemplateBlockScope,
	type TemplateBlockScopeOwner,
	type TemplateScope,
	type TemplateScopeMember,
} from '../../template/templateScope.js';
import type { IRBlock, IRTemplate, VueCodeMarker } from '../../types.js';
import { names } from '../names.js';
import { isSlice } from '../plugin.js';
import {
	Boundary,
	isSynthesizedIgnore,
	mapped,
	OpenRanges,
	synthesizedIgnore,
	type TsCode,
	type TsPiece,
} from '../tsCode.js';
import { endOfLine, generateScopeVar, isTsLang, newLine } from '../writers/index.js';

export type TemplateCodegenContext = ReturnType<typeof createTemplateCodegenContext>;

/**
 * A place in the code of the template for code that is known once the code after the place is generated, like the
 * code of the members of a block scope that goes before the code of the block. It is a handle that renders nothing:
 * the code generation gives its code to the context, which renders it in the place once all code is generated.
 */
export class CodeSlot {}

/** Code of the template as its nodes generate it: code, or a slot for code that is generated later. */
export type TemplateCode = TsCode | CodeSlot;

/** A member of a block scope, and the features that it maps with. */
type CompletionMember = [member: TemplateScopeMember, features: VueCodeMarker];

export function createTemplateCodegenContext(
	scriptLang: string,
	templateScope: TemplateScope,
	template: IRTemplate | undefined,
) {
	function getTemplate() {
		if (!template) {
			throw new Error('A directive comment is read from the template, which this codegen has none of.');
		}
		return template;
	}

	// directive comments ---------------------------------------------------------

	const stack: {
		ignoreError?: boolean;
		ignoreErrorNode?: CompilerDOM.CommentNode;
		expectError?: {
			node: CompilerDOM.CommentNode;
		};
		diagnosticDirectives?: DiagnosticDirectiveMapping[];
		diagnosticDirectiveBoundary?: [DiagnosticDirectiveMapping, Boundary];
		diagnosticDirectiveEnded?: boolean;
		generic?: {
			content: string;
			offset: number;
		};
	}[] = [];
	const commentBuffer: CompilerDOM.CommentNode[] = [];

	function getCommentInfo() {
		return stack[stack.length - 1]!;
	}

	function enter(
		node:
			| CompilerDOM.RootNode
			| CompilerDOM.TemplateChildNode
			| CompilerDOM.SimpleExpressionNode,
	) {
		if (node.type === CompilerDOM.NodeTypes.COMMENT) {
			commentBuffer.push(node);
			return false;
		}

		const info: typeof stack[number] = {};
		const comments = [...commentBuffer];
		commentBuffer.length = 0;

		for (const comment of comments) {
			const match = comment.loc.source.match(directiveCommentRE);
			if (match) {
				const { name, content } = match.groups!;
				switch (name) {
					case 'skip': {
						return false;
					}
					case 'ignore': {
						info.ignoreError = true;
						info.ignoreErrorNode = comment;
						break;
					}
					case 'expect-error': {
						info.expectError = {
							node: comment,
						};
						break;
					}
					case 'generic': {
						const text = content!.trim();
						if (text.startsWith('{') && text.endsWith('}')) {
							info.generic = {
								content: text.slice(1, -1),
								offset: comment.loc.start.offset + comment.loc.source.indexOf('{') + 1,
							};
						}
						break;
					}
				}
			}
		}
		for (
			const [policy, directiveNode] of [
				[DiagnosticDirectivePolicy.Ignore, info.ignoreErrorNode],
				[DiagnosticDirectivePolicy.Expect, info.expectError?.node],
			] as const
		) {
			if (directiveNode) {
				(info.diagnosticDirectives ??= []).push([
					directiveNode.loc.start.offset,
					directiveNode.loc.end.offset - directiveNode.loc.start.offset,
					0,
					0,
					policy,
				]);
			}
		}
		stack.push(info);
		return true;
	}

	function* generateDiagnosticDirectiveStart(): Generator<TsCode> {
		const info = stack.at(-1);
		const ignore = info?.diagnosticDirectives?.find(directive => directive[4] === DiagnosticDirectivePolicy.Ignore);
		for (const directive of info?.diagnosticDirectives ?? []) {
			yield* generateDiagnosticDirectiveComment(directive);
			const boundary = yield* Boundary.start(getTemplate(), directive[0], directive[0], directive);
			// an expectation alongside an ignore stays empty
			if (ignore && directive !== ignore) {
				yield boundary.end();
			}
			else {
				info!.diagnosticDirectiveBoundary = [directive, boundary];
			}
		}
	}

	function* generateDiagnosticDirectiveEnd(): Generator<TsCode> {
		const info = stack.at(-1);
		if (!info || info.diagnosticDirectiveEnded) {
			return;
		}
		info.diagnosticDirectiveEnded = true;
		if (info.diagnosticDirectiveBoundary) {
			const [directive, boundary] = info.diagnosticDirectiveBoundary;
			// closed first, as the mapping after it already belongs to the range an ignore directive reopens
			yield boundary.end();
			yield* generateDiagnosticDirectiveComment(directive);
		}
	}

	function* generateDiagnosticDirectiveComment(directive: DiagnosticDirectiveMapping): Generator<TsCode> {
		// an empty mapping at the directive comment, which Volar's own features see
		yield mapped('', getTemplate(), directive[0], { features: 0 });
	}

	function exit() {
		stack.pop();
		commentBuffer.length = 0;
	}

	let reopenedInfo: typeof stack[number] | undefined;
	let reopenedBoundary: Boundary | undefined;

	/**
	 * The code a node generates after its end (an `else if` condition, the siblings in a `<template v-if>`)
	 * is still the node's, so its ignore directive covers that code with another range.
	 */
	function* generateWithDiagnosticDirectiveRanges(code: TsCode): Generator<TsCode> {
		const info = stack.at(-1);
		if (reopenedBoundary && reopenedInfo !== info) {
			yield* generateDiagnosticDirectiveRangesEnd();
		}
		const current = getMarker(code);
		if (
			current
			&& info?.diagnosticDirectiveEnded
			&& info.ignoreError
			&& !reopenedBoundary
			&& !synthesizedIgnores
		) {
			const ignore = info.diagnosticDirectives!.find(directive => directive[4] === DiagnosticDirectivePolicy.Ignore)!;
			reopenedInfo = info;
			reopenedBoundary = yield* Boundary.start(getTemplate(), ignore[0], ignore[0], ignore);
		}
		yield code;
	}

	const openRanges = new OpenRanges<VueCodeMarker>();
	let synthesizedIgnores = 0;

	/** The data of a piece, or of the mapping range it bounds or maps as part of. */
	function getMarker(code: TsCode) {
		if (typeof code === 'string') {
			return;
		}
		if (isSlice(code)) {
			return code.data;
		}
		const { data } = code;
		if (data === undefined) {
			return openRanges.mapping;
		}
		if ('start' in data) {
			if (Array.isArray(data.start)) {
				openRanges.start({ directive: data.start });
				if (isSynthesizedIgnore(data.start)) {
					synthesizedIgnores++;
				}
				return;
			}
			openRanges.start({ mapping: data.start });
			return data.start;
		}
		if ('end' in data) {
			const range = openRanges.end();
			if (range?.directive && isSynthesizedIgnore(range.directive)) {
				synthesizedIgnores--;
			}
			return range?.mapping;
		}
		return data;
	}

	function* generateDiagnosticDirectiveRangesEnd(): Generator<TsCode> {
		if (reopenedBoundary) {
			yield reopenedBoundary.end();
			reopenedInfo = reopenedBoundary = undefined;
		}
	}

	// internal variables ---------------------------------------------------------

	let variableId = 0;

	function getInternalVariable() {
		return `__VLS_${variableId++}`;
	}

	// template scope -------------------------------------------------------------

	/** The scope analysis of an expression; the code generation of every expression reads it from the template scope (`template/templateScope`). */
	function getExpression(block: IRBlock, start: number, code: string) {
		const expression = blockScopes.at(-1)?.expressions.get(block)?.get(start);
		if (expression?.code !== code) {
			throw new Error(`The template scope has no expression \`${code}\` at offset ${start} of ${block.name}.`);
		}
		return expression;
	}

	const blockScopes: TemplateBlockScope[] = [];
	const memberFeatures = new Map<IRBlock, Map<number, VueCodeMarker>>();

	function enterBlockScope(owner: TemplateBlockScopeOwner) {
		const scope = templateScope.blockScopes.get(owner);
		if (!scope) {
			throw new Error(`The template scope has no block scope of the node.`);
		}
		blockScopes.push(scope);
	}

	/** The features of the code of a reference, which its member in the block scope maps with for completion. */
	function setMemberFeatures(block: IRBlock, offset: number, features: VueCodeMarker) {
		let blockFeatures = memberFeatures.get(block);
		if (!blockFeatures) {
			memberFeatures.set(block, blockFeatures = new Map());
		}
		if (!blockFeatures.has(offset)) {
			blockFeatures.set(offset, features);
		}
	}

	/**
	 * A block scope gathers the template identifiers within it as members of `__VLS_scope`; completion is mapped only
	 * on those members, from the blanks before each identifier to its end. The code of the block maps those offsets
	 * too, and at the start of a name TypeScript would complete the scope of the generated code there. The host asks the
	 * first code that maps an offset: `ends`, the code of the members, goes before the code of the block, so that the
	 * completion of a name is the one of the scope. Only the start of the name of a shorthand property is in `starts`,
	 * after the code of the block: the code before the name completes the keys of the object there. A block
	 * whose code does not reach its end (`reachesEnd`), like an inline handler that returns, has both in `ends`.
	 */
	function exitBlockScope(reachesEnd = true): { ends: TsCode[]; starts: TsCode[] } {
		const scope = blockScopes.pop()!;
		// The members around which the expression declares names have a list of their own, without the names that these hide.
		const lists = new Map<string, CompletionMember[]>();
		for (const member of scope.members) {
			const features = memberFeatures.get(member.block)?.get(member.offset);
			if (features && features.features & completionFeatures) {
				const key = member.expressionLocals?.join() ?? ``;
				if (!lists.has(key)) {
					lists.set(key, []);
				}
				lists.get(key)!.push([member, features]);
			}
		}
		const ends: TsCode[] = [];
		const starts: TsCode[] = [];
		for (const members of lists.values()) {
			const list = generateMemberList(scope, members, reachesEnd);
			ends.push(...list.ends);
			starts.push(...list.starts);
		}
		return { ends, starts };
	}

	/** `scope` is the innermost block scope no longer, and all `members` have the same expression locals. */
	function generateMemberList(scope: TemplateBlockScope, members: CompletionMember[], reachesEnd: boolean) {
		const [[{ expressionLocals = [] }]] = members as [CompletionMember];
		const nearer = new Set([
			...[scope, ...blockScopes].flatMap(scope => [...scope.locals, ...scope.declared]),
			...expressionLocals,
		]);
		// Only referenced locals are listed: a type query reads the variable,
		// which would hide its unused diagnostic. The others hide the names around them all the same.
		const listed = scope.locals.filter(name => !expressionLocals.includes(name));
		const own = listed.length
			? `{ ${listed.map(name => `${name}: typeof ${name}`).join(`; `)} }`
			: undefined;
		// The cursor can be anywhere in an identifier, and an offset in it maps only to the same character: it has a member
		// of its own name. That is in a JSDoc type, which TypeScript completes in but does not check: the scope may not have
		// the name, and resolving the type of every member takes time. Its first edge is an access of its own.
		const typed: TsCode[] = [];
		const ends: TsCode[] = [];
		const starts: TsCode[] = [];
		// The completion of a member lists the members of the scope whatever its name, so an edge of an identifier can map
		// beside `constructor`, which resolves on any object without being listed. Its start maps with the blanks before
		// the name as they are written, where TypeScript completes the member too. An identifier that is written otherwise
		// than its name, like `v-my-dir`, has only its end. A missing name is being typed anywhere in the blanks before it,
		// whose offsets all map to one member: that of the first identifier, so that they add no code, or one of their own.
		const missing: TsCode[] = [];
		for (const [{ block, blanks }, features] of members) {
			for (const offset of blanks ?? []) {
				missing.push(mapped(``, block, offset, features));
			}
		}
		for (const [{ name, block, offset, sourceName, leading = 0, isShorthand }, features] of members) {
			if (!name) {
				continue;
			}
			if (name === sourceName) {
				const first = String.fromCodePoint(name.codePointAt(0)!);
				typed.push(
					`typeof ${names.scope}.${first}`,
					mapped(name.slice(first.length), block, offset + first.length, features),
					...missing.splice(0),
					`,`,
				);
			}
			else {
				ends.push(
					`${names.scope}.constructor`,
					mapped(``, block, offset + sourceName.length, features),
					...missing.splice(0),
					`,`,
				);
			}
			(isShorthand ? starts : ends).push(
				`${names.scope}.`,
				mapped(block.content.slice(offset - leading, offset), block, offset - leading, features),
				`constructor,`,
			);
		}
		if (missing.length) {
			ends.push(`${names.scope}.constructor`, ...missing, `,`);
		}
		// each block reads the scope it declares, so one with no member declares none
		const withScope = (typed: TsCode[], list: TsCode[]): TsCode[] =>
			typed.length || list.length
				? [
					`{${newLine}`,
					generateScopeVar(names.scope, `typeof ${names.Scope}`, nearer, own, scriptLang),
					...typed.length ? [`/** @type {[`, ...typed, `]} */${newLine}`] : [],
					...list.length ? [`[`, ...list, `]`] : [names.scope],
					endOfLine,
					`}${newLine}`,
				]
				: [];
		return reachesEnd
			? { ends: withScope(typed, ends), starts: withScope([], starts) }
			: { ends: withScope(typed, [...ends, ...starts]), starts: [] };
	}

	// code slots -----------------------------------------------------------------

	const codeSlots = new Map<CodeSlot, readonly TsCode[]>();

	/** Gives `slot`, which the code before `codes` yielded, its code. */
	function fillCodeSlot(slot: CodeSlot, codes: readonly TsCode[]) {
		if (codeSlots.has(slot)) {
			throw new Error(`A code slot of the template is filled twice.`);
		}
		codeSlots.set(slot, codes);
	}

	/** `codes` with the code of each slot in its place, once all code of the template is generated. */
	function renderCodeSlots(codes: readonly TemplateCode[]): TsCode[] {
		const rendered: TsCode[] = [];
		for (const code of codes) {
			if (code instanceof CodeSlot) {
				const slotCodes = codeSlots.get(code);
				if (!slotCodes) {
					throw new Error(`A code slot of the template has no code.`);
				}
				rendered.push(...slotCodes);
			}
			else {
				rendered.push(code);
			}
		}
		return rendered;
	}

	// context accesses -----------------------------------------------------------

	// Direct references preserve editor links to the script bindings behind synthetic wrappers.
	const bindingReferences: TsCode[] = [];
	/** The statements that report the syntax errors of the expressions that do not parse, at the end of the code. */
	const syntaxReports: TsCode[] = [];
	/** The places in the text of a piece where a name is missing, which the unmapped copies of the props name. */
	const missingNames = new Map<TsPiece, number[]>();

	/** `code` with a name in each place where one is missing, for a copy of the code, which has to parse. */
	function fillMissingNames(code: TsPiece): TsPiece[] {
		const offsets = missingNames.get(code);
		if (!offsets || typeof code === 'string') {
			return [code];
		}
		const filled: TsPiece[] = [];
		const { text = '' } = code;
		let from = 0;
		for (const offset of offsets) {
			filled.push(
				{ ...code, start: code.start + from, end: code.start + offset, text: text.slice(from, offset) },
				names.missing,
			);
			from = offset;
		}
		if (from < text.length) {
			filled.push({ ...code, start: code.start + from, text: text.slice(from) });
		}
		return filled;
	}

	// conditions -----------------------------------------------------------------

	// Active branch conditions; inline-handler closures replay the guards of the ones that they do not keep.
	const conditions: { text: string; replayed: boolean; names: readonly string[]; scopeDepth: number }[] = [];

	/** Adds a branch condition, which reads the variables `names` by name, in the current block scope. */
	function addCondition(text: string, replayed: boolean, names: readonly string[]) {
		conditions.push({ text, replayed, names, scopeDepth: blockScopes.length });
	}

	// A guard reads the variables of its condition by name, which a block scope within may declare again.
	function isShadowed({ names, scopeDepth }: (typeof conditions)[number]) {
		return blockScopes.slice(scopeDepth).some(scope => names.some(name => scope.declared.has(name)));
	}

	function* generateConditionGuards(): Generator<TsCode> {
		const guards = conditions.filter(condition => condition.replayed && !isShadowed(condition));
		if (!guards.length) {
			return;
		}
		// The conditions are checked where they are written. A replay may compare a local that its own
		// branch already narrowed, like `page === 'ellipsis'` in the `v-else` of `v-if="page === 'ellipsis' || …"`.
		const ignore = yield* Boundary.start(getTemplate(), 0, 0, synthesizedIgnore);
		for (const condition of guards) {
			yield `if (!${condition.text}) throw 0${endOfLine}`;
		}
		yield ignore.end();
	}

	// hoist vars -----------------------------------------------------------------

	const hoistVars = new Map<string, string>();

	function getHoistVariable(originalVar: string) {
		let name = hoistVars.get(originalVar);
		if (name === undefined) {
			hoistVars.set(originalVar, name = `__VLS_${variableId++}`);
		}
		return name;
	}

	function* generateHoistVariables(scriptLang: string) {
		// trick to avoid TS 4081 (#5186)
		if (hoistVars.size) {
			// non-null assertions are TS-only syntax (TS8013 in JS)
			const isTs = isTsLang(scriptLang);
			yield `var `;
			let first = true;
			for (const [originalVar, hoistVar] of hoistVars) {
				if (!first) {
					yield `, `;
				}
				first = false;
				yield isTs
					? `${hoistVar} = ${originalVar}!`
					: `${hoistVar} = ${names.nonNull}(${originalVar})`;
			}
			yield endOfLine;
		}
	}

	// others ---------------------------------------------------------------------

	const components: (() => string)[] = [];
	// the `$` variable is the template's, which the code of the styles does not see
	const dollarVars: ReadonlySet<string> = template ? templateScope.dollarVars : new Set();
	let readsSelfMark = false;
	const inheritedAttrTypes = new Set<string>();
	const fallthroughTargets = new Map<
		string,
		{ root: boolean; name?: string; maybeSelf?: boolean; component?: boolean }
	>();
	const componentInstanceVars = new Map<CompilerDOM.ElementNode, { instanceVar: string; hoistedVar?: string }>();
	const slotVars = new Map<CompilerDOM.ElementNode, { propsVar: string; expVar?: string }>();

	return {
		getCommentInfo,
		enter,
		generateDiagnosticDirectiveStart,
		generateDiagnosticDirectiveEnd,
		exit,
		generateWithDiagnosticDirectiveRanges,
		generateDiagnosticDirectiveRangesEnd,
		getInternalVariable,
		getExpression,
		enterBlockScope,
		exitBlockScope,
		setMemberFeatures,
		fillCodeSlot,
		renderCodeSlots,
		bindingReferences,
		syntaxReports,
		missingNames,
		fillMissingNames,
		conditions,
		addCondition,
		generateConditionGuards,
		hoistVars,
		getHoistVariable,
		generateHoistVariables,
		components,
		dollarVars,
		readSelfMark: () => {
			readsSelfMark = true;
		},
		readsSelfMark: () => readsSelfMark,
		inheritedAttrTypes,
		fallthroughTargets,
		componentInstanceVars,
		slotVars,
	};
}
