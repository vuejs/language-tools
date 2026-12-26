// node --expose-gc mem.mjs <checkout> <vue dir> : heapUsed after gc with 16 files kept (opened), and after 200 letters typed in each of 4 of them, each at another place
import * as fs from 'node:fs'; const [, , M, V] = process.argv; const { createContentMapper } = await import(M + '/packages/content-mapper/lib/mapper/contentMapper.js');
const mapper = createContentMapper({ name: 'test' }); mapper.openProject({ projectHandle: 'p', configFileName: M + '/test-workspace/tsc/tsconfig.json', compilerOptions: {}, languageFeatures: true });
const heap = () => { for (let i = 0; i < 4; i++) gc(); return process.memoryUsage().heapUsed / 1e6; };
const files = fs.readdirSync(V).map(f => [f, fs.readFileSync(V + '/' + f, 'utf8')]).filter(([, t]) => t.includes('<template') && !/<template[^>]*lang=/.test(t)).sort((a, b) => b[1].length - a[1].length).slice(4, 20);
const run = (f, t) => mapper.transform({ projectHandle: 'p', fileName: '/x/' + f, content: t });
run('w.vue', '<template><a :b="c">{{ d }}</a></template>'); const h0 = heap(); for (const [f, t] of files) run(f, t); const h1 = heap();
for (const file of files.slice(6, 10)) { let [f, t] = file; const at = () => [...t.matchAll(/\{\{\s*[\w.]+|[:@][\w.-]+="[\w.]+/g)].map(m => m.index + m[0].length); for (let i = 0; i < 200; i++) { const a = at(), p = a[i * 37 % a.length]; t = t.slice(0, p) + 'x' + t.slice(p); run(f, t); } }
const h2 = heap(); console.log(`empty ${h0.toFixed(1)} MB; 16 files +${(h1 - h0).toFixed(1)} MB; after 4 x 200 letters +${(h2 - h0).toFixed(1)} MB; chars of the files ${files.reduce((s, [, t]) => s + t.length, 0)}`); process.exit();
