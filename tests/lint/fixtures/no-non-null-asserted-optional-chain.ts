declare const o: { a?: { b: number; f(): number } } | undefined;
export const x1 = o?.a!; // BAD
export const x2 = o?.a?.f()!; // BAD
export const x3 = (o?.a)!; // BAD
export const x4 = o?.a!.b; // ok
export const x5 = o!.a?.b;
export const x6 = o?.a?.b;
export const x7 = o!.a!.b;
