import sys, openpyxl, pickle, datetime
from collections import defaultdict, Counter
LINES={'서울 도시철도 9호선','인천국제공항선','경의중앙선','수인분당선','신분당선','수도권 경량도시철도 우이신설선','수도권 경량도시철도 신림선'}
wb=openpyxl.load_workbook(sys.argv[1],read_only=True)
rows=defaultdict(list)
for i,r in enumerate(wb.active.iter_rows(values_only=True)):
    if i==0: continue
    if r[2] in LINES: rows[r[2]].append(r[:13])
pickle.dump(dict(rows),open(sys.argv[2],'wb'))
for k,v in rows.items():
    print(k,len(v),Counter(x[6] for x in v),Counter(type(x[8]).__name__ for x in v))
    for x in v[:2]: print('  ',[str(y)[:120] for y in x])
