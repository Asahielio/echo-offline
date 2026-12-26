"""Pin all local ASR assets. Reads a verified APK or a reviewed npm archive and ONNX export. No network."""
import argparse, hashlib, json, tarfile, zipfile
from pathlib import Path

root = Path(__file__).resolve().parent
expected = dict(line.strip().split('  ')[::-1] for line in (root / 'runtime.sha256').read_text().splitlines())
runtime = ('ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm')
graphs = ('encoder_model_quantized.onnx', 'decoder_model_merged_quantized.onnx')
names = (*runtime, *graphs, 'tokens.json')
if set(names) != set(expected):
    raise ValueError('Unexpected offline model manifest')

def check(name, data):
    if hashlib.sha256(data).hexdigest() != expected[name]:
        raise ValueError('Wrong runtime input: ' + name)
    return data

def collect(apk, src, output):
    def save(name, data):
        p = output / name
        if p.is_symlink():
            raise ValueError('No symlinks in the build directory')
        p.write_bytes(check(name, data))

    output.mkdir(exist_ok=True)
    if apk:
        with zipfile.ZipFile(apk) as z:
            for name in names:
                item = z.getinfo('assets/' + name)
                if not 0 < item.file_size < 50000000:
                    raise ValueError('Unexpected asset size')
                save(name, z.read(item))
        return
    archive = src / 'ort.tgz'
    if hashlib.sha256(archive.read_bytes()).hexdigest() != 'e293551f9d36d003e293d0f2937fee7b3dfdcef76d71d1449b55e2d4157c7aea':
        raise ValueError('Expected onnxruntime-web 1.22.0')
    with tarfile.open(archive, 'r:gz') as tar:
        for name in runtime:
            save(name, tar.extractfile('package/dist/' + name).read())
    for name in graphs:
        save(name, (src / name).read_bytes())
    raw = (src / 'tokenizer.json').read_bytes()
    if hashlib.sha256(raw).hexdigest() != '7b913404bdd039af4756783218af4440bc07fb7d6d8258d677e34f95b3ec416f':
        raise ValueError('Unexpected tokenizer')
    config = json.loads(raw)
    tokens = [''] * 32768
    for token, i in config['model']['vocab'].items():
        tokens[i] = token
    for token in config['added_tokens']:
        if not token['special']:
            tokens[token['id']] = token['content']
    save('tokens.json', json.dumps(tokens, ensure_ascii=False, separators=(',', ':')).encode())

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--apk', type=Path)
    source.add_argument('--sources', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    collect(args.apk, args.sources, args.output)
