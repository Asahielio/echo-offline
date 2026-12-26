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
# WebView 91 allows the packaged Wasm, but blocks generated JavaScript in its worker.
# Replace only the dynamic embind wrappers, and fail closed on upstream changes.
import hashlib
worker=base64.b64decode(m[1],validate=True)
if hashlib.sha256(worker).hexdigest()!='7ba6b482f49ff3d49290b85f4ca13d5c6a5787b237cac1c6d15129668d36f529':
 raise ValueError('Review the embind interface before upgrading vosk-browser')
original=worker.decode('utf-8')
bindings=(root/'portable'/'static-bindings.js').read_text(encoding='utf-8')
text=original
for start,end,replacement in [
 ('function createNamedFunction(', 'var emval_free_list=', '\n'+bindings+'\n'),
 ('function new_(', 'function runDestructors(', ''),
 ('function craftInvokerFunction(humanName,argTypes,', 'function heap32VectorToArray(', ''),
 ('function __emval_get_method_caller(argCount,argTypes)', 'function __emval_incref(', '')
]:
 if text.count(start)!=1:raise ValueError('Unexpected embind marker')
 left=text.index(start)
 right=text.index(end,left)
 text=text[:left]+replacement+text[right:]
# Use the embedded data directly, without attempting a fetch of a data URL.
text=text.replace('if(!wasmBinary&&(ENVIRONMENT_IS_WORKER))',
                  'if(!wasmBinary&&ENVIRONMENT_IS_WORKER&&!isDataURI(wasmBinaryFile))')
if re.search(r'\bnew\s+Function\b|\bnew_\(|\beval\s*\(',text):
 raise ValueError('Unexpected dynamic script in decoder')
wasm=re.findall(r'data:application/octet-stream;base64,([A-Za-z0-9+/=]{256,})',text)
if len(wasm)!=1 or hashlib.sha256(base64.b64decode(wasm[0],validate=True)).hexdigest()!='0f13920e74cb122d3f879b9bbfc9ad36b5f3d979a5f0510b7e2622767300a4ef':
 raise ValueError('Unexpected decoder bytecode')
(site/'worker.js').write_bytes(text.encode('utf-8'))
p.write_text(s[:m.start()]+"function WorkerFactory(){return new Worker('/worker.js')}"+s[m.end():])
shutil.copyfile(root/'portable/NOTICE',site/'NOTICE')
shutil.copyfile(d/'go/LICENSE',site/'GO-LICENSE')
