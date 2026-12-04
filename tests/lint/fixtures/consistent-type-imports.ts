import { I } from './cti-mod.ts'; // BAD
import { Cl, v } from './cti-mod.ts'; // BAD
import { Cl as Cl2, T } from './cti-mod.ts'; // BAD
import { type I as I2, Cl as Cl3 } from './cti-mod.ts'; // BAD
import Def from './cti-mod.ts'; // BAD
import * as ns from './cti-mod.ts'; // BAD
import * as ns2 from './cti-mod.ts'; // ok
import Def2, { v as v2 } from './cti-mod.ts'; // BAD
import { Cl as Cl4 } from './cti-mod.ts';
import { Cl as Cl5 } from './cti-mod.ts';
import { Cl as Cl6 } from './cti-mod.ts'; // BAD
import type { I as I3 } from './cti-mod.ts';
import { Cl as Unused } from './cti-mod.ts';
import { Cl as Cl7 } from './cti-mod.ts';  // BAD
import { Cl as Cl8 } from './cti-mod.ts';

let x1: I; let x2: Cl; let x3: Cl2 | T; let x4: I2 | Cl3; let x5: Def; let x6: ns.I; let x7: Def2;
v; v2; ns2.v; new Cl4(); let x8: typeof Cl6; x8;
export { Cl5 };
export class Impl implements Cl7 { y = 1 }
export class Sub extends Cl8 {}
x1; x2; x3; x4; x5; x6; x7; let x9: I3; x9;
