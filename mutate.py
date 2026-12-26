# mutate.py <name> : one comparison less in the built content mapper of c, which the random edits have to find
import sys
p='c/packages/content-mapper/lib/codegen/template/reuse.js'; s=open(p,encoding='utf8').read()
a,b={'nofirst':('        firstVariable,\n        treatTemplateAsFragment,\n','        treatTemplateAsFragment,\n'),'nolocals':('JSON.stringify([[...scope.declared], scope.locals])','JSON.stringify([[...scope.declared]])')}[sys.argv[1]]
assert s.count(a)==1,s.count(a); open(p,'w',encoding='utf8').write(s.replace(a,b)); print('mutated',sys.argv[1])
