"""Pick one deterministic short utterance per speaker. Accepts the pinned full archive or our pinned ZIP subset."""
from pathlib import Path
import hashlib,json,tarfile,sys,re,zipfile
def select(archive,output):
    h=hashlib.sha256()
    with open(archive,'rb') as f:
        for b in iter(lambda:f.read(1024*512),b''):h.update(b)
    if h.hexdigest()=="8d1340d984ed176d90fd01c32cfd6cca059b2f9a4aef6522d15e7ae30afcd6fc":
        out=Path(output)
        out.mkdir(exist_ok=True)
        with zipfile.ZipFile(archive) as data:
            for m in data.infolist():
                assert re.fullmatch(r"([0-9-]+[.]flac|cases[.]json)",m.filename) and m.file_size<500000
                (out/m.filename).write_bytes(data.read(m))
        rows=json.loads((out/"cases.json").read_text())
        assert len(rows)==48
        print("Pinned test-clean excerpt set:",len(rows),"utterances, 40 speakers")
        return
    if h.hexdigest()!='39fde525e59672dc6d1551919b1478f724438a95aa55f874b576be21967e6c23':raise ValueError('Unexpected test-clean archive')
    out=Path(output)
    out.mkdir(exist_ok=True)
    refs={}; chosen={}; extra={}
    with tarfile.open(archive,'r|gz') as tf:
        for m in tf:
            if not m.isfile() or not re.fullmatch(r'LibriSpeech/test-clean/\d+/\d+/[\d-]+\.(?:flac|trans\.txt)',m.name):continue
            assert m.size<16*1024**2
            if m.name.endswith('txt'):
                for line in tf.extractfile(m).read().decode().splitlines():
                    key,ref=line.split(' ',1);refs[key]=ref
                continue
            key=Path(m.name).stem
            speaker=key.split('-')[0]
            b=tf.extractfile(m).read()
            assert b.startswith(b'fLaC')
            info=int.from_bytes(b[18:26],'big')
            assert info>>44==16000
            seconds=(info&((1<<36)-1))/16000
            if 2.5<=seconds<=5.5:store=chosen
            elif 8<=seconds<=11:store=extra
            else:continue
            if speaker not in store or key<store[speaker][0]:store[speaker]=(key,b,seconds)
    assert len(chosen)==40
    rows=[]
    for group,items in [('short',sorted(chosen.items())),('long',sorted(extra.items())[:8])]:
        for speaker,(key,b,seconds) in items:
            (out/(key+'.flac')).write_bytes(b)
            rows.append({'id':key,'group':group,'seconds':seconds,'ref':refs[key]})
    (out/'cases.json').write_text(json.dumps(rows,indent=2))
    print('test-clean',len(rows),'samples',len(chosen),'readers',round(sum(x['seconds'] for x in rows),2),'s')
if __name__=='__main__':select(sys.argv[1],sys.argv[2])
