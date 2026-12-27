"""Assemble a local-only, explicitly enumerated site. No audio, other than Echo's examples, is included."""
from pathlib import Path
import shutil, sys, runpy

root = Path(__file__).resolve().parent.parent
d = Path(sys.argv[1])
site = d / 'site'
asr = runpy.run_path(str(root / 'portable/assets.py'))
voices = ['line%d.wav' % i for i in range(10)]
code = ['ui.js','style.css','mic.js','browser.js','portable/local.js','portable/worker.js','portable/NOTICE']
allowed = {'LICENSE','GO-LICENSE','index.html',*asr['names'],*voices,*(Path(p).name for p in code)}
site.mkdir(exist_ok=True)
if site.is_symlink() or any(p.is_symlink() or not p.is_file() or p.name not in allowed for p in site.iterdir()):
    raise ValueError('Unexpected file in release assets')
for name in voices:
    shutil.copyfile(root / 'portable/demo' / name, site / name)
for name in asr['names']:
    (site / name).write_bytes(asr['check'](name, (d / name).read_bytes()))
for name in code:
    shutil.copyfile(root / name, site / Path(name).name)
shutil.copyfile(root.parent / 'tools/recheck.py', d / 'recheck.py')
shutil.copyfile(root / 'portable/main.go', d / 'main.go')
shutil.copyfile(root.parent / 'LICENSE', site / 'LICENSE')
shutil.copyfile(d / 'go/LICENSE', site / 'GO-LICENSE')
scripts = ''.join('<script defer src="/'+n+'.js"></script>' for n in ['local','browser','ui'])
html = (root / 'index.html').read_text().replace('__SESSION__','browser').replace('均衡 · Qwen','离线 · Moonshine')
if html.count('<script src="/ui.js" defer></script>') != 1:
    raise ValueError('Unexpected script entry point')
(site / 'index.html').write_text(html.replace('<script src="/ui.js" defer></script>',scripts))
if {p.name for p in site.iterdir()} != allowed:
    raise ValueError('Incomplete site')
