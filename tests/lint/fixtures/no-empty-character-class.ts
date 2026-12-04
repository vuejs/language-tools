export const a = /^abc[]/; // BAD
export const b = /foo[]bar/u; // BAD
export const ok = [/^abc[a-z]/, /\[]/, /[\]]/, /[[]/, /^abc/]; // ok
