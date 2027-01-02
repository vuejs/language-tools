import type * as CompilerDOM from '@vue/compiler-dom';
import type { IRTemplate } from '../types.js';
import type { ElementScope, ElementScopeInput, Given } from './elementScope.js';
import type { NodeMatcher } from './sameNodes.js';
import type { ScopePart, ScopePartOwner, TemplateScopeOptions } from './templateScope.js';
import { addChangedNames, type AskedValues, getChangedNames } from './tracked.js';

interface Version {
	options: TemplateScopeOptions;
	ast: CompilerDOM.RootNode;
	scopes: ReadonlyMap<ScopePartOwner, ScopePart>;
}

/** The analysis of the elements of a version of the template: of those of the last version whose input is the same. */
export interface ElementScopes {
	get(
		node: ScopePartOwner,
		input: AskedValues<ElementScopeInput>,
		namesAround: ReadonlySet<string>,
	): ElementScope | undefined;
	/** All elements of the version have their analysis. */
	end(scopes: ReadonlyMap<ScopePartOwner, ScopePart>): void;
}

export type TemplateScopeReuse = ReturnType<typeof createTemplateScopeReuse>;

/**
 * Keeps the scope analysis of the elements of the template of a file for its next version, which takes that of an element
 * where all that it is made from is the same, but for how far the element is from the start of the template: its nodes,
 * what is around it (`ElementScopeInput`), and what it asks the options and the names around it for, which is noted as it
 * asks (`AskedNames`).
 */
export function createTemplateScopeReuse(nodeMatcher: NodeMatcher) {
	let last: Version | undefined;
	return { start };

	/** `undefined` for a template of a language or a format whose nodes are not at one place of the text each. */
	function start({ ast, html, blanks }: IRTemplate, options: TemplateScopeOptions): ElementScopes | undefined {
		if (!ast) {
			// one that does not compile, as it is being typed: the next one goes on from the last one that did
			return;
		}
		if (html || blanks?.length) {
			last = undefined;
			return;
		}
		const changedNames = last && getChangedNames(last.options, options);
		const kept = new Map<ScopePartOwner, ElementScope>();
		if (last && changedNames) {
			for (const { node, last: lastNode } of nodeMatcher.match(last.ast, ast)) {
				const scope = last.scopes.get(lastNode as ScopePartOwner);
				if (scope) {
					kept.set(node as ScopePartOwner, scope as ElementScope);
				}
			}
		}
		const taken = new Set<ElementScope>();
		return {
			get(node, input, namesAround) {
				const scope = kept.get(node);
				if (!scope || !input.hasSame(scope.answers)) {
					return;
				}
				const changed = new Set(changedNames);
				addChangedNames(scope.namesAround, namesAround, changed);
				if (changed.size && asksFor(scope, changed)) {
					return;
				}
				if (taken.has(scope)) {
					// of two elements that are the same, each has its own
					return { ...scope };
				}
				taken.add(scope);
				return scope;
			},
			end(scopes) {
				last = { options, ast, scopes };
			},
		};
	}
}

/** Whether the analysis of an element, or of one in it, asks for one of `names`. */
function asksFor({ askedNames, given }: ElementScope, names: ReadonlySet<string>): boolean {
	return askedNames.some(name => names.has(name)) || given.some(function asks(item: Given): boolean {
		return typeof item !== 'string' && (
			item.kind === 'element'
				? asksFor(item.scope, names)
				: item.kind === 'blockScope' && item.given.some(asks)
		);
	});
}
