/** A list of names, or what is known of each. */
type Names = ReadonlySet<string> | ReadonlyMap<string, unknown>;

/**
 * Options whose lists are of names. A function is none, as it can be the same and have other answers, and neither is a
 * list of anything else, of which the next version has others.
 */
export type TrackableOptions<T> = {
	[K in keyof T]: [Extract<T[K], (...args: never) => unknown>] extends [never]
		? [Extract<T[K], ReadonlySet<unknown> | ReadonlyMap<unknown, unknown>>] extends [Names] ? T[K] : never
		: never;
};

/** What stands among the names that are asked for a list as a whole: its size, its order, or all of its names. */
const wholeList = '\0';

const none: readonly string[] = [];

/**
 * The names that are asked of lists of names, whatever the answers are. The lists note them (`trackOptions`): what reads a
 * list does not have to, and has no way to read it that is not noted.
 */
export class AskedNames {
	private names = none;

	add(name: string) {
		if (!this.names.length) {
			this.names = [name];
		}
		else if (!this.names.includes(name)) {
			(this.names as string[]).push(name);
		}
	}

	/**
	 * What `run` gives, and the names that it asks for, without those that a `collect` within it has. `names`: those that
	 * were asked for before, by what `run` goes on with.
	 */
	collect<T>(run: () => T, names = none): [result: T, names: readonly string[]] {
		const around = this.names;
		this.names = names;
		try {
			return [run(), this.names];
		}
		finally {
			this.names = around;
		}
	}
}

/** Makes each value of `T`. */
export type AskedSource<T> = { readonly [K in keyof T]-?: () => T[K] };

/**
 * Values that are made when they are asked for. The answers are noted, and what does not ask here has no other way to them.
 * A value that is made from other ones of this kind asks for them only then, so that what these are asked for is noted all
 * the way up.
 */
export class AskedValues<T extends object> {
	/** The values that were asked for. */
	readonly answers: Partial<T> = {};

	constructor(private source: AskedSource<T>) {}

	get<K extends keyof T>(key: K): T[K] {
		const answer = this.answers[key];
		if (answer !== undefined || key in this.answers) {
			return answer!;
		}
		return this.answers[key] = this.source[key]();
	}

	/** Whether all of `answers` are the same here: what is made from them is asked for by what takes it, too. */
	hasSame(answers: Partial<T>) {
		for (const key in answers) {
			if (!isSameData(answers[key], this.get(key))) {
				return false;
			}
		}
		return true;
	}
}

class TrackedSet implements ReadonlySet<string> {
	constructor(private source: ReadonlySet<string>, private asked: AskedNames) {}

	private get all() {
		this.asked.add(wholeList);
		return this.source;
	}

	has(name: string) {
		this.asked.add(name);
		return this.source.has(name);
	}

	get size() {
		return this.all.size;
	}

	forEach(callback: (value: string, key: string, set: ReadonlySet<string>) => void) {
		this.all.forEach(callback);
	}

	entries() {
		return this.all.entries();
	}

	keys() {
		return this.all.keys();
	}

	values() {
		return this.all.values();
	}

	[Symbol.iterator]() {
		return this.all.values();
	}
}

class TrackedMap<V> implements ReadonlyMap<string, V> {
	constructor(private source: ReadonlyMap<string, V>, private asked: AskedNames) {}

	private get all() {
		this.asked.add(wholeList);
		return this.source;
	}

	has(name: string) {
		this.asked.add(name);
		return this.source.has(name);
	}

	get(name: string) {
		this.asked.add(name);
		return this.source.get(name);
	}

	get size() {
		return this.all.size;
	}

	forEach(callback: (value: V, key: string, map: ReadonlyMap<string, V>) => void) {
		this.all.forEach(callback);
	}

	entries() {
		return this.all.entries();
	}

	keys() {
		return this.all.keys();
	}

	values() {
		return this.all.values();
	}

	[Symbol.iterator]() {
		return this.all.entries();
	}
}

/** `names`, which note in `asked` what is asked of them. */
export function trackNames(names: ReadonlySet<string>, asked: AskedNames): ReadonlySet<string> {
	return new TrackedSet(names, asked);
}

/**
 * `options` with each list of names noting in `asked` what is asked of it. The other options are as they are: they are few
 * and seldom change, and count as asked by all.
 */
export function trackOptions<T extends TrackableOptions<T>>(options: T, asked: AskedNames): T {
	const tracked: Record<string, unknown> = {};
	for (const key in options) {
		const value: unknown = options[key];
		tracked[key] = value instanceof Set
			? new TrackedSet(value, asked)
			: value instanceof Map
			? new TrackedMap(value, asked)
			: value;
	}
	return tracked as T;
}

/**
 * The names for which a list of `options` has another answer than that of `last`; `undefined` if anything else in them is
 * not the same, which counts as asked by all.
 */
export function getChangedNames<T extends TrackableOptions<T>>(last: T, options: T): ReadonlySet<string> | undefined {
	const changed = new Set<string>();
	for (const key of new Set([...Object.keys(last), ...Object.keys(options)])) {
		const a: unknown = last[key as keyof T];
		const b: unknown = options[key as keyof T];
		if (a === b) {
			continue;
		}
		if (isNames(a) && isNames(b)) {
			addChangedNames(a, b, changed);
		}
		else if (!isSameData(a, b)) {
			return;
		}
	}
	return changed;
}

/** Adds the names for which `a` and `b` have another answer to `changed`. */
export function addChangedNames(a: Names, b: Names, changed: Set<string>) {
	let isChanged = !isSameData([...a.keys()], [...b.keys()]);
	const getAnswer = (names: Names, name: string) => names instanceof Map ? names.get(name) : names.has(name);
	for (const name of [...a.keys(), ...b.keys()]) {
		if (a.has(name) !== b.has(name) || !isSameData(getAnswer(a, name), getAnswer(b, name))) {
			changed.add(name);
			isChanged = true;
		}
	}
	if (isChanged) {
		changed.add(wholeList);
	}
}

function isNames(value: unknown): value is Names {
	return value instanceof Set || value instanceof Map;
}

/**
 * Whether two values are the same plain data, in the same order; anything else is only the same as itself. `isSame`: whether
 * two objects of a kind that has a place are the same, `undefined` for others.
 */
export function isSameData(
	a: unknown,
	b: unknown,
	isSame?: (a: object, b: object) => boolean | undefined,
): boolean {
	if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) {
		return a === b;
	}
	if (Array.isArray(a)) {
		return Array.isArray(b) && isSameList(a, b, isSame);
	}
	const prototype = Object.getPrototypeOf(a);
	if (a === b && !isSame || prototype !== Object.getPrototypeOf(b)) {
		return a === b;
	}
	if (prototype === Object.prototype) {
		return isSame?.(a, b) ?? isSameFields(a, b, isSame);
	}
	if (prototype === Set.prototype || prototype === Map.prototype) {
		return isSameEntries(a as Set<unknown>, b as Set<unknown>, isSame);
	}
	return a === b;
}

function isSameFields(a: object, b: object, isSame: Parameters<typeof isSameData>[2]) {
	// a field without a value is not the same as no field; to count them takes less time than to look for each in the other
	let others = 0;
	for (const key in a) {
		others--;
		const value: unknown = a[key as never];
		const other: unknown = b[key as never];
		if (value === undefined && !(key in b)) {
			return false;
		}
		// most are no objects
		if ((value !== other || typeof value === 'object') && !isSameData(value, other, isSame)) {
			return false;
		}
	}
	for (const _ in b) {
		others++;
	}
	return !others;
}

function isSameList(a: unknown[], b: unknown[], isSame: Parameters<typeof isSameData>[2]) {
	if (a.length !== b.length) {
		return false;
	}
	for (let i = 0; i < a.length; i++) {
		if (!isSameData(a[i], b[i], isSame)) {
			return false;
		}
	}
	return true;
}

/** Of a set, each value is its own key. */
function isSameEntries<T>(a: Map<T, T> | Set<T>, b: Map<T, T> | Set<T>, isSame: Parameters<typeof isSameData>[2]) {
	if (a.size !== b.size) {
		return false;
	}
	const others = b.entries();
	for (const [key, value] of a.entries()) {
		const [otherKey, otherValue]: [T, T] = others.next().value!;
		if (!isSameData(key, otherKey, isSame) || !isSameData(value, otherValue, isSame)) {
			return false;
		}
	}
	return true;
}
