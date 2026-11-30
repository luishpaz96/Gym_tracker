import json,sys,collections
d=json.load(open(sys.argv[1])); t={x['file']:x for x in json.load(open(sys.argv[2]))}
for key in ['size','dark','curve','glare','blur','format']:
    c=collections.defaultdict(lambda:[0,0])
    for r in d['rows']:
        x=t[r['file']]; c[x[key]][1]+=1; c[x[key]][0]+=r['ok']
    print(key, {k:f'{v[0]}/{v[1]}' for k,v in sorted(c.items(),key=lambda kv:str(kv[0]))})
c=collections.defaultdict(lambda:[0,0])
for r in d['rows']:
    x=t[r['file']]; b=round(x['mp']*2)/2; c[b][1]+=1; c[b][0]+=r['ok']
print('mp', {k:f'{v[0]}/{v[1]}' for k,v in sorted(c.items())})
print('wrong',[ (r['file'],r['got']) for r in d['rows'] if r['got'] and not r['ok']])
