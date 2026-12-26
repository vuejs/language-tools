import json,subprocess,os,sys
R=int(sys.argv[1]); D=sys.argv[2:]; W=os.getcwd(); best={}; prof={}
for r in range(R):
    for d in D:
        for p in (0,1):
            e=dict(os.environ,CM=f'{W}/{d}/packages/content-mapper',**({'PROF':'p.json'} if p else {})); o=json.loads(subprocess.check_output(['node','cold.mjs',f'{W}/{D[-1]}',f'{W}/vue'],env=e,text=True))
            if p:
                j=json.load(open('p.json')); q=prof.setdefault(d,{'self':{},'file':{}})
                for k in q:
                    for x,v in j[k].items(): q[k].setdefault(x,[]).append(v)
            else: best.setdefault(d,[]).append(o)
med=lambda a: sorted(a)[len(a)//2]
for d in D: print('COLD',d,{k:(round(min(o[k] for o in best[d])),round(med([o[k] for o in best[d]]))) for k in ('cpu','main','wall')})
val=lambda a: med(a+[0]*(R-len(a)))
for k,n in (('file',30),('self',45)):
    for d in D[1:]:
        A,B=prof[D[0]][k],prof[d][k]; rows=sorted(((val(B.get(x,[]))-val(A.get(x,[])),val(A.get(x,[])),val(B.get(x,[])),x) for x in A.keys()|B.keys()),key=lambda r:-abs(r[0]))[:n]
        print('DIFF',k,D[0],'->',d,'total',round(sum(val(v) for v in A.values())),round(sum(val(v) for v in B.values())))
        for r in rows: print('DIFF  %+5.0f %5.0f -> %5.0f  %s'%r)
