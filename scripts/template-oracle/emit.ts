import { emitParser, tsTarget } from 'monogram/emit';
import { writeFileSync } from 'node:fs';
import grammar from '../../extensions/vscode/vue.monogram.ts';
const t0 = performance.now();
const src = emitParser(grammar, tsTarget, { recovery: true });
writeFileSync(process.argv[2], src);
console.log('emitted', src.length, 'bytes', src.split('\n').length, 'lines', Math.round(performance.now() - t0), 'ms');
