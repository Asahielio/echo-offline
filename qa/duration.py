"""Summarise only same-process samples of the two-hour session on the disposable AVD."""
import json,re,sys,statistics
from pathlib import Path
log=Path("session.log").read_text()
m=re.search(r"QA SESSION_PASS (\{[^\n]+\})",log)
if not m:raise RuntimeError("No completed session")
done=json.loads(m.group(1))
assert done['ms']>=7200000 and done['ok'] and done['cycles']==done['releases']==40
ticks=[(float(n)/1000,json.loads(row)) for n,row in re.findall(r'QA SESSION_SAMPLE (\d+) (\{[^\n]+\})',log)]
assert len(ticks)>500
# Isolated mode (-I) does not put this script's directory on sys.path.
from runpy import run_path
score=run_path(str(Path(__file__).with_name('score.py')))
rows=score['android_samples']('session.mem')
rows=[r for r in rows if ticks[0][0]<=float(r[0])<=ticks[-1][0]]
score['same_process'](rows)
points=[]
for v in rows:
    t=float(v[0])
    st=min(ticks,key=lambda x:abs(x[0]-t))[1]
    points.append((t,v[1],v[2],int(st['cycle']),st['stage'],(int(v[3])+int(v[4]))/1024,score['cpu_seconds'](v)))
assert len(points)>=320
assert len({(x[1],x[2]) for x in points})==1
start,end=points[0],points[-1]
rows=[]
for cycle in range(1,41):
    group=[r for r in points if r[3]==cycle]
    if not group:raise RuntimeError("Missing samples")
    idle=[r[5] for r in group if r[4]=='idle']
    row={'cycle':cycle,'samples':len(group),'peakMiB':round(max(r[5] for r in group),1),'idleMiB':round(idle[-1],1) if idle else None}
    print("SESSION_BLOCK",json.dumps(row))
    rows.append(row)
idle=[r['idleMiB'] for r in rows if r['idleMiB'] is not None]
assert len(idle)>=32
print("SESSION_STATS",json.dumps({'samples':len(points),'idleCycles':len(idle),'peakMiB':max(r['peakMiB'] for r in rows),
      'firstFiveIdleMedianMiB':statistics.median(idle[:5]),'lastFiveIdleMedianMiB':statistics.median(idle[-5:]),
      'avgCores':round((end[6]-start[6])/(end[0]-start[0]),3),'sampledSeconds':round(end[0]-start[0],1)}))
