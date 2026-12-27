"""Optional offline second opinion for one 16 kHz mono WAV. No installer or download."""
import argparse
import hashlib
import os
from pathlib import Path
import sys
import wave

REVISION = "536b0662742c02347bc0e980a01041f333bce120"
DEFAULT = (Path.home() / ".cache/huggingface/hub/models--Systran--faster-whisper-small"
           / "snapshots" / REVISION)
FILES = {
    "model.bin": "3e305921506d8872816023e4c273e75d2419fb89b24da97b4fe7bce14170d671",
    "config.json": "b55496ac7940a7ae47d2c01eab40edfd8701feec1229d9cce3b40014383fb828",
    "tokenizer.json": "fb7b63191e9bb045082c79fd742a3106a12c99513ab30df4a0d47fa6cb6fd0ab",
    "vocabulary.txt": "34ce3fe1c5041027b3f8d42912270993f986dbc4bb34cf27f951e34a1e453913",
}


def verify(folder):
    if not folder.is_dir() or {p.name for p in folder.iterdir()} != set(FILES):
        raise ValueError("Expected the four local model files specified in BUILD.md")
    for name, digest in FILES.items():
        p = folder / name
        if not p.is_file() or p.stat().st_size > 490000000:
            raise ValueError("Invalid model file")
        h = hashlib.sha256()
        with p.open("rb") as stream:
            for block in iter(lambda: stream.read(1048576), b""):
                h.update(block)
        if h.hexdigest() != digest:
            raise ValueError("Unexpected model revision")


def read_clip(path):
    if not path.is_file() or path.stat().st_size > 600000:
        raise ValueError("Expected one short WAV")
    with wave.open(str(path), "rb") as w:
        n = w.getnframes()
        if (w.getframerate(), w.getnchannels(), w.getsampwidth()) != (16000, 1, 2):
            raise ValueError("Expected uncompressed mono PCM16 at 16000 Hz")
        data = w.readframes(n)
        if len(data) != 2*n or not 4000 <= n <= 240000:
            raise ValueError("Expected 0.25 to 15 seconds of audio")
        return data


def decode(model, samples, a, b):
    def once(x):
        segments, _ = model.transcribe(
            x, language="en", task="transcribe", beam_size=1, temperature=0.,
            word_timestamps=True, vad_filter=False, condition_on_previous_text=False,
            no_speech_threshold=.6, without_timestamps=False, max_new_tokens=96)
        return list(segments)
    result = "".join(s.text for s in once(samples[a:b])).strip()
    if result:
        return result
    # Only use context already in the supplied WAV. Suppress words whose
    # midpoint falls outside the requested interval. Alignment can be imperfect.
    lo, hi = max(0, a-10400), min(len(samples), b+10400)
    if lo == a and hi == b:
        return ""
    return "".join(w.word for s in once(samples[lo:hi]) for w in (s.words or [])
                   if a <= lo + (w.start+w.end)*8000 < b).strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wav", type=Path)
    parser.add_argument("--model", type=Path, default=DEFAULT)
    parser.add_argument("--range", nargs=2, type=float, metavar=("START", "END"),
                        help="Optional target interval in seconds within the WAV")
    args = parser.parse_args()
    data = read_clip(args.wav)
    a, b = (round(s*16000) for s in args.range) if args.range else (0, len(data)//2)
    if not 0 <= a <= b-4000 or b > len(data)//2:
        parser.error("Invalid target interval")
    verify(args.model)
    for name in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS",
                 "VECLIB_MAXIMUM_THREADS", "HF_HUB_OFFLINE", "TRANSFORMERS_OFFLINE",
                 "HF_HUB_DISABLE_TELEMETRY"):
        os.environ[name] = "1"
    os.environ["TOKENIZERS_PARALLELISM"] = "false"

    def offline(event, _):
        if event in ("socket.connect", "socket.getaddrinfo"):
            raise RuntimeError("Network disabled")
    sys.addaudithook(offline)
    import numpy as np
    from faster_whisper import WhisperModel
    model = WhisperModel(str(args.model.resolve()), device="cpu", compute_type="int8",
                         cpu_threads=1, num_workers=1, local_files_only=True)
    samples = np.frombuffer(data, dtype="<i2").astype("float32")/32768
    result = decode(model, samples, a, b)
    if not result:
        sys.exit("No reliable transcript")
    print(result)


if __name__ == "__main__":
    try:
        main()
    except (ImportError, ValueError, OSError, wave.Error, EOFError, RuntimeError, OverflowError) as exc:
        sys.exit(f"Local recheck stopped ({type(exc).__name__}). Check BUILD.md and the WAV.")
