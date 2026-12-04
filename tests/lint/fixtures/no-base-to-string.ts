declare const obj: { x: 1 }, s: string, n: number, e: Error, re: RegExp, a: any, u: unknown;
declare const objs: { x: 1 }[], nums: number[], mixed: string | { x: 1 }, d: Date, m: Map<string, number>;
class C {}
class D { toString() { return 'd'; } }
declare const c: C, dd: D, f: () => void, sym: symbol;
export function test<T, V extends { x: 1 }>(t: T, v: V) {
	`${obj}`; // BAD
	'' + obj; // BAD
	obj + ''; // BAD
	let x = ''; x += obj; // BAD
	obj.toString(); // BAD
	obj.toLocaleString(); // BAD
	String(obj); // BAD
	objs.join(); // BAD
	nums.join(); s.toString(); n.toString(); e.toString(); re.toString(); a.toString(); String(u); // ok
	`${mixed}`; // BAD
	`${d}${m}`; // BAD
	`${c}`; // BAD
	`${dd}`;
	`${f}`;
	`${t}`;
	`${v}`; // BAD
	`${[obj]}`; // BAD
	`${[1, 's']}`;
	`${{}}`; // BAD
	`${sym.toString()}`;
	x;
}
