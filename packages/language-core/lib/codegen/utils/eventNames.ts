import type { Code, IRBlock, TextRange, VueCodeInformation } from '../../types';
import { codeFeatures } from '../codeFeatures';
import { generateCamelized } from './camelized';
import { endOfLine, identifierRE } from './index';
import { toStringLiteral } from './stringLiteral';

/**
 * The name of an event as a property that all its places have in common: `@my-event`, `@myEvent` and `emit('my-event')`
 * lead to `myEvent`, and `update:foo` to `update$foo`. TypeScript finds the references of a property by its name, so
 * `__VLS_EventKey` has to write the same. None for a name that no identifier can be made of.
 */
export function getEventKey(
	name: string,
	source: string,
	offset: number,
): Code[] | undefined {
	// the name of the model stays, so that a new name for its event alone would break it
	const features = name.startsWith('update:') ? codeFeatures.navigationWithoutRename : codeFeatures.navigation;
	const codes = [...generateCamelized(name, source, offset, features)]
		.map((code): Code => typeof code === 'string' ? code : [code[0].replace(/:/g, '$'), code[1], code[2], code[3]]);
	return identifierRE.test(getText(codes)) ? codes : undefined;
}

function getText(codes: Code[]) {
	return codes.map(code => typeof code === 'string' ? code : code[0]).join('');
}

/** The type that declares the events `names` of `block` as properties, each with the names that it is written by. */
export function* generateEventDeclarations(names: TextRange[], block: IRBlock): Generator<Code> {
	// `myEvent` beside `my-event`: a listener of one of them is one of both
	const declarations = new Map<string, { keys: Code[][]; texts: Set<string> }>();
	for (const { start, end } of names) {
		const text = block.content.slice(start, end);
		const key = getEventKey(text, block.name, start);
		if (key) {
			const keyText = getText(key);
			const declaration = declarations.get(keyText) ?? { keys: [], texts: new Set() };
			declaration.keys.push(key);
			declaration.texts.add(text);
			declarations.set(keyText, declaration);
		}
	}
	yield `{ `;
	for (const { keys, texts } of declarations.values()) {
		for (const key of keys) {
			yield* key;
			yield `: ${[...texts].map(toStringLiteral).join(` | `)}; `;
		}
	}
	yield `}`;
}

/**
 * Leads from each of `keys` to the property of the variable `target` with its name. In a comment, TypeScript finds the
 * references without an error for a property that is not there.
 */
export function* generateEventLinks(keys: Code[][], target: string): Generator<Code> {
	if (!keys.length) {
		return;
	}
	yield `/** @type {[`;
	for (const key of keys) {
		yield `typeof ${target}.`;
		yield* key;
		yield `, `;
	}
	yield `]} */ ${target}${endOfLine}`;
}

/** The name of an event in a string, and the features that lead from there. */
export interface EventString extends TextRange {
	navigation: VueCodeInformation['navigation'];
}

/**
 * A string of `emit` with the name of an event. TypeScript takes equal strings of equal types for one, so that they lead
 * to the events of other components: only where no declaration in the code is linked to the name, and not in a rename.
 */
export function getEventString(range: TextRange, isDeclared: boolean): EventString {
	return { ...range, navigation: isDeclared ? undefined : codeFeatures.navigationWithoutRename.navigation };
}

/** `codes` with the navigation of `strings` in `source` instead of their own. */
export function* generateWithEventStrings(
	codes: Iterable<Code>,
	source: string,
	strings: EventString[],
): Generator<Code> {
	if (!strings.length) {
		yield* codes;
		return;
	}
	const sorted = [...strings].sort((a, b) => a.start - b.start);
	for (const code of codes) {
		if (typeof code === 'string' || code[1] !== source || !code[3].navigation) {
			yield code;
			continue;
		}
		const [text, , offset, features] = code;
		const { __combineToken: _, ...stringFeatures } = features;
		const end = offset + text.length;
		let start = offset;
		for (const { navigation, ...string } of sorted) {
			// with the characters around the quotes: the end of the code before a string is a place at the string
			const stringStart = Math.max(start, string.start - 2);
			const stringEnd = Math.min(end, string.end + 2);
			if (stringStart >= stringEnd) {
				continue;
			}
			if (stringStart > start) {
				yield [text.slice(start - offset, stringStart - offset), source, start, features];
			}
			yield [
				text.slice(stringStart - offset, stringEnd - offset),
				source,
				stringStart,
				{ ...stringFeatures, navigation },
			];
			start = stringEnd;
		}
		if (start < end || !text) {
			yield [text.slice(start - offset), source, start, features];
		}
	}
}
