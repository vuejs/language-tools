# sums of the opens and the keys of `speed.mjs`, per checkout: the median of the rounds, and of each file
import re, sys, statistics as st
cur, d = None, {}
for l in open(sys.argv[1]):
    m = re.match(r'== (\w+) (\d+)', l)
    if m: cur = m.group(1); d.setdefault(cur, []).append({}); continue
    m = re.match(r'(\S+)\s+\d+ lines\s+open\s+([\d.]+)\s+key\s+([\d.]+)', l)
    if m and cur: d[cur][-1][m.group(1)] = (float(m.group(2)), float(m.group(3)))
for k, r in d.items():
    f = r[0].keys()
    print('SUM', k, 'files', len(f), 'open rounds median %.0f' % st.median(sum(x[i][0] for i in f) for x in r), 'files median sum %.0f' % sum(st.median(x[i][0] for x in r) for i in f), 'key mean %.1f' % (sum(st.median(x[i][1] for x in r) for i in f) / len(f)))
