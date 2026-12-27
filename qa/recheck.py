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

# Exercise the in-app path without a model, scientific stack or test recordings.
import sys
from unittest.mock import patch

class Signal:
    def __init__(self, n, peak=0.02):
        self.n, self.peak = n, peak

    def __len__(self):
        return self.n

    def __getitem__(self, key):
        return self

    def reshape(self, *shape):
        return self

    def __mul__(self, other):
        return self

    def min(self):
        return 0

    def max(self):
        return self.peak

class Recognizer:
    def __init__(self, *runs):
        self.runs = iter(runs)
        self.calls = []

    def transcribe(self, data, **options):
        assert options["word_timestamps"] and not options["condition_on_previous_text"]
        assert not options.get("initial_prompt") and not options.get("hotwords")
        self.calls.append((len(data), options["without_timestamps"]))
        text, rows = next(self.runs)
        words = [Row(word=w, start=a, end=b, probability=p) for w,a,b,p in rows]
        return [Row(text=text, words=words)], None

fake = Row(mean=lambda x, axis: x, pad=lambda x,p: Signal(len(x)+sum(p)))
check = tool["review_take"]
with patch.dict(sys.modules, numpy=fake):
    assert not check(Recognizer(), Signal(8000,0))["text"]
    r = Recognizer(("", []), ("go go on", [("go",0,.3,.87),("go",.3,.5,.9),("on",.5,2,.9)]))
    assert check(r, Signal(24000))["words"] == [["go",0,.3],["go",.3,.5],["on",None,None]]
    assert r.calls == [(24000,False),(24000,True)]
    r = Recognizer(("", []))
    assert not check(r, Signal(24001))["text"] and len(r.calls)==1
    r = Recognizer(("two", [("two",0,.9,.44)]), ("too", [("too",.5,.95,.78)]))
    assert check(r, Signal(32000))["words"] == [["too",.1,.55]]
    assert r.calls == [(32000,False),(38400,False)]
    r = Recognizer(("one", [("one",0,.4,.42)]), ("one two", [("one",.4,.9,.95),("two",.9,1.3,.96)]))
    assert check(r, Signal(32000))["text"]=="one"
print("PASS opt-in bounds, short retry, duplicate words, invalid stops, alignment and insertion guard")
