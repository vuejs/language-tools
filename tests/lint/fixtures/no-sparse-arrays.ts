declare let a: number, b: number;
export const x = [1, , 2]; // BAD
export const y = [, 1]; // BAD
export const ok1 = [1, 2,];
[, b] = [a, b]; // ok: destructuring target
[a, , b] = [1, 2, 3];
export const [, c] = [1, 2];
export const nested = [[1, , 2]]; // BAD
