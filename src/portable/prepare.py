from pathlib import Path
import sys,shutil
root=Path(__file__).resolve().parent.parent
d=Path(sys.argv[1])
site=d/'site'
site.mkdir(exist_ok=True)
allowed={'NOTICE','LICENSE','GO-LICENSE','model.tar.gz','index.html','style.css','mic.js','ui.js','browser.js','vosk.js','worker.js','local.js'}
voices=['line%d.wav'%i for i in range(10)]
allowed.update(voices)
if site.is_symlink() or any(p.is_symlink() or not p.is_file() or p.name not in allowed for p in site.iterdir()):
 raise ValueError('Unexpected file in release assets')
for name in voices:
 shutil.copyfile(root/'portable'/'demo'/name,site/name)
for name in ['vosk.js','model.tar.gz','LICENSE']:
 shutil.copyfile(d/name,site/name)
for name in ['ui.js','style.css','mic.js','browser.js','portable/local.js','portable/main.go']:
 shutil.copyfile(root/name,(d if name.endswith('.go') else site)/Path(name).name)
html=(root/'index.html').read_text().replace('__SESSION__','browser').replace('均衡 · Qwen','离线 · Vosk').replace('<script src="/ui.js" defer></script>',''.join('<script defer src="/'+n+'.js"></script>' for n in ['vosk','local','browser','ui']))
(site/'index.html').write_text(html)
import base64,re
p=site/'vosk.js'
s=p.read_text()
m=re.search(r"var WorkerFactory = createBase64WorkerFactory\('([^']+)'[^;]*;",s)
assert m
(site/'worker.js').write_bytes(base64.b64decode(m[1]))
p.write_text(s[:m.start()]+"function WorkerFactory(){return new Worker('/worker.js')}"+s[m.end():])
shutil.copyfile(root/'portable/NOTICE',site/'NOTICE')
shutil.copyfile(d/'go/LICENSE',site/'GO-LICENSE')
