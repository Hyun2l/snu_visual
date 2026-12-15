import sys, pickle, re, json, datetime
from collections import defaultdict, Counter
rows=pickle.load(open(sys.argv[1],'rb'))
WEEK={'평일'}
def tmin(v):
    if v is None: return None
    if isinstance(v,datetime.time): h,m,s=v.hour,v.minute,v.second
    else:
        v=str(v).strip()
        mm=re.match(r'^(\d{1,2}):(\d{2})(?::(\d{2}))?$',v)
        if not mm: return None
        h,m,s=int(mm[1]),int(mm[2]),int(mm[3] or 0)
    t=h*60+m+s/60
    if h<4: t+=1440
    return round(t-1260,1)
trains=[]  # (line, no, type, start, end, base, [(name, t)])
for line,rs in rows.items():
    if line in('경의중앙선','수인분당선'):
        g=defaultdict(list)
        for r in rs:
            if r[6] not in WEEK: continue
            g[(r[0],r[3],r[4])].append(r)
        for (no,a,b),rr in g.items():
            seq=[(r[7], tmin(r[9]) if r[9] is not None else tmin(r[8])) for r in rr]
            trains.append((line,no,rr[0][5],a,b,str(rr[0][12])[:10],seq))
    else:
        for r in rs:
            if r[6] not in WEEK: continue
            names=[x.split('-',1)[1] if '-' in x else x for x in str(r[7]).split('+')]
            codes=[x.split('-',1)[0] for x in str(r[7]).split('+')]
            if line=='인천국제공항선':
                parts=str(r[9]).split('+'); dep={parts[i]:tmin(parts[i+1]) for i in range(0,len(parts)-1,2)}; arr={}
            else:
                def pm(c):
                    d={}
                    for x in str(c).split('+'):
                        if '-' in x:
                            k,v=x.split('-',1); d[k]=tmin(v)
                    return d
                dep,arr=pm(r[9]),pm(r[8])
            seq=[(n, dep.get(c) if dep.get(c) is not None else arr.get(c)) for c,n in zip(codes,names)]
            trains.append((line,r[0],r[5],r[3],r[4],str(r[12])[:10],seq))
pickle.dump(trains,open(sys.argv[2],'wb'))
print(Counter(t[0] for t in trains))
bad=sum(1 for t in trains for n,x in t[6] if x is None); print('missing times',bad, sum(len(t[6]) for t in trains))
for L in set(t[0] for t in trains):
    ts=[t for t in trains if t[0]==L]
    last=max(ts,key=lambda t: max([x for n,x in t[6] if x is not None] or [-999]))
    print(L, 'base',Counter(t[5] for t in ts).most_common(2), 'latest train',last[1],last[3],'->',last[4],[ (n,x) for n,x in last[6]][:3])
