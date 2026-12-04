declare const p: string, fl: string;
export const a = new RegExp('['); // BAD
export const b = RegExp('a', 'z'); // BAD
export const c = new RegExp('a', 'gg'); // BAD
export const d = new RegExp(`(`); // BAD
export const e = new RegExp('\\p{L}', 'u'); // ok
export const f = new RegExp('[', fl);
export const g = new RegExp(p);
export const h = new RegExp('a+', 'gi');
function local() { const RegExp = (s: string) => s; return RegExp('['); }
local;
