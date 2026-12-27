"""Check the opt-in desktop utility without loading a model or using any network."""
from pathlib import Path
import runpy
from types import SimpleNamespace as Row
import tempfile
import wave

tool = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools/recheck.py"))


class Stub:
    def __init__(self, text):
        self.text = text
        self.calls = []

    def transcribe(self, samples, **options):
        self.calls.append(len(samples))
        assert options["language"] == "en" and not options["condition_on_previous_text"]
        if len(self.calls) == 1:
            return [Row(text=self.text)], None
        data = [(0, " left"), (.8, " middle"), (2, " right")]
        return [Row(words=[Row(start=x, end=x+.2, word=w) for x, w in data])], None


first = Stub("first")
assert tool["decode"](first, range(56000), 16000, 32000) == "first"
assert first.calls == [16000]
retry = Stub("")
assert tool["decode"](retry, range(56000), 16000, 32000) == "middle"
assert retry.calls == [16000, 36800]
blank = Stub("")
assert tool["decode"](blank, range(16000), 0, 16000) == ""
assert blank.calls == [16000]

with tempfile.TemporaryDirectory() as folder:
    path = Path(folder) / "mono.wav"
    for n, rate, ok in [(4000,16000,True),(3999,16000,False),
                        (240000,16000,True),(240001,16000,False),(8000,8000,False)]:
        with wave.open(str(path), "wb") as out:
            out.setparams((1, 2, rate, 0, "NONE", ""))
            out.writeframes(bytes(2*n))
        try:
            assert len(tool["read_clip"](path)) == 2*n and ok
        except ValueError:
            assert not ok
    try:
        tool["verify"](path.parent)
        raise AssertionError("Missing model files accepted")
    except ValueError:
        pass
print("PASS local review bounds, direct transcript, empty result and neighbor filtering")
