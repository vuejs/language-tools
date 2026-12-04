declare const p: Promise<void>;
declare function iter(): AsyncIterable<number>;
export async function a() {} // ok: empty
export async function b() { return 1; } // BAD
export async function c() { await p; }
export async function d() { for await (const x of iter()) { x; } }
export async function* e() { yield 1; }
export const g = async () => 1; // BAD
export const h = async () => { await p; };
export async function i() { const inner = async () => { await p; }; return inner; } // BAD
export class K {
	async m() { return 1; } // BAD
	async n() { await p; }
}
export const o = {
	async m() { return 2; }, // BAD
};
export async function q() { await using x = null; x; }
export const r = async function () { return 1; }; // BAD
export const multi = async (
	x: number,
) => x; // BAD
