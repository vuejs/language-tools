declare const arr: number[], tup: [1, 2], ro: readonly string[], obj: Record<string, number>, u: number[] | string[], mix: number[] | { a: 1 };
export function f<T extends string[]>(t: T) {
	for (const k in arr) { k; } // BAD
	for (const k in tup) { k; } // BAD
	for (const k in ro) { k; } // BAD
	for (const k in u) { k; } // BAD
	for (const k in t) { k; } // BAD
	for (const k in obj) { k; } // ok
	for (const k in mix) { k; } // BAD
	for (const k of arr) { k; }
}
