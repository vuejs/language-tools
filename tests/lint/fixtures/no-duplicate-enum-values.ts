export enum A { X = 1, Y = 1 } // BAD
export enum B { X = 'a', Y = 'a' } // BAD
export enum C { X = 1, Y = 0x1 } // BAD
export enum D { X, Y = 0 } // ok
export enum E { X = 1, Y = '1' }
export enum F { X = 1, Y = X }
