declare const arr: number[], tup: [1, 2], obj: Record<string, number>, u: number[] | string[], mix: number[] | Record<string, number>;
declare const ro: readonly number[];
export function f<T extends number[]>(t: T) {
	delete arr[0]; // BAD
	delete tup[0]; // BAD
	delete u[0]; // BAD
	delete t[0]; // BAD
	delete obj.x; delete obj['y']; // ok
	delete mix[0];
	delete (arr as any)[0];
	delete (ro as number[])[1]; // BAD
}
