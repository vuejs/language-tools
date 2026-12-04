declare const n: number, b: bigint, a: any, s: string, u: unknown, nv: never, nb: number | bigint, ns: number | string, l: 1, bo: boolean;
enum E { A }
export function f<T extends number, V>(t: T, v: V) {
	-n; -b; -a; -nv; -nb; -l; -E.A; -t; -1; // ok
	-s; // BAD
	-u; // BAD
	-ns; // BAD
	-bo; // BAD
	-v; // BAD
	-{}; // BAD
}
