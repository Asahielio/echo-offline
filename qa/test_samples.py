"""Regression fixtures for Android ps races. No device or network needed."""
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from runpy import run_path
from tempfile import TemporaryDirectory
import json,os,unittest

base=Path(__file__).resolve().parent
score=run_path(str(base/'score.py'))
header='t pid renderer appPssKiB webPssKiB availableKiB appCPU webCPU\n'
def sample(second,cpu,renderer=31,pss=2048):
    return f'{second}.00 21 {renderer} 1024 {pss} 50000 00:00:00 {cpu}\n'

class AndroidSamples(unittest.TestCase):
    def setUp(self):
        tmp=TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.addCleanup(os.chdir,Path.cwd())
        os.chdir(tmp.name)
        self.mem=Path('test.mem')
        self.mem.with_suffix('.log').write_text('QA start 1000\nQA end 12000\n')
    def test_renderer_disappears_before_last_ps(self):
        self.mem.write_text(header+sample(2,'00:00:04')+sample(4,'00:00:05')
                            +sample(8,'00:00:07')+sample(13,'TIME',pss=1048576))
        buf=StringIO()
        with redirect_stdout(buf):score['memory'](self.mem)
        log=buf.getvalue()
        self.assertIn('"incomplete": 1',log)
        self.assertIn('"avgCores": 0.5',log)
        self.assertIn("'peakMiB': 3.0",log)
    def test_no_valid_interval_and_restarts_fail(self):
        for rows in (sample(1,'TIME')+sample(2,'TIME'),sample(1,'00:00:03')+sample(2,'TIME'),
                     sample(1,'00:00:04')+sample(2,'00:00:01'),
                     sample(1,'00:00:01')+sample(2,'00:00:02',renderer=93),
                     sample(1,'00:00:01')+sample(1,'00:00:02')):
            with self.subTest(rows=rows),self.assertRaises(RuntimeError),redirect_stdout(StringIO()):
                self.mem.write_text(header+rows)
                score['memory'](self.mem)
    def test_duration_uses_the_same_parser(self):
        data=['QA SESSION_PASS '+json.dumps(dict(ok=True,ms=7201000,cycles=40,releases=40))]
        samples=[header]
        for i in range(1,721):
            h,r=divmod(i,3600)
            m,s=divmod(r,60)
            state=dict(cycle=1+(i-1)//18,stage='idle' if i%18==0 else 'play')
            data.append('QA SESSION_SAMPLE '+str(i*10000)+' '+json.dumps(state))
            samples.append(sample(i*10,f'{h:02}:{m:02}:{s:02}'))
        samples.append(sample(7200,'TIME'))
        Path('session.log').write_text('\n'.join(data))
        Path('session.mem').write_text(''.join(samples))
        out=StringIO()
        with redirect_stdout(out):run_path(str(base/'duration.py'))
        result=json.loads(out.getvalue().split('SESSION_STATS ')[1])
        self.assertEqual([result[k] for k in ('samples','idleCycles','avgCores')],[720,40,.1])
if __name__=='__main__':unittest.main()
