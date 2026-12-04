export function f() {
	let a: number | undefined; // BAD
	let b: number | undefined; // ok
	b = 1;
	let c: number[] | undefined;
	[...c] = [1];
	let d; // BAD (read in the return below)
	var e: string | undefined; // BAD
	let g = 1;
	let h: number | undefined;
	({ h } = { h: 1 });
	let i: number;
	for (i of [1]) {}
	let j = 0; j++;
	return [a, b, c, e, g, h, i, j, d];
}
declare let amb: number;
export const z = amb;
