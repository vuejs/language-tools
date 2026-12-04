declare const p: Promise<number>, n: number, a: any, u: unknown, up: number | Promise<number>, pl: PromiseLike<string>;
declare const th: { then(cb: (v: number) => void): void }, bad: { then: number }, nv: never;
declare function gen(): AsyncIterable<number>;
declare const sync: number[], vals: number[];
export async function f<T>(t: T, tp: T extends Promise<any> ? T : never) {
	await p; await a; await u; await up; await pl; await th; // ok
	await n; // BAD
	await bad; // BAD
	await nv; // BAD
	await t;
	await tp;
	await 1; // BAD
	await (async () => 1)();
	for await (const x of gen()) { x; }
	for await (const x of sync) { x; } // BAD
	await Promise.all([p, n]); // BAD
	await Promise.all(vals); // BAD
	await Promise.all([1, 2]); // BAD
}
