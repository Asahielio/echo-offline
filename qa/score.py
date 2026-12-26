"""WER and timing for the public test-clean subset. No speaker text in the report."""
import re, json, statistics, math, sys
from pathlib import Path

def words(s):
    return re.findall(r"[a-z0-9]+(?:'[a-z]+)?", s.lower().replace("’","'"))

def distance(a, b):
    prev=list(range(len(b)+1))
    for i,x in enumerate(a,1):
        nxt=[i]
        for j,y in enumerate(b,1):
            nxt.append(min(nxt[-1]+1,prev[j]+1,prev[j-1]+(x!=y)))
        prev=nxt
    return prev[-1]

def report(log, voices, count=48, noisy=False):
    data=Path(log).read_text(encoding="utf-8")
    cases=json.loads((Path(voices)/"cases.json").read_text())[:count]
    results=[(k,json.loads(s)) for k,s in re.findall(r"QA row ([\d-]+) (\{.*\})",data)]
    rows=[(k,v) for k,v in results if "ms" in v and 'state' not in v]
    if len(rows)!=count or [x[0] for x in rows]!=[x['id'] for x in cases]:
        raise RuntimeError(f"Expected {count} direct samples in fixture order, got {len(rows)}")
    if noisy:
        snr=[v.get("mixedDb",0) for _,v in rows]
        if count!=48 or not all(14.8<=v<=15.2 for v in snr):
            raise RuntimeError("Missing or invalid 15 dB signal-to-noise test")
        print("SNR15",json.dumps({"minDb":min(snr),"maxDb":max(snr),"clippedSamples":sum(v["clipped"] for _,v in rows)}))
    elif any("mixedDb" in v for _,v in rows):
        raise RuntimeError("Noise track included in clean test")
    completed=[]
    for case,(key,r) in zip(cases,rows):
        a,b=words(case['ref']),words(r['text'])
        completed.append((case['group'],distance(a,b),len(a),r['ms'],case['seconds'],bool(b)))
    for group in ['all','short','long']:
        items=[x for x in completed if group=='all' or x[0]==group]
        if not items:continue
        errors=sum(x[1] for x in items)
        total=sum(x[2] for x in items)
        warm=sorted(x[3] for x in items if x is not completed[0])
        audio=sum(x[4] for x in items)
        print('NOISE_SCORE' if noisy else 'SCORE',json.dumps(dict(group=group,n=len(items),nonempty=sum(x[5] for x in items),
            exact=sum(x[1]==0 for x in items),errors=errors,words=total,werPct=round(errors*100/total,2),
            firstMs=items[0][3],warmP50ms=statistics.median(warm) if warm else None,
            warmP95ms=warm[math.ceil(.95*len(warm))-1] if warm else None,
            audioSec=round(audio,3),rtf=round(sum(x[3] for x in items)/1000/audio,3))))
    # The full, pinned suite has a known 58/592 baseline. A smoke subset has more variance.
    # Report adverse-condition accuracy separately. Keep clean-speech limits intact.
    if noisy:
        return
    ceiling=.12 if count==48 else .30
    if not all(x[5] for x in completed) or sum(x[1] for x in completed)>sum(x[2] for x in completed)*ceiling:
        raise RuntimeError("Recognition regression: empty or high-error output")

def android_samples(path):
    """Only accept complete samples from ps and dumpsys. They are separate shell calls."""
    rows=[]
    dropped=0
    for line in Path(path).read_text().splitlines()[1:]:
        row=line.split()
        # A renderer can disappear after the PSS query. Toybox ps then prints only TIME.
        if (len(row)!=8 or not re.fullmatch(r'[0-9]+(?:\.[0-9]+)?',row[0])
                or not all(x.isdigit() for x in row[1:6])
                or not all(re.fullmatch(r'[0-9]+:[0-5][0-9]:[0-5][0-9]',x) for x in row[6:])):
            dropped+=1
            continue
        rows.append(row)
    if dropped:
        print("ANDROID_SAMPLES",json.dumps(dict(incomplete=dropped,used=len(rows))))
    return rows

def cpu_seconds(row):
    def seconds(t):
        h,m,s=map(int,t.split(':'))
        return h*3600+60*m+s
    return seconds(row[6])+seconds(row[7])

def same_process(rows):
    if len(rows)<2 or float(rows[-1][0])<=float(rows[0][0]):
        raise RuntimeError("No usable Android CPU or memory interval")
    if len({tuple(row[1:3]) for row in rows})!=1 or cpu_seconds(rows[-1])<cpu_seconds(rows[0]):
        raise RuntimeError("Android process changed during the measurement")

def memory(log):
    records=android_samples(log)
    same_process(records)
    pss=[round((int(x[3])+int(x[4]))/1024,1) for x in records]
    # elapsedRealtime() in the test process and /proc/uptime both include device sleep.
    # Use only full sampling intervals inside the speech loop. Never include the idle timer.
    output=Path(log).with_suffix('.log').read_text()
    bounds=re.search(r'QA start (\d+).*?QA end (\d+)',output,re.S)
    if bounds:
        lo,hi=[int(v)/1000 for v in bounds.groups()]
        observed=[x for x in records if lo<=float(x[0])<=hi]
        if hi-lo>25 and len(observed)<3:
            raise RuntimeError("Not enough CPU samples inside the recognition loop")
        if len(observed)>=2:
            first,last=observed[0],observed[-1]
            seconds_in_loop=float(last[0])-float(first[0])
            if seconds_in_loop>0 and first[1:3]==last[1:3]:
                print('CPU',json.dumps(dict(wallSec=round(seconds_in_loop,2),
                    cpuSec=cpu_seconds(last)-cpu_seconds(first),avgCores=round((cpu_seconds(last)-cpu_seconds(first))/seconds_in_loop,2),
                    sampleCount=len(observed))))
    a,b=records[0],records[-1]
    span=float(b[0])-float(a[0])
    print('MEM',dict(n=len(pss),firstMiB=pss[0],peakMiB=max(pss),lastMiB=pss[-1],
        elapsed=round(span,2),cpuSeconds=cpu_seconds(b)-cpu_seconds(a),cores=round((cpu_seconds(b)-cpu_seconds(a))/span,2) if span>0 else None))

if __name__=='__main__':
    report(sys.argv[1],sys.argv[2],int(sys.argv[3]) if len(sys.argv)>3 else 48,'--snr15' in sys.argv[4:])
    if Path(sys.argv[1]).with_suffix('.mem').exists():memory(Path(sys.argv[1]).with_suffix('.mem'))
