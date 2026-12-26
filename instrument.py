import re,sys
for d in sys.argv[1:]:
    p=d+'/packages/content-mapper/lib/codegen/template/reuse.js'; s=open(p).read()
    s,n=re.subn(r'function matchRecords\(last, version\) \{', 'function matchRecords(last, version) { const t0 = performance.now(); try { return matchRecords0(last, version); } finally { (globalThis.__M ??= []).push(performance.now() - t0); } } function matchRecords0(last, version) {', s); assert n==1
    a="const record = kept.get(node);"; assert a in s; s=s.replace(a,a+" (globalThis.__H ??= [0, 0])[0]++; if (record) __H[1]++;"); open(p,'w').write(s)
