import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import { ownText } from '../names.js';
import { getStringEventNames } from '../script/eventNames.js';
import { getUnwrappedExpression } from '../script/scriptBindings.js';
import type { IRBlock, TypeScript } from '../types.js';
import { getNodeText, getStartEnd, hasSyntaxError, isStringLiteralLike } from '../typescript/nodes.js';
import {
	type ExpressionScope,
	forEachDeclarations,
	isLiteralWhitelisted,
	shouldIdentifierSkipped,
	statementsGoOn,
} from './bindingReferences.js';
import { DecodedOffsets, readCodeRuns } from './characterReferences.js';
import { repairExpression } from './expressionRepair.js';
import type {
	InlayHintInfo,
	ScopeNames,
	ScopePart,
	TemplateBlockScope,
	TemplateBlockScopeOwner,
	TemplateExpression,
	TemplateReference,
	TemplateScopeMember,
	TemplateScopeOptions,
} from './templateScope.js';
import { type AskedNames, type AskedSource, type AskedValues, trackNames } from './tracked.js';

/** A text that is parsed with the others of the template before it is read. */
export interface ListedText {
	block: IRBlock;
	text: string;
	/** Set once the list is parsed, before anything reads it. */
	ast?: ts.SourceFile;
}

export interface ExpressionOptions {
	/** The template writes the expression, as a `v-model` does. */
	isWriteBack?: boolean;
	/** The expression is a narrowing position, like the condition of a `v-if`. */
	inNarrowing?: boolean;
	/** The expression repeats the start tag at the end tag, and the start tag reports the context accesses. */
	isEndTag?: boolean;
	/** Code of blanks is no error, as the code generation completes it (an interpolation of blanks). */
	isBlankValid?: boolean;
	/** The code is the body of an inline handler, where a statement starts after the last one that ends. */
	isHandler?: boolean;
	readsAsParameters?: boolean;
}

/**
 * What the traversal of an element leaves to be read once its texts are parsed. It is data rather than a function, so that
 * what reads it can give nothing to the template but by its list (`Given`), which the next version takes as a whole. Each
 * `start` is an offset in the block.
 */
export type ScopeRead =
	| ExpressionRead
	/**
	 * An identifier the code generation references outside of an expression: a component tag, a directive, or the
	 * variable of a `v-bind` shorthand, which is a value that the template reads (`isValue`).
	 */
	| { read: 'identifier'; name: string; start: number; isValue: boolean }
	| { read: 'member'; name: string; start: number; sourceName: string }
	| { read: 'inlayHint'; hint: InlayHintInfo }
	| BlockScopeRead
	/**
	 * The names that the block scope declares. `start`: where the code is that declares them; without any, as for `$event`,
	 * the code of the block scope always reads them.
	 */
	| { read: 'names'; names: readonly string[]; start?: number }
	| ElementRead
	/** What a syntax tree decides on, between what is before and after it. */
	| ListRead;

export interface ExpressionRead {
	read: 'expression';
	code: string;
	start: number;
	/** The code before `code` in the text of `item`. */
	prefix: string;
	/** `undefined` for an identifier, which is read without a syntax tree. */
	item: ListedText | undefined;
	options: ExpressionOptions;
}

export interface BlockScopeRead {
	read: 'blockScope';
	owner: TemplateBlockScopeOwner;
	reads: readonly ScopeRead[];
}

/** An element in the element, by its number in the template. */
export interface ElementRead {
	read: 'element';
	element: number;
	start: number;
}

export interface ListRead {
	read: 'list';
	reads: readonly ScopeRead[];
}

/**
 * What an element gives to the template as a whole: there is no other way for it to give anything, and what goes over the
 * elements has a case for each kind. Each `start` is from the start of the element.
 */
export type Given =
	/** A name that the template reads. */
	| string
	| { kind: 'element'; start: number; scope: ElementScope }
	/** `start`: of a `v-for` or a slot, where the code is that declares its names. */
	| { kind: 'blockScope'; start: number | undefined; scope: TemplateBlockScope; given: readonly Given[] }
	| { kind: 'dotValueBinding'; name: string }
	/** `isDeclared`: a block scope around it declares the variable. */
	| { kind: 'variableAccess'; start: number; name: string; model: boolean; isDeclared: boolean }
	| { kind: 'inlayHint'; start: number; hint: Omit<InlayHintInfo, 'offset'> }
	| { kind: 'slotRead'; start: number; name: string }
	| { kind: 'dynamicSlotRead' };

/** What is around an element and decides on its analysis, besides the options and the names that are declared there. */
export interface ElementScopeInput {
	/** Whether the element is in the slots of a component. */
	isInComponent: boolean;
	treatTemplateAsFragment: boolean;
	/** The variables around the element that the template reads before it (`getReadVariables`). */
	readVariables: readonly string[];
}

export type ElementScopeSource = AskedSource<ElementScopeInput>;

/**
 * The analysis of an element: what the block scope around it has in it, what it gives to the template, in the order of the
 * traversal, and what it was made from besides its nodes. It is plain data that holds nothing of the source.
 */
export interface ElementScope extends ScopePart {
	given: readonly Given[];
	/** The variables of the block scopes around it that it reads, with the elements in it. */
	readVariables: readonly string[];
	/** What it asks for. */
	answers: Partial<ElementScopeInput>;
	/** The names that the block scopes around it declare. */
	namesAround: ReadonlySet<string>;
	/** The names that it asks the options and `namesAround` for, without the elements in it. */
	askedNames: readonly string[];
}

class Scope extends Set<string> implements ExpressionScope {
	constructor(private scopes: ReadonlySet<string>[]) {
		super();
	}

	declare(...names: string[]) {
		for (const name of names) {
			this.add(name);
		}
	}

	end() {
		this.scopes.pop();
	}
}

/** Where the members go: a block scope of the element, or what the one around it has in the element. */
interface MemberOwner {
	readonly part: ScopePart;
	/** The offsets in the block that have a member. */
	readonly offsets: Set<number>;
	/** The names that the members read. */
	readonly readNames: Set<string>;
	/** Those that it or a block scope around it declares, with those of the elements in it, in the order of the reads. */
	readVariables: readonly string[];
}

const noNames: ScopeNames = { declared: new Set(), locals: [] };

class BlockScope extends Scope implements MemberOwner {
	readonly part: TemplateBlockScope = {
		// known when the block scope ends
		names: noNames,
		expressions: new Map(),
		members: [],
	};
	readonly offsets = new Set<number>();
	readonly readNames = new Set<string>();
	readVariables: readonly string[] = none;
	/** The names that the code of the block scope always reads. */
	readonly alwaysRead: string[] = [];
	/** The names that this and the block scopes around it declare, which are all known when an element in it is read. */
	names?: ReadonlySet<string>;
	/** Where the code is that declares its names. */
	declaration: number | undefined;
}

const none: readonly never[] = [];

/** What the readers of all elements of a template share. The lists of `options` note what they are asked for. */
export interface ScopeReading {
	ts: TypeScript;
	options: Pick<TemplateScopeOptions, 'setupBindings' | 'setupConsts' | 'setupRefs'> & {
		dollarVars: ReadonlySet<string>;
	};
	asked: AskedNames;
	/** The analysis of an element in the one that `around` reads. */
	readElement(element: number, around: ElementScopeReader): ElementScope;
}

/**
 * Reads an element, or a style, from the syntax trees of its texts. What it is made from besides them is asked for by
 * `input`, or by a list that notes the names, and what it gives is its `ElementScope`: it has no way to what is around it,
 * nor to what is collected of the template. All offsets but those of the `reads` are from the start of the element.
 */
export class ElementScopeReader {
	private given: Given[] = [];
	/** What the block scope around the element has in it. */
	private readonly outer: MemberOwner;
	/** The names around the element, its block scopes, and the scopes of the expression that is read. */
	readonly scopes: ReadonlySet<string>[];

	constructor(
		private readonly reading: ScopeReading,
		/** Where the element starts in the block. */
		private readonly start: number,
		/** A text that has the element, and where the element starts in it. */
		private readonly text: Pick<IRBlock, 'content' | 'html'>,
		private readonly textStart: number,
		private readonly isTemplate: boolean,
		private readonly input: AskedValues<ElementScopeInput>,
		private readonly namesAround: ReadonlySet<string>,
		/** The offsets in the block that have a member in the block scope around the element. */
		offsets = new Set<number>(),
	) {
		this.scopes = [trackNames(namesAround, reading.asked)];
		this.outer = {
			part: { expressions: new Map(), members: [] },
			offsets,
			readNames: new Set(),
			readVariables: none,
		};
	}

	/** `askedNames`: those that the element was asked the options for before. */
	read(reads: readonly ScopeRead[], askedNames: readonly string[]): ElementScope {
		const [, names] = this.reading.asked.collect(() => this.readAll(reads), askedNames);
		const { part: { expressions, members }, readVariables } = this.outer;
		return {
			expressions,
			members: trim(members),
			given: trim(this.given),
			readVariables,
			answers: this.input.answers,
			namesAround: this.namesAround,
			askedNames: names.map(ownText),
		};
	}

	private readAll(reads: readonly ScopeRead[]) {
		for (const read of reads) {
			switch (read.read) {
				case 'expression': {
					this.readExpression(read.code, this.fromStart(read.start), read.prefix, read.item, read.options);
					break;
				}
				case 'identifier': {
					this.readIdentifier(read.name, this.fromStart(read.start), read.isValue);
					break;
				}
				case 'member': {
					this.record(read.name, this.fromStart(read.start), read.sourceName);
					break;
				}
				case 'inlayHint': {
					this.addInlayHint(read.hint);
					break;
				}
				case 'names': {
					const scope = this.getBlockScope()!;
					scope.declare(...read.names);
					if (read.start === undefined) {
						scope.alwaysRead.push(...read.names);
					}
					else {
						scope.declaration = this.fromStart(read.start);
					}
					break;
				}
				case 'blockScope': {
					this.readBlockScope(read.reads);
					break;
				}
				case 'element': {
					this.addElement(this.fromStart(read.start), this.reading.readElement(read.element, this));
					break;
				}
				case 'list': {
					this.readAll(read.reads);
					break;
				}
			}
		}
	}

	/** Everything that is made of the element has its offsets from here. */
	private fromStart(offset: number) {
		return offset - this.start;
	}

	// block scopes ---------------------------------------------------------------

	private getBlockScope() {
		for (let i = this.scopes.length - 1; i > 0; i--) {
			const scope = this.scopes[i]!;
			if (scope instanceof BlockScope) {
				return scope;
			}
		}
	}

	private getBlockScopes() {
		return this.scopes.filter(scope => scope instanceof BlockScope);
	}

	private getMemberOwner(): MemberOwner {
		return this.getBlockScope() ?? this.outer;
	}

	private readBlockScope(reads: readonly ScopeRead[]) {
		const scope = new BlockScope(this.scopes);
		const { given } = this;
		this.given = [];
		this.scopes.push(scope);
		this.readAll(reads);
		scope.part.names = {
			declared: new Set([...scope].map(ownText)),
			locals: withNames(withNames(scope.alwaysRead, scope.readVariables), this.getReadVariables()),
		};
		scope.part.members = trim(scope.part.members);
		scope.end();
		given.push({ kind: 'blockScope', start: scope.declaration, scope: scope.part, given: trim(this.given) });
		this.given = given;
	}

	/**
	 * The variables of the block scopes around the code that the template has read, from the outermost block scope on. A
	 * block scope hides those of its names around it: what reads one of these reads another variable.
	 */
	getReadVariables(): readonly string[] {
		let read = withNames(this.input.get('readVariables'), this.outer.readVariables);
		for (const scope of this.getBlockScopes()) {
			read = withNames(read.filter(name => !scope.has(name)), scope.readVariables);
		}
		return read;
	}

	/** The names that the block scopes around the code declare. */
	getNamesAround(): ReadonlySet<string> {
		const scope = this.getBlockScope();
		if (!scope) {
			return this.namesAround;
		}
		if (!scope.names) {
			const names = [...this.namesAround, ...this.getBlockScopes().flatMap(scope => [...scope])];
			// the elements of many versions, most of which have none around them, are kept side by side
			scope.names = names.length ? new Set(names.map(ownText)) : noNames.declared;
		}
		return scope.names;
	}

	/** The offsets in the block that have a member in the block scope around the code. */
	getMemberOffsets() {
		return this.getMemberOwner().offsets;
	}

	private addElement(start: number, scope: ElementScope) {
		const owner = this.getMemberOwner();
		owner.part.members.push(scope);
		owner.readVariables = withNames(owner.readVariables, scope.readVariables);
		this.given.push({ kind: 'element', start, scope });
	}

	// members --------------------------------------------------------------------

	private addExpression(start: number, expression: TemplateExpression) {
		this.getMemberOwner().part.expressions.set(start, expression);
	}

	/**
	 * The nearest block scope completes the name as its member, and lists it, unless a local of the expression around
	 * it declares the name: the template does not read that name, and the block scope has none to read.
	 */
	private record(
		name: string,
		offset: number,
		sourceName = name,
		places: TemplateScopeMember['places'] = [[offset, offset]],
		expressionLocals?: readonly string[],
		spelling = name,
	) {
		if (isLiteralWhitelisted(name) || name === 'require' || name.startsWith('__VLS_')) {
			return false;
		}
		let isListed = true;
		let depth = this.scopes.length - 1;
		while (depth > 0 && !(this.scopes[depth] instanceof BlockScope)) {
			if (this.scopes[depth]!.has(name)) {
				isListed = false;
			}
			depth--;
		}
		const owner = depth ? this.scopes[depth] as BlockScope : this.outer;
		const { part, offsets, readNames } = owner;
		if (isListed && !readNames.has(name)) {
			this.given.push(ownText(name));
		}
		if (!offsets.has(this.start + offset)) {
			offsets.add(this.start + offset);
			if (isListed && !readNames.has(name)) {
				readNames.add(name);
				if (this.scopes.some(scope => scope.has(name))) {
					owner.readVariables = withNames(owner.readVariables, [ownText(name)]);
				}
			}
			expressionLocals ??= this.getExpressionLocals(depth + 1);
			part.members.push({
				name: ownText(spelling),
				offset,
				sourceName: ownText(sourceName),
				places,
				...expressionLocals.length && { expressionLocals },
			});
		}
		return true;
	}

	/** The names that the scopes of an expression declare, which are those from `depth` on. */
	private getExpressionLocals(depth: number) {
		return getNames(this.scopes.slice(depth));
	}

	private addExpressionLocals(reference: TemplateReference, depth: number) {
		const expressionLocals = reference.member || reference.isObjectKey ? this.getExpressionLocals(depth) : none;
		if (expressionLocals.length) {
			reference.expressionLocals = expressionLocals;
		}
	}

	// expressions ----------------------------------------------------------------

	/** The scope of the locals of an expression. */
	scope() {
		const scope = new Scope(this.scopes);
		this.scopes.push(scope);
		return scope;
	}

	/** `item`: the code after `prefix`, or `undefined` for an identifier. */
	private readExpression(
		code: string,
		start: number,
		prefix: string,
		item: ListedText | undefined,
		{
			isWriteBack = false,
			inNarrowing = false,
			isEndTag = false,
			isBlankValid = false,
			isHandler = false,
			readsAsParameters = false,
		}: ExpressionOptions,
	) {
		const { ts } = this.reading;
		code = ownText(code);
		const references: TemplateReference[] = [];
		const runs = readCodeRuns(this.text, this.textStart + start, code);
		const offsets = new DecodedOffsets(runs, start);
		const expression: TemplateExpression = {
			code,
			runs,
			references,
			hasError: false,
			...readsAsParameters && { readsAsParameters },
		};
		this.addExpression(start, expression);
		const toSource = (offset: number) => offsets.toSource(offset);
		const sourceText = (offset: number, end: number) =>
			this.text.content.slice(this.textStart + toSource(offset), this.textStart + toSource(end));
		if (!item) {
			const local = shouldIdentifierSkipped(this, code);
			expression.references = [{
				name: code,
				offset: 0,
				end: code.length,
				isShorthand: false,
				inTypeQuery: false,
				isNewOperand: false,
				local,
				// a name may be typed before and after a keyword, as around any other expression
				member: this.record(code, start, sourceText(0, code.length))
					|| this.record('', start, '', [[start, start], [toSource(code.length), toSource(code.length)]]),
				...isHandler && { statementStart: 'handler' },
			}];
			if (!isEndTag) {
				this.addVariableAccess(code, start, local, isWriteBack);
			}
			if (!local) {
				this.readNarrowing(code, inNarrowing);
				if (code === '$slots' && this.isTemplate) {
					this.given.push({ kind: 'dynamicSlotRead' });
				}
			}
			return;
		}
		const depth = this.scopes.length;
		const scope = this.scope();
		const ast = item.ast!;
		expression.hasError = (!isBlankValid || !!code.trim())
			// an unterminated comment at the end is an error of the end of the file
			&& [...ast.statements, ast.endOfFileToken].some(node => hasSyntaxError(ts, node));
		if (inNarrowing) {
			expression.accessesProperty = accessesProperty(ts, ast);
		}
		let missingNames: ts.Node[] = [];
		if (expression.hasError) {
			const { isBroken, ...result } = repairExpression(ts, ast, prefix, code);
			({ repair: expression.repair, missingNames } = result);
			if (isBroken) {
				expression.isBroken = true;
			}
		}
		// the code that TypeScript does not take into the expression is not written
		const cut = expression.repair?.end ?? code.length;
		/** The offsets of the code from `offset` to `end`, trivia of it, that are not in a comment. */
		const getBlanks = (offset: number, end: number) => getBlankOffsets(ts, ast.text, offset, end, prefix.length);
		/** The ranges of the block that `blanks`, offsets of the code in order, are. */
		const toPlaces = (blanks: number[]) => {
			const places: [start: number, end: number][] = [];
			for (let i = 0; i < blanks.length; i++) {
				const blank = blanks[i]!;
				const offset = toSource(blank);
				const last = places.at(-1);
				if (
					last && blank === blanks[i - 1]! + 1 && offset === last[1] + 1
					&& this.text.content[this.textStart + last[1]] === code[blank - 1]
				) {
					last[1] = offset;
				}
				else {
					places.push([offset, offset]);
				}
			}
			return trim(places);
		};
		const recordMissing = (offset: number, blanks: number[], expressionLocals?: readonly string[]) =>
			this.record('', toSource(offset), '', toPlaces(blanks), expressionLocals);
		/**
		 * The offsets before the name at `offset` of the code that are its place too, after the token that ends at `pos` of
		 * the text of the syntax tree, but for the one right after a word, which a name there would go on with.
		 */
		const getBlanksBefore = (pos: number, offset: number) => {
			const from = pos - prefix.length + (/[\w$]/.test(ast.text[pos - 1] ?? '') ? 1 : 0);
			return getBlanks(Math.max(pos - prefix.length, 0), offset).filter(blank => from <= blank && blank < offset);
		};
		// the edges of the expressions and statements, by their offset in the text of the syntax tree, with the scopes of
		// the expression around them
		const edges = new Map<
			number,
			{ scopes: ReadonlySet<string>[]; statementStart?: TemplateReference['statementStart'] }
		>();
		let edgeScopes: ReadonlySet<string>[] = [];
		/** Whether a name may be typed at the end of a word: of a keyword or a number, not of a name, which goes on there. */
		const wordEnds = new Map<number, boolean>();
		/** The ends of the nodes whose last token is missing, like the name after `a.` or the type after `a as`. */
		const unfinished = new Set<number>();
		let writes: Set<ts.Node> | undefined;
		const slotsIds: ts.Identifier[] = [];
		for (const item of forEachDeclarations(ts, ast, ast, this, scope, inNarrowing)) {
			if ('edgesOf' in item) {
				const { edgesOf: node } = item;
				if (edgeScopes.at(-1) !== this.scopes.at(-1)) {
					edgeScopes = this.scopes.slice(depth);
				}
				for (const pos of [node.pos, node.end]) {
					if (!edges.has(pos)) {
						edges.set(pos, { scopes: edgeScopes });
					}
				}
				if (ts.isStatement(node) && !ts.isBlock(node)) {
					edges.get(node.pos)!.statementStart = getStatementBody(ts, node.parent, isHandler);
				}
				if (expression.hasError && endsWithMissing(node)) {
					unfinished.add(node.end);
				}
				if (/[\w$\P{ASCII}]/u.test(ast.text[node.end - 1] ?? '')) {
					// the innermost node that ends there comes last
					wordEnds.set(node.end, !ts.isIdentifier(node) && !node.forEachChild(() => true));
				}
				continue;
			}
			if ('keyPos' in item) {
				const offset = item.keyPos - prefix.length;
				const end = Math.min(item.end - prefix.length, cut);
				if (offset <= end) {
					references.push({
						name: '',
						offset,
						end,
						isShorthand: false,
						inTypeQuery: false,
						isNewOperand: false,
						local: true,
						member: false,
						isObjectKey: true,
					});
					this.addExpressionLocals(references.at(-1)!, depth);
				}
				continue;
			}
			if ('missing' in item) {
				const offset = item.pos - prefix.length;
				const end = Math.min(ts.skipTrivia(ast.text, item.pos) - prefix.length, cut);
				if (offset > end) {
					continue;
				}
				references.push({
					name: '',
					offset,
					end,
					isShorthand: false,
					inTypeQuery: false,
					isNewOperand: false,
					local: true,
					member: recordMissing(offset, getBlanks(offset, end)),
					...item.missing === 'statement'
						? { statementStart: getStatementBody(ts, item.node, isHandler) }
						: item.missing === 'item'
						? { isMissingValue: true }
						: {},
				});
				this.addExpressionLocals(references.at(-1)!, depth);
				continue;
			}
			const { id, isShorthand, isNarrowing, skipped, inTypeQuery, isNewOperand } = item;
			const name = id.text;
			if (name && getStartEnd(id, ast).start - prefix.length >= cut) {
				continue;
			}
			const offset = Math.min(getStartEnd(id, ast).start - prefix.length, cut);
			// the start of a missing name is before the trivia, which the next token ends
			const end = name ? id.end - prefix.length : Math.min(ts.skipTrivia(ast.text, id.pos) - prefix.length, cut);
			missingNames = missingNames.filter(node => node !== id);
			// the blanks before a name are its place too, but those before the key of a shorthand property or in a type
			const blanks = name && !isShorthand && !inTypeQuery ? getBlanksBefore(id.pos, offset) : [];
			const member = name
				? this.record(
					name,
					toSource(offset),
					sourceText(offset, end),
					toPlaces([...blanks, offset]),
					undefined,
					name.length === end - offset ? name : code.slice(offset, end),
				)
				: recordMissing(offset, getBlanks(offset, end));
			const reach = blanks.length && offset - blanks[0]!;
			references.push({
				name,
				offset,
				end,
				isShorthand,
				inTypeQuery,
				isNewOperand,
				local: skipped,
				member,
				...member && reach && { leading: reach },
			});
			this.addExpressionLocals(references.at(-1)!, depth);
			if (ts.isCallExpression(id.parent) && id.parent.expression === id) {
				const eventNames = [...getStringEventNames(ts, id.parent.arguments[0], ast)].map(name => ({
					...name,
					start: name.start - prefix.length,
					end: name.end - prefix.length,
				}));
				if (eventNames.length) {
					references.at(-1)!.eventNames = eventNames;
				}
			}
			const statementStart = getStatementStart(ts, id, isHandler);
			if (statementStart) {
				references.at(-1)!.statementStart = statementStart;
			}
			if (!name && ts.isPropertyAssignment(id.parent) && id.parent.initializer === id) {
				references.at(-1)!.isMissingValue = true;
			}
			if (!isEndTag) {
				writes ??= collectWrites(ts, ast, isWriteBack);
				this.addVariableAccess(name, toSource(offset), skipped, writes.has(id));
			}
			if (!skipped) {
				this.readNarrowing(name, isNarrowing || inTypeQuery);
				if (name === '$slots' && this.isTemplate && !isEndTag) {
					slotsIds.push(id);
				}
			}
		}
		if (isHandler) {
			// The name of a statement being typed after the blanks that end the code, which reads it as is: nothing.
			// A statement starts at the start of the code and after one that ends.
			const last = ast.statements.at(-1);
			const offset = last ? last.end - prefix.length : 0;
			if (offset <= cut && statementsGoOn(ts, ast, ast.statements)) {
				references.push({
					name: '',
					offset,
					end: cut,
					isShorthand: false,
					inTypeQuery: false,
					isNewOperand: false,
					local: true,
					member: recordMissing(offset, getBlanks(offset, cut)),
					statementStart: 'handler',
				});
				this.addExpressionLocals(references.at(-1)!, depth);
			}
		}
		// The places around the expressions and statements that no name takes, as before a number and after an expression.
		const taken = new Set<number>();
		for (const { member, offset, leading = 0, end } of references) {
			for (let place = offset - leading; member && place <= end; place++) {
				taken.add(place);
			}
		}
		for (const [pos, { scopes, statementStart }] of edges) {
			const from = pos - prefix.length;
			if (from < 0 || from > cut || unfinished.has(pos)) {
				continue;
			}
			const end = Math.min(ts.skipTrivia(ast.text, pos) - prefix.length, cut);
			const blanks = getBlanks(from, end)
				.filter(blank => !taken.has(blank) && (blank > from || wordEnds.get(pos) !== false));
			if (blanks.length) {
				const expressionLocals = getNames(scopes);
				references.push({
					name: '',
					offset: blanks[0]!,
					end: blanks.at(-1)!,
					isShorthand: false,
					inTypeQuery: false,
					isNewOperand: false,
					local: true,
					member: recordMissing(blanks[0]!, blanks, expressionLocals),
					...expressionLocals.length && { expressionLocals },
					...statementStart && { statementStart },
				});
			}
		}
		scope.end();
		expression.references = trim(references);
		if (missingNames.length) {
			// after the blanks, which are the place of the name too
			expression.missingNames = missingNames.map(({ pos }) =>
				Math.min(pos + /^\s*/.exec(ast.text.slice(pos))![0].length - prefix.length, cut)
			);
		}
		if (slotsIds.length) {
			this.readSlots(ast, slotsIds, offset => toSource(offset - prefix.length));
		}
	}

	/**
	 * Each read of `$slots` by a static name is a slot of the component; any other use leaves its slots unlisted.
	 * `toSource`: the offset in the source of an offset in the code of `ast`.
	 */
	private readSlots(ast: ts.SourceFile, ids: ts.Identifier[], toSource: (offset: number) => number) {
		const { ts } = this.reading;
		const unread = new Set(ids);
		const visit = (node: ts.Node) => {
			if (
				(ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node))
				&& ts.isIdentifier(node.expression)
				&& unread.has(node.expression)
			) {
				const key = ts.isPropertyAccessExpression(node) ? node.name : node.argumentExpression;
				if (ts.isPropertyAccessExpression(node) ? ts.isIdentifier(key) : isStringLiteralLike(ts, key)) {
					unread.delete(node.expression);
					const quote = ts.isPropertyAccessExpression(node) ? 0 : 1;
					const keyText = getNodeText(key, ast);
					this.given.push({
						kind: 'slotRead',
						start: toSource(getStartEnd(key, ast).start + quote),
						name: ownText(keyText.slice(quote, keyText.length - quote)),
					});
				}
			}
			node.forEachChild(visit);
		};
		visit(ast);
		if (unread.size) {
			this.given.push({ kind: 'dynamicSlotRead' });
		}
	}

	/** A setup binding that a narrowing position or a type query reads: the code generation reads its `.value`. */
	private readNarrowing(name: string, isNarrowing: boolean) {
		const { setupBindings, setupConsts, setupRefs } = this.reading.options;
		if (isNarrowing && setupBindings.has(name) && !setupConsts.has(name) && !setupRefs.has(name)) {
			this.given.push({ kind: 'dotValueBinding', name });
		}
	}

	private readIdentifier(name: string, start: number, isValue: boolean) {
		name = ownText(name);
		const reference: TemplateReference = {
			name,
			offset: 0,
			end: name.length,
			isShorthand: false,
			inTypeQuery: false,
			isNewOperand: false,
			local: shouldIdentifierSkipped(this, name),
			member: false,
		};
		this.addExpression(start, { code: name, references: [reference], hasError: false });
		if (isValue) {
			this.addVariableAccess(name, start, reference.local, false);
		}
		const { setupBindings, setupConsts, setupRefs, dollarVars } = this.reading.options;
		if (setupConsts.has(name) || reference.local || setupRefs.has(name)) {
			return;
		}
		if (setupBindings.has(name) || !dollarVars.has(name)) {
			reference.member = this.record(name, start);
		}
	}

	/**
	 * A read of the template of a name that the expression does not declare. A `local` name is a variable when a `v-for`
	 * or a slot around the read declares it; otherwise it is the expression's own, or a global like `Math`.
	 */
	private addVariableAccess(name: string, start: number, local: boolean, model: boolean) {
		if (!this.isTemplate || this.reading.options.dollarVars.has(name)) {
			return;
		}
		if (local) {
			let depth = this.scopes.length - 1;
			while (depth >= 0 && !this.scopes[depth]!.has(name)) {
				depth--;
			}
			const scope = this.scopes[depth];
			if (!scope || depth && !(scope instanceof BlockScope && scope.declaration !== undefined)) {
				return;
			}
		}
		this.given.push({ kind: 'variableAccess', start, name, model, isDeclared: local });
	}

	private addInlayHint({ offset, label, tooltip, ...hint }: InlayHintInfo) {
		this.given.push({
			kind: 'inlayHint',
			start: this.fromStart(offset),
			hint: { ...hint, label: ownText(label), ...tooltip !== undefined && { tooltip: ownText(tooltip) } },
		});
	}
}

/** Whether the last token of `node` is a name that the code misses. */
function endsWithMissing(node: ts.Node) {
	for (let last: ts.Node | undefined = node; last;) {
		node = last;
		last = undefined;
		node.forEachChild(child => {
			last = child;
		});
	}
	return node.pos === node.end;
}

/** `names` with those of `others` that are not among them. */
function withNames(names: readonly string[], others: readonly string[]) {
	const more = others.filter(name => !names.includes(name));
	return more.length ? [...names, ...more] : names;
}

/** `list` without the room for more that a list has once it has grown. */
function trim<T>(list: readonly T[]): T[] {
	return list.slice();
}

function getNames(scopes: readonly ReadonlySet<string>[]): readonly string[] {
	// most expressions declare none
	return scopes.some(scope => scope.size) ? [...new Set(scopes.flatMap(scope => [...scope]))] : none;
}

/** The body whose statement the identifier `id` is the start of, if the identifier is the whole statement. */
function getStatementStart(ts: TypeScript, id: ts.Node, isHandler: boolean): TemplateReference['statementStart'] {
	if (!ts.isExpressionStatement(id.parent) || id.parent.expression !== id) {
		return;
	}
	return getStatementBody(ts, id.parent.parent, isHandler);
}

/** The body that holds the statements of `node`. */
function getStatementBody(ts: TypeScript, node: ts.Node, isHandler: boolean): TemplateReference['statementStart'] {
	for (; !ts.isSourceFile(node); node = node.parent) {
		if (ts.isFunctionLikeDeclaration(node)) {
			return node.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.AsyncKeyword)
				? 'async function'
				: 'function';
		}
	}
	return isHandler ? 'handler' : undefined;
}

/**
 * The offsets of the trivia from `start` to `end` that are not in a comment, which a line comment is up to its line break.
 * Both are offsets after the first `prefix` chars of `text`.
 */
function getBlankOffsets(ts: TypeScript, text: string, start: number, end: number, prefix: number) {
	const offsets = [start];
	if (start === end) {
		return offsets;
	}
	const slash = text.indexOf('/', start + prefix);
	const comments = slash >= 0 && slash < end + prefix
		? [
			...ts.getTrailingCommentRanges(text, start + prefix) ?? [],
			...ts.getLeadingCommentRanges(text, start + prefix) ?? [],
		]
		: [];
	for (let offset = start + 1; offset <= end; offset++) {
		const pos = offset + prefix;
		if (
			!comments.some(comment =>
				pos > comment.pos
				&& (pos < comment.end || pos === comment.end && comment.kind === ts.SyntaxKind.SingleLineCommentTrivia)
			)
		) {
			offsets.push(offset);
		}
	}
	return offsets;
}

function accessesProperty(ts: TypeScript, ast: ts.SourceFile) {
	const visit = (node: ts.Node): boolean =>
		ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node) || !!node.forEachChild(visit);
	return !!ast.forEachChild(visit);
}

/**
 * The nodes that an expression writes, without the `!`, `as` or parentheses around them: the targets of its assignments,
 * increments and decrements, and itself where the template writes it (`isWriteBack`).
 */
function collectWrites(ts: TypeScript, ast: ts.SourceFile, isWriteBack: boolean) {
	const writes = new Set<ts.Node>();
	const statement = isWriteBack ? ast.statements[0] : undefined;
	if (statement && ts.isExpressionStatement(statement)) {
		writes.add(getUnwrappedExpression(ts, statement.expression));
	}
	ast.forEachChild(function visit(node) {
		if (
			ts.isBinaryExpression(node)
			&& node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment
			&& node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
		) {
			writes.add(getUnwrappedExpression(ts, node.left));
		}
		else if (
			(ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node))
			&& (node.operator === ts.SyntaxKind.PlusPlusToken || node.operator === ts.SyntaxKind.MinusMinusToken)
		) {
			writes.add(getUnwrappedExpression(ts, node.operand));
		}
		node.forEachChild(visit);
	});
	return writes;
}
