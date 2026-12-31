import { SpanMapFeature, SpanMapKind } from '../../protocol.js';
import { type EventName, getDeclaredEventKeys, getEventKey } from '../../script/eventNames.js';
import type { DefineEmits } from '../../script/scriptSetupRanges.js';
import type { PieceSource } from '../../types.js';
import { names } from '../names.js';
import { mapped, mappedRange, type TsPiece } from '../tsCode.js';
import { endOfLine } from './index.js';

/** A range of code that is copied without some of its features. */
export interface FeatureRange {
	start: number;
	end: number;
	removed: number;
}

/** The features that find all places of an event. */
const placesFeatures = SpanMapFeature.References | SpanMapFeature.DocumentHighlights | SpanMapFeature.Rename;

/**
 * `key` at the name of an event in `source`, which reads `sourceText` there. TypeScript renames only what the source writes
 * as the code does, and leaves the others to the Vue language server.
 */
export function generateEventKey<Source extends PieceSource>(
	key: string,
	name: EventName,
	source: Source,
	sourceText: string | undefined,
) {
	const { start, end } = name;
	const features = getKeyFeatures(name);
	return sourceText === key
		? mapped(key, source, start, { features })
		: mappedRange(key, source, start, end, { features, kind: SpanMapKind.Atom });
}

/**
 * Leads from `key` to the property of the events with its name. In a comment, TypeScript finds the references without an
 * error for a property that is not there.
 */
export function generateEventLink(key: TsPiece): TsPiece[] {
	return [`/** @type {typeof ${names.events}.`, key, `} */ ${names.events}${endOfLine}`];
}

/** The features that the key of an event has in place of its name in the code of the user. */
function getKeyFeatures({ property }: EventName) {
	// the listeners of other components lead to the property of a type
	return property === 'type' ? placesFeatures : placesFeatures | SpanMapFeature.Definition;
}

/** Whether the name is a property of the events in the code that declares it. */
export function isDeclaredByType({ text, property }: EventName) {
	return property === 'type' && getEventKey(text) === text;
}

/**
 * The range of `name` in the code of the user, where the key of the event leads on. TypeScript takes equal strings of equal
 * types for one, so that a string leads to the events of other components and of the DOM: it does so only where there is no
 * key that `defineEmits` declares in place (`hasKey`), and not in a rename.
 */
export function getEventRange(name: EventName, hasKey: boolean): FeatureRange {
	const { start, end, isQuoted } = name;
	// with the quotes and the characters around: the end of the code before a name is a place at the name
	const around = isQuoted ? 2 : 1;
	return {
		start: start - around,
		end: end + around,
		removed: hasKey ? getKeyFeatures(name) : SpanMapFeature.Rename,
	};
}

/** The ranges of the names in the code of `<script setup>` where the keys of the events lead on. */
export function getEventRanges(defineEmits: DefineEmits | undefined): FeatureRange[] {
	if (!defineEmits) {
		return [];
	}
	const declaredKeys = getDeclaredEventKeys(defineEmits);
	const hasKey = ({ text }: EventName) => declaredKeys.has(getEventKey(text)!);
	return [
		...defineEmits.declaredNames.filter(name => !isDeclaredByType(name)),
		...defineEmits.emittedNames,
	].map(name => getEventRange(name, hasKey(name)));
}
