import { shouldReportDiagnostics } from '@volar/language-core';
import * as CompilerDOM from '@vue/compiler-dom';
import type { Code, VueCodeInformation } from '../../types';
import { codeFeatures } from '../codeFeatures';
import type { InlayHintInfo } from '../inlayHints';
import { names } from '../names';
import { asType, endOfLine, isTsLang, newLine } from '../utils';
import { Boundary } from '../utils/boundary';
import { generateCamelized } from '../utils/camelized';

export type TemplateCodegenContext = ReturnType<typeof createTemplateCodegenContext>;

/** A slot of the component itself, by a tag of the component that is given content for it. */
export interface SelfSlot {
	/** The name; `undefined` is any, of a dynamic name. */
	name: string | undefined;
	/** The type of the names by which the tag is another component, `never` if it is none. */
	registeredNames: string;
}

const directiveCommentRE = /^<!--\s*@vue-(?<name>[-\w]+)\b(?<content>[\s\S]*)-->$/;

// Reserved words can never be auto-imported bindings, and emitting them as
// bare array elements is a syntax error (#5267: `[class,]`).
const reservedWords = new Set([
	'arguments',
	'await',
	'break',
	'case',
	'catch',
	'class',
	'const',
	'continue',
	'debugger',
	'default',
	'delete',
	'do',
	'else',
	'enum',
	'eval',
	'export',
	'extends',
	'false',
	'finally',
	'for',
	'function',
	'if',
	'implements',
	'import',
	'in',
	'instanceof',
	'interface',
	'let',
	'new',
	'null',
	'package',
	'private',
	'protected',
	'public',
	'return',
	'static',
	'super',
	'switch',
	'this',
	'throw',
	'true',
	'try',
	'typeof',
	'var',
	'void',
	'while',
	'with',
	'yield',
]);

export function createTemplateCodegenContext() {
	// directive comments ---------------------------------------------------------

	const stack: {
		ignoreError?: boolean;
		expectError?: {
			token: number;
			node: CompilerDOM.CommentNode;
		};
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
						break;
					}
					case 'expect-error': {
						info.expectError = {
							token: 0,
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
		stack.push(info);
		return true;
	}

	function* exit(): Generator<Code> {
		const info = stack.pop()!;
		commentBuffer.length = 0;
		if (info.expectError !== undefined) {
			const boundary = yield* Boundary.start(
				'template',
				info.expectError.node.loc.start.offset,
				info.expectError.node.loc.end.offset,
				{
					verification: {
						shouldReport: () => info.expectError!.token === 0,
					},
				},
			);
			yield `// @ts-expect-error`;
			yield boundary.end();
			yield `${newLine}${endOfLine}`;
		}
	}

	function resolveCodeFeatures(features: VueCodeInformation): VueCodeInformation {
		if (features.verification && stack.length) {
			const data = stack[stack.length - 1]!;
			if (data.ignoreError) {
				return {
					...features,
					verification: false,
				};
			}
			if (data.expectError !== undefined) {
				return {
					...features,
					verification: {
						shouldReport: (source, code) => {
							if (shouldReportDiagnostics(features, source, code)) {
								data.expectError!.token++;
							}
							return false;
						},
					},
				};
			}
		}
		return features;
	}

	// internal variables ---------------------------------------------------------

	let variableId = 0;

	function getInternalVariable() {
		return `__VLS_${variableId++}`;
	}

	// scopes ---------------------------------------------------------------------

	class Scope extends Set<string> {
		/** The slots of the component itself that the variables have their types from. */
		selfSlots: readonly SelfSlot[] = [];
		/** What the variables of a slot are of its props: the name of one, or `undefined` for all of them. */
		slotProps: ReadonlyMap<string, string | undefined> = new Map();

		declare(...variables: string[]) {
			for (const name of variables) {
				this.add(name);
			}
		}

		end() {
			scopes.pop();
			return generateAutoImport(this);
		}
	}

	const scopes: Scope[] = [];

	function scope() {
		const scope = new Scope();
		scopes.push(scope);
		return scope;
	}

	// slots of the component itself ------------------------------------------------

	let selfSlotReads = new Set<SelfSlot>();

	/** Gives the slots that the variables read since the call have their types from. */
	function trackSelfSlots() {
		const reads = selfSlotReads = new Set();
		return () => [...reads];
	}

	/** The scope that the variable `name` of the template is of, if there is one. */
	function findScope(name: string) {
		for (let i = scopes.length - 1; i >= 0; i--) {
			if (scopes[i]!.has(name)) {
				return scopes[i];
			}
		}
	}

	/** Reads the variable `name` of the template, if there is one. */
	function readVariable(name: string) {
		findScope(name)?.selfSlots.forEach(slot => selfSlotReads.add(slot));
	}

	/** Whether the variable `name` of the template is the prop `prop` of a slot, or for `undefined`, all its props. */
	function isSlotProp(name: string, prop: string | undefined) {
		const slotProps = findScope(name)?.slotProps;
		return !!slotProps?.has(name) && slotProps.get(name) === prop;
	}

	// context accesses -----------------------------------------------------------

	/** The names the template reads from the context. */
	const contextAccesses = new Set<string>();
	/**
	 * Per name and source, the offsets of the accesses not yet listed for auto import and their source text,
	 * which may be the hyphenated name.
	 */
	const pendingAccesses = new Map<string, Map<string, Map<number, string>>>();
	const dotValueAccesses = new Set<string>();

	function accessVariable(source: string, name: string, offset?: number, dotValue = false, sourceName = name) {
		contextAccesses.add(name);
		if (offset !== undefined) {
			let map = pendingAccesses.get(name);
			if (!map) {
				pendingAccesses.set(name, map = new Map());
			}
			let arr = map.get(source);
			if (!arr) {
				map.set(source, arr = new Map());
			}
			arr.set(offset, sourceName);
		}
		if (dotValue) {
			dotValueAccesses.add(name);
		}
	}

	/**
	 * Lists the accesses that are not listed yet, at the end of `scope`. One before `scope` of a name that it declares, or
	 * that a scope around it does, waits for the end of that: here the name would read the variable, which would then never
	 * be reported as unused.
	 */
	function* generateAutoImport(scope: Scope): Generator<Code> {
		const accesses = [...pendingAccesses]
			.filter(([name]) => !scope.has(name) && !scopes.some(around => around.has(name)));
		if (!accesses.length) {
			return;
		}
		yield `// @ts-ignore${newLine}`; // #2304
		yield `[`;
		for (const [varName, map] of accesses) {
			pendingAccesses.delete(varName);
			if (!reservedWords.has(varName)) {
				for (const [source, offsets] of map) {
					for (const [offset, sourceName] of offsets) {
						yield* generateCamelized(sourceName, source, offset, codeFeatures.importCompletionOnly);
						yield `,`;
					}
				}
			}
		}
		yield `]${endOfLine}`;
	}

	// Type queries that link the reads of the bindings the template function shadows back to the setup
	// bindings; they are emitted outside of it.
	const bindingReferences: Code[] = [];

	// The keys searched for each directive whose key the syntax of the `directives` option does not show, by the
	// name the template reads it by; the type of the option resolves them.
	const unlistedDirectives = new Map<string, string[]>();

	// conditions -----------------------------------------------------------------

	// Active branch conditions; inline-handler closures replay the guards of the ones that they do not keep.
	const conditions: { text: string; replayed: boolean; names: readonly string[]; scopeDepth: number }[] = [];

	/** Adds a branch condition, which reads the variables `names` by name, in the current scope. */
	function addCondition(text: string, replayed: boolean, names: readonly string[]) {
		conditions.push({ text, replayed, names, scopeDepth: scopes.length });
	}

	// A guard reads the variables of its condition by name, which a scope within may declare again.
	function isShadowed({ names, scopeDepth }: (typeof conditions)[number]) {
		return scopes.slice(scopeDepth).some(scope => names.some(name => scope.has(name)));
	}

	function* generateConditionGuards(): Generator<Code> {
		// The conditions are checked where they are written. A replay may compare a local that its own
		// branch already narrowed, like `page === 'ellipsis'` in the `v-else` of `v-if="page === 'ellipsis' || …"`,
		// so its code is mapped, to the start of the template, with diagnostics that are never reported.
		for (const condition of conditions) {
			if (condition.replayed && !isShadowed(condition)) {
				yield [`if (!${condition.text}) throw 0${endOfLine}`, 'template', 0, {
					verification: { shouldReport: () => false },
				}];
			}
		}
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
				yield `${hoistVar} = `;
				// In JS, use the type without reading a possibly unassigned conditional variable.
				yield isTs
					? `${originalVar}!`
					: `${names.nonNull}(${asType(`typeof ${originalVar}`, scriptLang)})`;
			}
			yield endOfLine;
		}
	}

	// template refs --------------------------------------------------------------

	const templateRefs = new Map<string, { typeExp: string; offset: number }[]>();

	function addTemplateRef(name: string, typeExp: string, offset: number) {
		let refs = templateRefs.get(name);
		if (!refs) {
			templateRefs.set(name, refs = []);
		}
		refs.push({ typeExp, offset });
	}

	// others ---------------------------------------------------------------------

	const components: {
		getCtxVar: () => string;
		/** The slot `name` of the component, or for another component, the slots that its props have their types from. */
		getSelfSlots: (name: string | undefined) => readonly SelfSlot[];
	}[] = [];
	const dollarVars = new Set<string>();
	const inlayHints: InlayHintInfo[] = [];
	const generatedTypes = new Set<string>();
	// The class names in `class` attributes and bindings, which the language service links to the styles.
	const scopedClassReferences: [className: string, offset: number][] = [];
	const inheritedAttrVars = new Set<string>();
	const singleRootElTypes = new Set<string>();
	const singleRootNodes = new Set<CompilerDOM.ElementNode | null>();
	const slots: {
		name: string;
		offset?: number;
		tagRange: [number, number];
		propsVar: string;
		selfSlots: readonly SelfSlot[];
		/** Whether the props are those of a slot, as they are. */
		isPassedOn: boolean;
	}[] = [];
	const dynamicSlots: (Pick<typeof slots[number], 'propsVar' | 'selfSlots' | 'isPassedOn'> & { expVar: string })[] = [];

	return {
		getCommentInfo,
		enter,
		exit,
		resolveCodeFeatures,
		getInternalVariable,
		scopes,
		scope,
		trackSelfSlots,
		readVariable,
		isSlotProp,
		contextAccesses,
		dotValueAccesses,
		accessVariable,
		generateAutoImport,
		bindingReferences,
		unlistedDirectives,
		conditions,
		addCondition,
		generateConditionGuards,
		hoistVars,
		getHoistVariable,
		generateHoistVariables,
		templateRefs,
		addTemplateRef,
		components,
		dollarVars,
		inlayHints,
		generatedTypes,
		scopedClassReferences,
		inheritedAttrVars,
		singleRootElTypes,
		singleRootNodes,
		slots,
		dynamicSlots,
		inVFor: false,
	};
}
