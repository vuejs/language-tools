import urllib.request,urllib.parse,os
from concurrent.futures import ThreadPoolExecutor
L=[l.rstrip('\n').split(' ',1) for l in open('list.txt')][:70];os.makedirs('vue',exist_ok=True)
def g(a):
    i,(r,p)=a
    try: d=urllib.request.urlopen(f'https://raw.githubusercontent.com/{r}/HEAD/{urllib.parse.quote(p)}',timeout=20).read();open(f'vue/{i}.vue','wb').write(d)
    except Exception as e: print(i,e)
list(ThreadPoolExecutor(8).map(g,enumerate(L,1)))
