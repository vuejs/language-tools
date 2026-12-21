import { names } from '../names.js';
import type { TsPiece } from '../tsCode.js';
import { asType, endOfLine, newLine } from '../writers/index.js';
import { helpers } from './helpers.js';

// a helper, or the type of the values with the one that is read of it (`getHelperValue`)
const referenceRE = new RegExp(`\\b${names.helpers}\\.(\\w+)(?:\\)\\.(\\w+))?`, 'g');

// what the generated code of a generic component has in its namespace of the helpers besides copies of them
const ownSetup = `__VLS_OwnSetup`;
const values = `__VLS_Values`;

/**
 * The setup function of a generic component, as the template of the component reads it, where the name of the function
 * is that of the scope of the generated code.
 */
export const ownSetupType = `${names.helpers}.${ownSetup}`;

/** The type of the helpers that are values. */
const helperValuesType = `${names.helpers}.${values}`;

/**
 * The variable of the helpers that are values, by the name of their namespace, for the scope of the generated code. The
 * namespace has types only: one with a value is a value itself, which TypeScript lists in the code of the user.
 */
export function* generateHelperValues(lang: string): Generator<string> {
	yield `const ${names.helpers} = ${asType(helperValuesType, lang)}${endOfLine}`;
	yield `void ${names.helpers}${endOfLine}`;
}

/** The helper `name`, a value, for code that is not in the scope of the generated code. */
export function getHelperValue(name: string, lang: string): string {
	return `(${asType(helperValuesType, lang)})${name.slice(names.helpers.length)}`;
}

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
				used.add(match[2] ?? match[1]!);
				if (match[2]) {
					used.add(values);
				}
			}
		}
	}
	const readsOwnSetup = used.delete(ownSetup);
	if (!used.delete(values) && !readsOwnSetup && !used.size) {
		return;
	}
	yield `declare namespace ${names.helpers} {${newLine}`;
	if (readsOwnSetup) {
		yield `type ${ownSetup} = typeof ${names.handle}${endOfLine}`;
	}
	const declared = [...getReferencedHelpers(used)];
	const isType = (name: string) => name.startsWith(`__VLS_`);
	yield `interface ${values} {${newLine}`;
	for (const name of declared.filter(name => !isType(name))) {
		yield helpers[name]! + newLine;
	}
	yield `}${newLine}`;
	for (const name of declared.filter(isType)) {
		yield helpers[name]! + newLine;
	}
	yield `}${newLine}`;
}

/** The declarations of the helper types `used` and of those they read, each once. */
export function getHelperDeclarations(used: Iterable<string>) {
	return [...getReferencedHelpers(used)].map(name => helpers[name]! + newLine).join(``);
}

/** The helpers `used` and those that their declarations read. */
function getReferencedHelpers(used: Iterable<string>) {
	const result = new Set(used);
	// grows while it is read
	for (const name of result) {
		for (const reference of getReferences(name)) {
			result.add(reference);
		}
	}
	return result;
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
