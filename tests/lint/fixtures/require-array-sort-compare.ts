declare const nums: number[], strs: string[], ro: readonly number[], mixed: (string | number)[], tup: [number, number];
declare const lits: ('a' | 'b')[], u: number[] | string[], notArr: { sort(): void };
export function f<T extends number[]>(t: T) {
	nums.sort(); // BAD
	nums.toSorted(); // BAD
	ro.toSorted(); // BAD
	mixed.sort(); // BAD
	tup.sort(); // BAD
	t.sort(); // BAD
	u.sort(); // ok in old: union with a string array
	strs.sort(); strs.toSorted(); notArr.sort();
	lits.sort(); // old reports: string literal union array
	nums.sort((x, y) => x - y);
	[3, 1].sort(); // BAD
}
