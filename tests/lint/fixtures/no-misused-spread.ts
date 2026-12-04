declare const s: string, arr: number[], p: Promise<number>, fn: () => void, m: Map<string, number>, set: Set<number>;
declare const obj: { a: 1 }, sa: string | number[], it: Iterable<number>, lit: 'abc';
class C { x = 1; m() {} }
declare const c: C, a: any, u: unknown;
const fnp = Object.assign(() => {}, { x: 1 });
export function f() {
	[...s]; // BAD
	[...lit]; // BAD
	Math.max(...s); // BAD
	[...arr]; [...m]; [...set]; [...it];
	({ ...obj }); ({ ...a }); ({ ...u as {} });
	({ ...s }); // ok in old: string spread in object not reported
	({ ...arr }); // BAD
	({ ...p }); // BAD
	({ ...fn }); // BAD
	({ ...fnp }); // BAD
	({ ...m }); // BAD
	({ ...set }); // BAD
	({ ...c }); // BAD
	({ ...C }); // BAD
	[...sa]; // BAD
	({ ...(Math.random() ? obj : undefined) });
}
