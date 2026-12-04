import { type I, type T } from './cti-mod.ts'; // BAD
import { type I as I2, v } from './cti-mod.ts'; // ok
import type { Cl } from './cti-mod.ts';
let x: I | T | I2 | Cl; x; v;
