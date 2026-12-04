declare const s: string, n: number, b: boolean, a: any, u: unknown, nv: never, nl: null, ud: undefined;
declare const big: bigint, re: RegExp, arr: string[], obj: { x: 1 }, sn: string | number, so: string | { x: 1 };
declare const e: Error, url: URL, sym: symbol, lit: 'a' | 'b', fn: () => void;
enum E { A, B }
enum S { A = 'a' }
declare function g<T>(t: T): void;
declare function h<T extends string>(t: T): void;
export function f<T, U extends number>(t: T, uu: U) {
	`${s}${n}${b}${a}${nl}${ud}${big}${re}${lit}${sn}`; // ok
	`${u}`; // BAD
	`${nv}`; // BAD
	`${arr}`; // BAD
	`${obj}`; // BAD
	`${so}`; // BAD
	`${e}${url}`;
	`${sym}`; // BAD
	`${fn}`; // BAD
	`${E.A}${S.A}`;
	`${t}`; // BAD
	`${uu}`;
	String.raw`${obj}`;
	`${s + n}`;
	`${[1, 2]}`; // BAD
	`${null as string | null}`;
	g; h;
}
