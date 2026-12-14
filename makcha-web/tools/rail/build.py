import sys, pickle, json, re
from collections import defaultdict, Counter
trains=pickle.load(open(sys.argv[1],'rb'))
s=open(sys.argv[2],encoding='utf-8').read();M=json.loads(s[s.index('{'):s.rindex('}')+1])
MAPN={n:i for i,(n,x,y) in enumerate(M['st'])}
ID={'서울 도시철도 9호선':'9','인천국제공항선':'AR','경의중앙선':'KJ','수인분당선':'SB','신분당선':'DX','수도권 경량도시철도 우이신설선':'UI','수도권 경량도시철도 신림선':'SL'}
NAME={'9':'9호선','AR':'공항철도','KJ':'경의중앙선','SB':'수인분당선','DX':'신분당선','UI':'우이신설선','SL':'신림선'}
ALIAS={'서울':'서울역','홍대입':'홍대입구','효창공':'효창공원앞','디엠시':'디지털미디어시티','강남구':'강남구청','소래포':'소래포구','남동인':'남동인더스파크','인천논':'인천논현','수원시':'수원시청','신길온':'신길온천','매탄권':'매탄권선','1양원':'양원','1양정':'양정','구룡역':'구룡','한대앞':'한대앞','가천대':'가천대','오목천':'오목천','항공대':'한국항공대','임진강':'임진강','운길산':'운길산'}
def norm(n):
    n=re.sub(r'\(.*?\)','',str(n)).strip().replace(' ','')
    if n in ALIAS: return ALIAS[n]
    if n not in MAPN and n.endswith('역') and n[:-1] in MAPN: n=n[:-1]
    if n.endswith('역') and n!='서울역': n=n[:-1]
    return n
def clock(t): m=int(round(t))+1260; return '%02d:%02d'%((m//60)%24,m%60)
out={}; match={}
for L,lid in ID.items():
    ts=[t for t in trains if t[0]==L]
    # 기준 순서: 가장 긴 열차의 정거장 순서
    canon=[norm(n) for n,_ in max(ts,key=lambda t:len(t[6]))[6]]
    idx={n:i for i,n in enumerate(canon)}
    # 다른 열차에만 있는 역(지선 등)도 순서에 붙이기
    for t in ts:
        for n,_ in t[6]:
            n=norm(n)
            if n not in idx: idx[n]=len(idx)+0.5; canon.append(n)
    last=defaultdict(dict)  # station -> dir -> (t, to)
    seg=defaultdict(float)
    for t in ts:
        seq=[(norm(n),x) for n,x in t[6] if x is not None]
        if len(seq)<2: continue
        d='b' if idx[seq[-1][0]]>idx[seq[0][0]] else 'a'
        to=norm(t[4])
        for k,(n,x) in enumerate(seq[:-1]):  # 종점은 도착이라 뺀다
            cur=last[n].get(d)
            if cur is None or x>cur[0]: last[n][d]=(x,to)
        # 지도 구간: 같은 열차가 지나는 지도 역 쌍
        mp=[(n,x) for n,x in seq if n in MAPN]
        for k in range(len(mp)-1):
            for j in range(k+1,len(mp)):
                key=tuple(sorted((mp[k][0],mp[j][0])))
                seg[key]=max(seg[key],mp[k][1])
    base=Counter(t[5] for t in ts).most_common(1)[0][0]
    stations=[]
    for n in sorted(last,key=lambda n: idx[n]):
        e={'n':n,'i':MAPN.get(n)}
        for d,(x,to) in last[n].items(): e[d]=[round(x,1),to]
        stations.append(e)
    out[lid]={'name':NAME[lid],'src':L,'base':base,'ends':[canon[0],canon[-1] if canon else ''],'st':stations,'seg':{a+'|'+b:round(v,1) for (a,b),v in seg.items()}}
    match[lid]=[(e['n'],e['i']) for e in stations]
    print(lid,NAME[lid],'base',base,'stations',len(stations),'map-matched',sum(1 for e in stations if e['i'] is not None))
    print('   matched:',[ (e['n'], clock(max(v[0] for k,v in e.items() if k in('a','b')))) for e in stations if e['i'] is not None])
json.dump({'rail':out},open(sys.argv[3],'w'),ensure_ascii=False)
# 지도에 있는 이 노선 역 중 못 맞춘 것
for lid in ('9','AR','KJ','SB'):
    want=[M['st'][i][0] for i in range(len(M['st'])) if lid in M['stLines'][i]]
    got={e['n'] for e in out[lid]['st']}
    print('unmatched map stations',lid,[w for w in want if w not in got])
