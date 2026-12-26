// ROUNDS=… MODE=keys|profile|full node openafter.mjs <checkout with test-workspace> <vue> <built content mappers>…
// What opening a file costs after 52 runs on the file before it: keys = letters typed (as speed.mjs), profile = the last 12 of them under the profiler (exactly speed.mjs), full = 52 times opened anew, the same work for every version.
import * as fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { Session } from 'node:inspector/promises'; const [, me, M, V, ...Cs] = process.argv; const { MODE } = process.env; const med = a => [...a].sort((x, y) => x - y)[a.length >> 1];
if (process.env.ONE) {
	const C = Cs[0]; const { createContentMapper } = await import(C + '/lib/mapper/contentMapper.js'); const D = await import(C + '/node_modules/@vue/compiler-dom/dist/compiler-dom.cjs.js');
	const create = () => { const m = createContentMapper({ name: 'test' }); m.openProject({ projectHandle: 'p', configFileName: M + '/test-workspace/tsc/tsconfig.json', compilerOptions: {}, languageFeatures: true }); return m; }; const mapper = create(); let cpu = 0, main = 0, n = 0;
	for (const f of fs.readdirSync(V)) {
		let t = fs.readFileSync(V + '/' + f, 'utf8'), x; try { x = D.parse(t, { parseMode: 'sfc', isNativeTag: () => true, isPreTag: () => true, comments: true, onError() {} }).children.find(x => x.tag === 'template'); } catch {} if (!x || x.props.some(p => p.name === 'lang')) continue;
		const b = x.innerLoc.source, at = [...b.matchAll(/\{\{\s*[\w.]+|[:@][\w.-]+="[\w.]+/g)].map(m => m.index + m[0].length); if (at.length < 3 || b.split('\n').length < 150) continue; let p = x.innerLoc.start.offset + at[at.length >> 1];
		const run = m => m.transform({ projectHandle: 'p', fileName: '/x/' + f, content: t }); const key = () => { t = t.slice(0, p) + 'x' + t.slice(p); p++; run(MODE === 'full' ? create() : mapper); };
		const c = process.cpuUsage(), h = process.threadCpuUsage(); run(mapper); const u = process.cpuUsage(c), v = process.threadCpuUsage(h); cpu += (u.user + u.system) / 1000; main += (v.user + v.system) / 1000; n++;
		for (let i = 0; i < 40; i++) key(); let s; if (MODE === 'profile') { s = new Session(); s.connect(); await s.post('Profiler.enable'); await s.post('Profiler.setSamplingInterval', { interval: 100 }); await s.post('Profiler.start'); } for (let i = 0; i < 12; i++) key(); if (s) { await s.post('Profiler.stop'); s.disconnect(); }
	}
	console.log(JSON.stringify({ cpu, main, n })); process.exit();
}
const all = {}; for (let r = 0; r < +(process.env.ROUNDS ?? 5); r++) for (const C of r % 2 ? [...Cs].reverse() : Cs) (all[C] ??= []).push(JSON.parse(execFileSync(process.execPath, [me, M, V, C], { env: { ...process.env, ONE: '1' }, encoding: 'utf8' })));
for (const C of Cs) console.log('AFTER', MODE, C.split('/').slice(-3)[0], 'files', all[C][0].n, 'cpu median', med(all[C].map(x => x.cpu)).toFixed(0), 'main thread median', med(all[C].map(x => x.main)).toFixed(0), 'rounds cpu', all[C].map(x => x.cpu.toFixed(0)).join(' '), 'main', all[C].map(x => x.main.toFixed(0)).join(' '));
