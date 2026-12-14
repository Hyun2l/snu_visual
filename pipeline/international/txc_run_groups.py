"""Usage: txc_run_groups.py OUT.json.gz LABEL "data/raw/international/london/bus/*.xml"
Run txc_last_departures per route group (by filename token) in parallel and merge."""
import glob, gzip, json, os, subprocess, sys, tempfile
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
out, label, pattern = sys.argv[1], sys.argv[2], sys.argv[3]
groups = defaultdict(list)
for f in sorted(glob.glob(pattern)):
    groups[os.path.basename(f).split('-')[1]].append(f)
tmp = tempfile.mkdtemp(dir=os.path.dirname(os.path.abspath(out)))
def run(item):
    k, files = item
    o = os.path.join(tmp, k + '.json')
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'txc_last_departures.py'), o, label, *files], capture_output=True, text=True)
    return k, r.returncode, r.stderr[-500:]
fails = []
with ThreadPoolExecutor(int(os.environ.get('J', '6'))) as ex:
    for i, (k, rc, err) in enumerate(ex.map(run, groups.items())):
        if rc or err.strip():
            fails.append((k, rc, err)); print('FAIL', k, rc, err, flush=True)
        if i % 50 == 0:
            print(i, '/', len(groups), flush=True)
routes, per_day = [], defaultdict(lambda: defaultdict(int))
meta = None
for k in groups:
    p = os.path.join(tmp, k + '.json')
    if not os.path.exists(p):
        continue
    j = json.load(open(p))
    meta = meta or j['metadata']
    routes += j['routes']
    for d, st in j['metadata']['per_day'].items():
        for a, b in st.items():
            per_day[d][a] += b
meta.update(route_count=len(routes), per_day=per_day, file_groups=len(groups), failed_groups=[f[0] for f in fails])
with gzip.open(out, 'wt', encoding='utf-8') as fh:
    json.dump(dict(metadata=meta, routes=routes), fh, ensure_ascii=False)
print(json.dumps(meta, indent=1, ensure_ascii=False, default=dict))
