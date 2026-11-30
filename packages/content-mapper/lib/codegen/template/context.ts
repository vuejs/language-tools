import * as CompilerDOM from '@vue/compiler-dom';
import { completionFeatures } from '../../mappings/features';
import { type DiagnosticDirectiveMapping, DiagnosticDirectivePolicy } from '../../protocol';
import {
	directiveCommentRE,
	type TemplateBlockScope,
	type TemplateBlockScopeOwner,
	type TemplateScope,
} from '../../template/templateScope';
import type { IRBlock, IRTemplate, VueCodeMarker } from '../../types';
import { names } from '../names';
import { isSlice } from '../plugin';
import { Boundary, isSynthesizedIgnore, mapped, OpenRanges, synthesizedIgnore, type TsCode } from '../tsCode';
import { asType, endOfLine, isTsLang, newLine, typeAliasRef } from '../writers';

export type TemplateCodegenContext = ReturnType<typeof createTemplateCodegenContext>;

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
		const expression = templateScope.expressions.get(block)?.get(start);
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
	 * A block scope gathers the template identifiers within it as members of
	 * `__VLS_scope`; completion is mapped only on those members.
	 */
	function* exitBlockScope(): Generator<TsCode> {
		const scope = blockScopes.pop()!;
		const completionMembers = scope.members
			.map(member => [member, memberFeatures.get(member.block)?.get(member.offset)] as const)
			.filter(([, features]) => features && features.features & completionFeatures);
		if (!completionMembers.length) {
			return;
		}
		generatedTypes.add(names.Scope);
		// Only referenced locals are listed: a type query reads the variable,
		// which would hide its unused diagnostic.
		let type = typeAliasRef(names.Scope, scriptLang);
		if (scope.locals.length) {
			type += ` & { ${scope.locals.map(name => `${name}: typeof ${name}`).join(`; `)} }`;
		}
		yield `{${newLine}`;
		yield `const ${names.scope} = ${asType(type, scriptLang)}${endOfLine}`;
		yield `[`;
		for (const [{ block, offset, sourceName }, features] of completionMembers) {
			// The completion of a member lists the members of the scope whatever its name, so the edges of each
			// identifier map around `constructor`, which resolves on any object without being listed, instead of a
			// name the scope may not have.
			yield `${names.scope}.`;
			yield mapped(``, block, offset, features!);
			yield `constructor`;
			yield mapped(``, block, offset + sourceName.length, features!);
			yield `,`;
		}
		yield `]${endOfLine}`;
		yield `}${newLine}`;
	}

	// context accesses -----------------------------------------------------------

	// Direct references preserve editor links to the script bindings behind synthetic wrappers.
	const bindingReferences: TsCode[] = [];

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
	const generatedTypes = new Set<string>();
	const inheritedAttrVars = new Set<string>();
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
		bindingReferences,
		conditions,
		addCondition,
		generateConditionGuards,
		hoistVars,
		getHoistVariable,
		generateHoistVariables,
		components,
		dollarVars,
		generatedTypes,
		inheritedAttrVars,
		componentInstanceVars,
		slotVars,
	};
}
