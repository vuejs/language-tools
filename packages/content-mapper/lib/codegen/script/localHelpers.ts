import { names } from '../names.js';
import type { TsPiece } from '../tsCode.js';
import { newLine } from '../writers/index.js';
import { helpers } from './helpers.js';

const referenceRE = new RegExp(`\\b${names.helpers}\\.(\\w+)`, 'g');

/**
 * The helpers that `codes` read, declared in the file, where they hide the global ones. For a generic component: what
 * a helper type gives for a type parameter is not known before the component is used, so a declaration file prints the
 * helper type by its name, and who reads the file has no global helpers. TypeScript keeps the namespace in a
 * declaration file that names one of them, and drops it from any other.
 */
export function* generateLocalHelpers(codes: readonly TsPiece[]): Generator<string> {
	const used = new Set<string>();
	for (const code of codes) {
		const text = typeof code === 'string' ? code : code.text;
		if (text?.includes(names.helpers)) {
			for (const match of text.matchAll(referenceRE)) {
				used.add(match[1]!);
			}
		}
	}
	if (used.size) {
		yield `declare namespace ${names.helpers} {${newLine}${getHelperDeclarations(used)}}${newLine}`;
	}
}

/** The declarations of the helpers `used` and of those they read, each once. */
export function getHelperDeclarations(used: Iterable<string>) {
	const declared = new Set(used);
	let declarations = ``;
	// grows while it is read
	for (const name of declared) {
		declarations += helpers[name]! + newLine;
		for (const reference of getReferences(name)) {
			declared.add(reference);
		}
	}
	return declarations;
}

const references = new Map<string, string[]>();

/** The helpers that the declaration of the helper `name` reads. */
function getReferences(name: string) {
	let result = references.get(name);
	if (!result) {
		result = helpers[name]!.match(/\b__VLS_\w+/g)?.filter(reference => reference in helpers) ?? [];
		references.set(name, result);
	}
	return result;
}
