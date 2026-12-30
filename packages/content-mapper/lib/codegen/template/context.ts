import * as CompilerDOM from '@vue/compiler-dom';
import { completionFeatures } from '../../mappings/features.js';
import { ownText } from '../../names.js';
import { type DiagnosticDirectiveMapping, DiagnosticDirectivePolicy } from '../../protocol.js';
import {
	directiveCommentRE,
	getRange,
	getStart,
	type ScopeNames,
	type ScopePart,
	type ScopePartOwner,
	type TemplateBlockScope,
	type TemplateBlockScopeOwner,
	type TemplateNode,
	type TemplateScopeMember,
} from '../../template/templateScope.js';
import type { IRBlock, IRStyle, IRTemplate, PieceSource, TemplateText, VueCodeMarker } from '../../types.js';
import { names } from '../names.js';
import { isSlice } from '../plugin.js';
import {
	Boundary,
	type CodeRenderer,
	isSynthesizedIgnore,
	mapped,
	OpenRanges,
	PlacedCode,
	synthesizedIgnore,
	type TsCode,
	type TsPiece,
} from '../tsCode.js';
import { endOfLine, generateScopeVar, isTsLang, newLine } from '../writers/index.js';

import type { TemplateNodeFacts } from './index.js';
import type { ElementCodes } from './reuse.js';
import { type AskedNames, AskedValues } from './tracked.js';

export type TemplateCodegenContext = ReturnType<typeof createTemplateCodegenContext>;

/**
 * Code of the template as its nodes generate it: a piece, or a list of codes, like those of an element or those that are
 * known once the code after them is generated, like the code of the members of a block scope that goes before the code
 * of the block.
 */
export type TemplateCode = TsCode | readonly TemplateCode[];

/**
 * What an element of the template generates: a node with the comments before it. The code around it takes this in, and
 * nothing else passes from the element to it.
 */
export interface TemplateElementCode extends TemplateDeclarations {
	codes: readonly TsCode[];
	/** How many names of the generated code it takes, which are numbered through the template. */
	variables: number;
	/** The members that it adds to the block scope around it, for the code of that block. */
	members: MemberLists;
	/** Statements that link the script bindings that the element reads through wrappers to their references. */
	bindingReferences: readonly TsCode[];
	/** The statements that report the syntax errors of the expressions that do not parse, at the end of the code. */
	syntaxReports: readonly TsCode[];
	/** Whether it reads the mark of the component of the file. */
	readsSelfMark: boolean;
}

/** What the code of the template declares for the code at its end, in the order of the template. */
export interface TemplateDeclarations {
	/** The instances of the components with a ref or a single root, and the hoisted one of a component with a ref. */
	componentInstanceVars: ReadonlyMap<CompilerDOM.ElementNode, { instanceVar: string; hoistedVar?: string }>;
	/** The props of the slot outlets when no slots are declared, and the name of one with a dynamic name, hoisted. */
	slotVars: ReadonlyMap<CompilerDOM.ElementNode, { propsVar: string; expVar?: string }>;
	/** The types that the attributes that fall through to the root take. */
	inheritedAttrTypes: ReadonlySet<string>;
	/**
	 * What the attributes that fall through are passed to, by the type the template passes out for it. `root`: a root
	 * of the template, of which one renders (the branches of a `v-if` chain); otherwise an element that binds `$attrs`,
	 * each of which receives the attributes. `name`: the type that names it where the component is declared, for a
	 * root that is an import. `maybeSelf`: both are `never` when it turns out to be the component itself.
	 */
	fallthroughTargets: ReadonlyMap<
		string,
		{ root: boolean; name?: string; maybeSelf?: boolean; component?: boolean }
	>;
	/** The names of the variables that are declared again at the end of the template, by the variable. */
	hoistVars: ReadonlyMap<string, string>;
}

/**
 * What the code around an element decides for the code of the element: what this is generated from besides its nodes and
 * what is one for all elements. All of it is plain data without a place in the template.
 */
export interface TemplateElementInput {
	/** Those of the comments before the element. */
	directives: TemplateDirectives;
	/** The names of the block scopes around the element, the outermost first. */
	scopeNames: readonly ScopeNames[];
	guards: readonly TemplateGuard[];
	/** The variable of the context of the nearest component, whose slots a `<template v-slot>` fills. */
	componentCtxVar: string | undefined;
	/** The number of the first name that the generated code of the element takes. */
	firstVariable: number;
	treatTemplateAsFragment: boolean;
}

/** An active branch condition that a closure, like an inline handler, does not keep the narrowing of, and replays. */
export interface TemplateGuard {
	text: string;
	/** The variables that the condition reads by name. */
	names: readonly string[];
}

/** An active branch condition of the element, in the innermost one of its first `scopeDepth` block scopes. */
interface TemplateCondition extends TemplateGuard {
	replayed: boolean;
	scopeDepth: number;
}

/**
 * The codes of the members of a block scope, by the names that the expression around them declares: the members of
 * each have a list of their own, without the names that these hide.
 */
type MemberLists = ReadonlyMap<string, MemberList>;

export interface MemberList {
	expressionLocals: readonly string[];
	/** The members by their names, as elements of a tuple type. */
	typed: TsCode[];
	/** The places of one member that go before the code of the block. */
	ends: TsCode[];
	/** The places of one member that go after the code of the block. */
	starts: TsCode[];
}

function isCodes(code: TemplateCode): code is readonly TemplateCode[] {
	return Array.isArray(code);
}

/** The pieces of `codes` in order, once all code of the template is generated. */
export function flattenCodes(codes: readonly TemplateCode[], flattened: TsCode[] = []): TsCode[] {
	for (const code of codes) {
		if (isCodes(code)) {
			flattenCodes(code, flattened);
		}
		else {
			flattened.push(code);
		}
	}
	return flattened;
}

/** How the code of the elements of a template is generated, one for all of them. */
export interface ElementCodegen {
	/**
	 * The code of the node of an element, in the context of the element. It is made from nothing but its nodes, the input of
	 * the context (`TemplateElementInput`), and the options, whose lists note in `asked` what it asks of them.
	 */
	generate: (
		ctx: TemplateCodegenContext,
		node: TemplateNode,
		treatTemplateAsFragment: boolean,
	) => Iterable<TemplateCode>;
	asked: AskedNames;
	/**
	 * How the code of an element is rendered, from the text of the template that it maps to, and the elements whose code is
	 * that of the last version of the template.
	 */
	rendering: { render: CodeRenderer; sourceText: string; elements: ElementCodes | undefined } | undefined;
}

/** The text of `template` for the code of the element of `node`, which reads its own: that of any other range throws. */
class ElementText implements TemplateText {
	constructor(private template: IRTemplate | undefined, private node: TemplateNode | undefined) {}

	get lang() {
		return this.template!.lang;
	}

	get content() {
		return this;
	}

	slice(start = 0, end = Infinity) {
		const range = this.node && getRange(this.node);
		if (!range || start < range.start || end > range.end) {
			throw new RangeError(`The code of an element reads the text of the template from ${start} to ${end}.`);
		}
		return this.template!.content.slice(start, end);
	}
}

/**
 * The context of the code of an element of the template, or of the code around all elements: what the code of the
 * element reads besides its nodes (`input`), and what it gives. Each element has its own, which the one around it creates
 * and takes in (`generateElement`).
 */
export function createTemplateCodegenContext(
	scriptLang: string,
	facts: Pick<TemplateNodeFacts, 'blockScopes' | 'scopeParts'>,
	template?: IRTemplate,
	codegen?: ElementCodegen,
	/** The node of the element; without it, the code is the one around all elements. */
	elementNode?: TemplateNode,
	input = new AskedValues<TemplateElementInput>({
		directives: () => ({}),
		scopeNames: () => [],
		guards: () => [],
		componentCtxVar: () => undefined,
		firstVariable: () => 0,
		treatTemplateAsFragment: () => false,
	}),
) {
	const rendering = codegen?.rendering;
	const elementStart = elementNode ? getStart(elementNode) : 0;

	function getTemplate() {
		if (!template) {
			throw new Error('A directive comment is read from the template, which this codegen has none of.');
		}
		return template;
	}

	// directive comments ---------------------------------------------------------

	const commentBuffer: CompilerDOM.CommentNode[] = [];

	/**
	 * The code of the element of `node`, one that this element holds, which takes the directives of the comments before
	 * it: none for a comment, and for a node that a directive skips. It is generated in the context of the element, unless
	 * the last version of the template has the code from the same input.
	 */
	function generateElement(node: TemplateNode, treatTemplateAsFragment: boolean): TemplateCode {
		if (!codegen) {
			throw new Error('An element is generated from a template, which this codegen has none of.');
		}
		if (node.type === CompilerDOM.NodeTypes.COMMENT) {
			commentBuffer.push(node);
			return [];
		}
		const directives = readDirectives(commentBuffer.splice(0), getStart(node));
		if (!directives || node.type === CompilerDOM.NodeTypes.TEXT && !Object.keys(directives).length) {
			return [];
		}
		// what the element does not ask for is not asked for here either
		const elementInput = new AskedValues<TemplateElementInput>({
			directives: () => directives,
			scopeNames: getScopeNames,
			guards: getGuards,
			componentCtxVar: getComponentCtxVar,
			firstVariable: getVariable,
			treatTemplateAsFragment: () => treatTemplateAsFragment,
		});
		let element = rendering?.elements?.get(node, elementInput);
		if (!element) {
			const child: TemplateCodegenContext = createTemplateCodegenContext(
				scriptLang,
				facts,
				template,
				codegen,
				node,
				elementInput,
			);
			const [code, askedNames] = codegen.asked.collect(() =>
				child.finish(codegen.generate(child, node, elementInput.get('treatTemplateAsFragment')))
			);
			element = code;
			rendering?.elements?.set(node, elementInput.answers, element, askedNames);
		}
		return addElement(node, element);
	}

	const directives = input.get('directives');
	const diagnosticDirectives = getDiagnosticDirectives(directives, elementStart);
	/** The range of the directive over the tag of the element. */
	let directiveBoundary: [DiagnosticDirectiveMapping, Boundary] | undefined;
	let directiveEnded = false;

	function* generateDiagnosticDirectiveStart(): Generator<TsCode> {
		for (const directive of diagnosticDirectives) {
			yield* generateDiagnosticDirectiveComment(directive);
			const boundary = yield* Boundary.start(getTemplate(), directive[0], directive[0], directive);
			// an expectation alongside an ignore stays empty
			if (directive[4] !== DiagnosticDirectivePolicy.Ignore && directives.ignore) {
				yield boundary.end();
			}
			else {
				directiveBoundary = [directive, boundary];
			}
		}
	}

	function* generateDiagnosticDirectiveEnd(): Generator<TsCode> {
		if (directiveEnded) {
			return;
		}
		directiveEnded = true;
		if (directiveBoundary) {
			const [directive, boundary] = directiveBoundary;
			// closed first, as the mapping after it already belongs to the range an ignore directive reopens
			yield boundary.end();
			yield* generateDiagnosticDirectiveComment(directive);
		}
	}

	function* generateDiagnosticDirectiveComment(directive: DiagnosticDirectiveMapping): Generator<TsCode> {
		// an empty mapping at the directive comment, which Volar's own features see
		yield mapped('', getTemplate(), directive[0], { features: 0 });
	}

	let reopenedBoundary: Boundary | undefined;

	/**
	 * The pieces of `codes` as they are generated, with the codes of the children in their places. The code a node
	 * generates after its end (an `else if` condition, the siblings in a `<template v-if>`) is still the node's, so its
	 * ignore directive covers that code with another range, up to the next element with code or the end of its own.
	 */
	function collectCodes(codes: Iterable<TemplateCode>, collected: TemplateCode[] = []): TemplateCode[] {
		for (const code of codes) {
			if (!directives.ignore) {
				collected.push(code);
				continue;
			}
			if (isCodes(code)) {
				collected.push(code);
				continue;
			}
			const current = getMarker(code);
			if (
				current
				&& directiveEnded
				&& !reopenedBoundary
				&& !synthesizedIgnores
			) {
				const ignore = diagnosticDirectives.find(directive => directive[4] === DiagnosticDirectivePolicy.Ignore)!;
				const [start, boundary] = Boundary.open(getTemplate(), ignore[0], ignore[0], ignore);
				collected.push(start);
				reopenedBoundary = boundary;
			}
			collected.push(code);
		}
		return collected;
	}

	/** Whether `code` maps to the template only: a codegen plugin can give code of other blocks, and slices. */
	function isOfTemplate(code: TsCode) {
		return typeof code === 'string' || 'source' in code && code.source === template;
	}

	/** The code of an element, rendered unless a codegen plugin gives code in it that the template does not have. */
	function renderCodes(codes: readonly TemplateCode[]): TsCode[] {
		const flattened = flattenCodes(codes);
		if (!rendering || !template || !flattened.length || !flattened.every(isOfTemplate)) {
			return flattened;
		}
		return [
			new PlacedCode(template, rendering.render(flattened as (TsPiece | PlacedCode)[], rendering.sourceText), 0),
		];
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
		if (code instanceof PlacedCode) {
			// the members of the elements, which map
			return { features: 0 };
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

	function endReopenedRange(): TsCode[] {
		const ends = reopenedBoundary ? [reopenedBoundary.end()] : [];
		reopenedBoundary = undefined;
		return ends;
	}

	/** Takes in what the element of `node` generates, and gives its code. */
	function addElement(node: TemplateNode, element: TemplateElementCode): TemplateCode {
		variables += element.variables;
		bindingReferences.push(...element.bindingReferences);
		syntaxReports.push(...element.syntaxReports);
		readsSelfMark ||= element.readsSelfMark;
		addAll(componentInstanceVars, element.componentInstanceVars);
		addAll(slotVars, element.slotVars);
		addAll(fallthroughTargets, element.fallthroughTargets);
		addAll(hoistVars, element.hoistVars);
		for (const type of element.inheritedAttrTypes) {
			inheritedAttrTypes.add(type);
		}
		elementMembers.set(node, element.members);
		return element.codes.length ? [...endReopenedRange(), ...element.codes] : [];
	}

	/** What the element generates, whose codes are `codes` in the range of its directive comments. */
	function finish(codes: Iterable<TemplateCode>): TemplateElementCode {
		const collected = collectCodes(generateDiagnosticDirectiveStart());
		collectCodes(codes, collected);
		collectCodes(generateDiagnosticDirectiveEnd(), collected);
		collected.push(...endReopenedRange());
		return {
			codes: renderCodes(collected),
			variables,
			members: new Map(
				[...elementPart ? getMemberLists(template!, elementPart, elementStart) : []]
					.map(([key, { expressionLocals, typed, ends, starts }]) => [key, {
						expressionLocals,
						typed: renderCodes(typed),
						ends: renderCodes(ends),
						starts: renderCodes(starts),
					}]),
			),
			bindingReferences: renderCodes(bindingReferences),
			syntaxReports: renderCodes(syntaxReports),
			readsSelfMark,
			componentInstanceVars,
			slotVars,
			inheritedAttrTypes,
			fallthroughTargets,
			hoistVars,
		};
	}

	// internal variables ---------------------------------------------------------

	/** How many the element has taken. */
	let variables = 0;

	/** The number of the next one. */
	function getVariable() {
		return input.get('firstVariable') + variables;
	}

	function getInternalVariable() {
		const name = `__VLS_${getVariable()}`;
		variables++;
		return name;
	}

	// template scope -------------------------------------------------------------

	/**
	 * What the element has in the block scope around it, without the elements in it; `undefined` for a text, and for the code
	 * around all elements.
	 */
	const elementPart = elementNode && facts.scopeParts.get(elementNode);

	/** The scope analysis of an expression; the code generation of every expression reads it from the template scope (`template/templateScope`). */
	function getExpression(block: PieceSource, start: number, code: string) {
		const { scope, start: partStart } = block === template
			? blockScopes.at(-1) ?? { scope: elementPart, start: elementStart }
			: { scope: facts.scopeParts.get(block as IRStyle), start: 0 };
		const expression = scope?.expressions.get(start - partStart);
		if (expression?.code !== code) {
			const { name } = block as IRBlock;
			throw new Error(`The template scope has no expression \`${code}\` at offset ${start} of ${name}.`);
		}
		return expression;
	}

	/** The block scopes of the element that the code is in. */
	const blockScopes: { scope: TemplateBlockScope; start: number }[] = [];
	/** The members of the elements within. */
	const elementMembers = new Map<ScopePartOwner, MemberLists>();
	const memberFeatures = new Map<PieceSource, Map<number, VueCodeMarker>>();

	function enterBlockScope(owner: TemplateBlockScopeOwner) {
		const scope = facts.blockScopes.get(owner);
		if (!scope) {
			throw new Error(`The template scope has no block scope of the node.`);
		}
		blockScopes.push({ scope, start: getStart(owner) });
	}

	/** The names of all block scopes that the code is in. */
	function getScopeNames() {
		const around = input.get('scopeNames');
		// most elements have none of their own
		return blockScopes.length ? [...around, ...blockScopes.map(({ scope }) => scope.names)] : around;
	}

	/** The features of the code of a reference, which its member in the block scope maps with for completion. */
	function setMemberFeatures(block: PieceSource, offset: number, features: VueCodeMarker) {
		let blockFeatures = memberFeatures.get(block);
		if (!blockFeatures) {
			memberFeatures.set(block, blockFeatures = new Map());
		}
		if (!blockFeatures.has(offset)) {
			blockFeatures.set(offset, features);
		}
	}

	/**
	 * A block scope gathers the template identifiers within it, and the places where one may be typed, as members of
	 * `__VLS_scope`; the completion of names is mapped only on those members, from the blanks before each identifier to
	 * its end. The code of the block maps those offsets too, where TypeScript would complete the scope of the generated
	 * code. The host asks the first code that maps an offset: `ends`, the code of the members, goes before the code of the
	 * block, so that the completion of a name is the one of the scope. Only the start of the name of a shorthand property
	 * is in `starts`, after the code of the block: the code before the name completes the keys of the object there. A
	 * block whose code does not reach its end (`reachesEnd`), like an inline handler that returns, has both in `ends`.
	 */
	function exitBlockScope(reachesEnd = true): { ends: TsCode[]; starts: TsCode[] } {
		const { scope, start } = blockScopes.at(-1)!;
		const ends: TsCode[] = [];
		const starts: TsCode[] = [];
		for (const members of getMemberLists(template, scope, start).values()) {
			const list = generateMemberList(members, reachesEnd);
			ends.push(...list.ends);
			starts.push(...list.starts);
		}
		blockScopes.pop();
		return { ends, starts };
	}

	/** The codes of the members of `part`, which starts at `start` of `block`, with those of the elements in it. */
	function getMemberLists(block: IRBlock | undefined, part: ScopePart, start: number): MemberLists {
		const lists = new Map<string, MemberList>();
		const getList = (key: string, expressionLocals: readonly string[]) => {
			let list = lists.get(key);
			if (!list) {
				lists.set(key, list = { expressionLocals, typed: [], ends: [], starts: [] });
			}
			return list;
		};
		for (const member of part.members) {
			if ('sourceName' in member) {
				const features = memberFeatures.get(block!)?.get(start + member.offset);
				if (features && features.features & completionFeatures) {
					const { expressionLocals = [] } = member;
					addMember(getList(expressionLocals.join(), expressionLocals), member, block!, start, features);
				}
				continue;
			}
			// a style has no code of its own around that of its expressions
			const members = 'loc' in member
				? elementMembers.get(member)
				: getMemberLists(member, facts.scopeParts.get(member)!, 0);
			for (const [key, { expressionLocals, ...codes }] of members ?? []) {
				const list = getList(key, expressionLocals);
				for (const name of ['typed', 'ends', 'starts'] as const) {
					list[name].push(...codes[name]);
				}
			}
		}
		return lists;
	}

	/**
	 * The cursor can be anywhere in an identifier, and an offset in it maps only to the same character: it has a member
	 * of its own name. That is in a JSDoc type, which TypeScript completes in but does not check: the scope may not have
	 * the name, and resolving the type of every member takes time. All other places are one member: a member completes
	 * the scope whatever its name, and also in the blanks between its `.` and its name, so that the places are written
	 * there one after another as the blanks that they are, before `constructor`, which resolves on any object without
	 * being listed. An identifier that is written otherwise than its name, like `v-my-dir`, has only its edges.
	 */
	function addMember(
		{ typed, ends, starts }: MemberList,
		{ name, offset, sourceName, places, isShorthand }: TemplateScopeMember,
		block: IRBlock,
		start: number,
		features: VueCodeMarker,
	) {
		const nameStart = start + offset;
		const { content } = block === template ? ctx.text : block;
		if (name && name === sourceName) {
			const first = String.fromCodePoint(name.codePointAt(0)!);
			typed.push(
				`typeof ${names.scope}.${first}`,
				mapped(name.slice(first.length), block, nameStart + first.length, features),
				`,`,
			);
		}
		else if (name) {
			ends.push(mapped(``, block, nameStart + sourceName.length, features));
		}
		for (const [placeStart, placeEnd] of places) {
			const from = start + placeStart;
			(isShorthand ? starts : ends).push(
				mapped(content.slice(from, start + placeEnd), block, from, features),
			);
		}
	}

	/** The code of members of the innermost block scope, at its ends. */
	function generateMemberList(
		{ expressionLocals, typed, ends, starts }: MemberList,
		reachesEnd: boolean,
	) {
		const scopeNames = getScopeNames();
		const scope = scopeNames.at(-1)!;
		const nearer = new Set([
			...[scope, ...scopeNames.slice(0, -1)].flatMap(({ locals, declared }) => [...locals, ...declared]),
			...expressionLocals,
		]);
		// Only referenced locals are listed: a type query reads the variable,
		// which would hide its unused diagnostic. The others hide the names around them all the same.
		const listed = scope.locals.filter(name => !expressionLocals.includes(name));
		const own = listed.length
			? `{ ${listed.map(name => `${name}: typeof ${name}`).join(`; `)} }`
			: undefined;
		// each block reads the scope it declares, so one with no member declares none
		const withScope = (typed: TsCode[], list: TsCode[]): TsCode[] =>
			typed.length || list.length
				? [
					`{${newLine}`,
					generateScopeVar(names.scope, `typeof ${names.Scope}`, nearer, own, scriptLang),
					...typed.length ? [`/** @type {[`, ...typed, `]} */${newLine}`] : [],
					...list.length ? [`${names.scope}.`, ...list, `constructor`] : [names.scope],
					endOfLine,
					`}${newLine}`,
				]
				: [];
		return reachesEnd
			? { ends: withScope(typed, ends), starts: withScope([], starts) }
			: { ends: withScope(typed, [...ends, ...starts]), starts: [] };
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

	/** Adds a branch condition, which reads the variables `names` by name, in the current block scope. */
	function addCondition(text: string, replayed: boolean, names: readonly string[]) {
		ctx.conditions = [
			...ctx.conditions,
			{ text: ownText(text), replayed, names: names.map(ownText), scopeDepth: blockScopes.length },
		];
	}

	/** The guards that a closure in the current block scope replays. */
	function getGuards(): TemplateGuard[] {
		return [
			...input.get('guards').filter(guard => !isShadowed(guard, 0)),
			...ctx.conditions
				.filter(condition => condition.replayed && !isShadowed(condition, condition.scopeDepth))
				.map(({ text, names }) => ({ text, names })),
		];
	}

	/** Turns the last branch condition into the one of the branches after its own. */
	function negateCondition() {
		const condition = ctx.conditions.at(-1)!;
		ctx.conditions = [...ctx.conditions.slice(0, -1), { ...condition, text: `!${condition.text}` }];
	}

	// A guard reads the variables of its condition by name, which a block scope within may declare again.
	function isShadowed({ names }: TemplateGuard, scopeDepth: number) {
		return blockScopes.slice(scopeDepth).some(({ scope }) => names.some(name => scope.names.declared.has(name)));
	}

	function* generateConditionGuards(): Generator<TsCode> {
		const guards = getGuards();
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
			hoistVars.set(originalVar, name = getInternalVariable());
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

	let readsSelfMark = false;
	const inheritedAttrTypes = new Set<string>();
	const fallthroughTargets = new Map<
		string,
		{ root: boolean; name?: string; maybeSelf?: boolean; component?: boolean }
	>();
	const componentInstanceVars = new Map<CompilerDOM.ElementNode, { instanceVar: string; hoistedVar?: string }>();
	const slotVars = new Map<CompilerDOM.ElementNode, { propsVar: string; expVar?: string }>();

	function getComponentCtxVar() {
		return ctx.componentCtxVar ?? input.get('componentCtxVar');
	}

	const ctx = {
		text: new ElementText(template, elementNode),
		/** The type arguments of a `@vue-generic` comment before the element, with their offset in the template. */
		generic: directives.generic
			&& { content: directives.generic.content, offset: elementStart + directives.generic.start },
		generateElement,
		finish,
		generateDiagnosticDirectiveEnd,
		collectCodes,
		getInternalVariable,
		getExpression,
		enterBlockScope,
		exitBlockScope,
		setMemberFeatures,
		bindingReferences,
		syntaxReports,
		missingNames,
		fillMissingNames,
		/** The active branch conditions of the element. */
		conditions: [] as readonly TemplateCondition[],
		addCondition,
		negateCondition,
		generateConditionGuards,
		getHoistVariable,
		generateHoistVariables,
		/** The variable of the context of the component whose slots the code is in, if the element is one. */
		componentCtxVar: undefined as string | undefined,
		getComponentCtxVar,
		readSelfMark: () => {
			readsSelfMark = true;
		},
		readsSelfMark: () => readsSelfMark,
		inheritedAttrTypes,
		fallthroughTargets,
		componentInstanceVars,
		slotVars,
		hoistVars,
	};
	return ctx;
}

function addAll<K, V>(to: Map<K, V>, from: ReadonlyMap<K, V>) {
	for (const [key, value] of from) {
		to.set(key, value);
	}
}

/** The directives of the comments before a node, at offsets from the start of the node. */
export interface TemplateDirectives {
	/** The range of the comment. */
	ignore?: { start: number; end: number };
	expectError?: { start: number; end: number };
	/** The type arguments of a component, and where they start. */
	generic?: { content: string; start: number };
}

/** The directives of `comments`, the comments before a node that starts at `nodeStart`, unless they skip it. */
function readDirectives(
	comments: readonly CompilerDOM.CommentNode[],
	nodeStart: number,
): TemplateDirectives | undefined {
	const directives: TemplateDirectives = {};
	for (const comment of comments) {
		const match = comment.loc.source.match(directiveCommentRE);
		if (!match) {
			continue;
		}
		const { name, content } = match.groups!;
		const start = comment.loc.start.offset - nodeStart;
		const end = comment.loc.end.offset - nodeStart;
		switch (name) {
			case 'skip': {
				return;
			}
			case 'ignore': {
				directives.ignore = { start, end };
				break;
			}
			case 'expect-error': {
				directives.expectError = { start, end };
				break;
			}
			case 'generic': {
				const text = content!.trim();
				if (text.startsWith('{') && text.endsWith('}')) {
					directives.generic = {
						content: ownText(text.slice(1, -1)),
						start: start + comment.loc.source.indexOf('{') + 1,
					};
				}
				break;
			}
		}
	}
	return directives;
}

function getDiagnosticDirectives({ ignore, expectError }: TemplateDirectives, nodeStart: number) {
	const mappings: DiagnosticDirectiveMapping[] = [];
	for (
		const [policy, comment] of [
			[DiagnosticDirectivePolicy.Ignore, ignore],
			[DiagnosticDirectivePolicy.Expect, expectError],
		] as const
	) {
		if (comment) {
			const { start, end } = comment;
			mappings.push([nodeStart + start, end - start, 0, 0, policy]);
		}
	}
	return mappings;
}
