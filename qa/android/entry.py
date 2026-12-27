"""Tap the actual launch and permission controls on a disposable Android VM."""
import os,re,time,subprocess
from xml.etree import ElementTree as ET
import zipfile
assert os.environ.get('GITHUB_ACTIONS')=='true'
pkg='app.echo.offline.practice'
def adb(*args):
    return subprocess.check_output([os.environ['ECHO_ADB'],'-s',os.environ['ANDROID_SERIAL'],*map(str,args)],timeout=22).decode(errors='replace')
last_packages=[]
snapshot=0
def read():
    global last_packages,snapshot
    # Keep each observation independent. A short-lived uiautomator may be killed by Android.
    snapshot+=1
    target='/data/local/tmp/echo-qa-'+str(os.getpid())+'-'+str(snapshot)+'.xml'
    adb('shell','uiautomator','dump',target)
    root=ET.fromstring(adb('exec-out','cat',target).strip())
    # A fresh AVD may show a delayed launcher ANR. Never dismiss an Echo dialog or assume a pass.
    if any(x.get('resource-id')=='android:id/aerr_wait' and x.get('package')=='android' for x in root.iter('node')):
        focused=adb('shell','dumpsys','window')
        if re.search(r'mCurrentFocus=[^\n]*Application Not Responding: com[.]google[.]android[.]apps[.]nexuslauncher[}]',focused):
            wait=next(x for x in root.iter('node') if x.get('resource-id')=='android:id/aerr_wait')
            l,t,r,b=map(int,re.findall(r'\d+',wait.get('bounds','')))
            print('Fresh VM launcher busy, choosing Wait for the launcher only',flush=True)
            adb('shell','input','tap',(l+r)//2,(t+b)//2)
            time.sleep(5)
            return []
    last_packages=sorted({x.get("package","") for x in root.iter("node")})
    return [(x.get('text','') or x.get('content-desc',''),x.get('resource-id',''),x.get('bounds',''))
            for x in root.iter('node') if x.get('package','') in [pkg,'com.android.permissioncontroller','com.google.android.permissioncontroller','com.google.android.documentsui','com.android.documentsui']]
def observer():
    import atexit,json,threading,queue
    assert os.environ['GITHUB_ACTIONS']=='true' and os.environ['ANDROID_SERIAL']=='emulator-5554'
    target='app.echo.offline.observe'
    proc=subprocess.Popen([os.environ['ECHO_ADB'],'-s',os.environ['ANDROID_SERIAL'],'shell','am','instrument','-w','-r',target+'/.Observe'],
                          stdout=subprocess.PIPE,encoding='utf-8',errors='replace')
    def close():
        try:adb('shell','am','force-stop',target)
        finally:
            if proc.poll() is None:proc.terminate()
    atexit.register(close)
    rows=queue.Queue(maxsize=2)
    def consume():
        for line in proc.stdout:
            if 'stream=TREE ' not in line:continue
            r=json.loads(line.split('stream=TREE ',1)[1])
            if rows.full():
                try:rows.get_nowait()
                except queue.Empty:pass
            rows.put((time.monotonic(),r))
    threading.Thread(target=consume,daemon=True).start()
    def fresh():
        global last_packages
        after=time.monotonic()+.18
        while True:
            t,row=rows.get(timeout=15)
            if t>=after:
                last_packages=[row['package']]
                return row['nodes']
    return fresh
if os.environ.get('ECHO_STABLE_TREE')=='1':
    read=observer()
def locate(pattern,button=False,scroll=False):
    nodes=[]
    for i in range(38 if os.environ.get('ECHO_STABLE_TREE') else 16):
        try:nodes=read()
        except (ET.ParseError,subprocess.SubprocessError):
            time.sleep(1);continue
        if not nodes and i in (1,5):
            print('Visible UI packages',last_packages,flush=True)
            if '开始练习' in pattern and any('launcher' in p for p in last_packages):
                adb('shell','am','start','-W','-n',pkg+'/.Main')
        for text,key,bounds in nodes:
            if re.search(pattern,text+' '+key):
                left,top,right,bottom=map(int,re.findall(r'\d+',bounds))
                if bottom-top<(34 if button else 8):continue
                print('UI',text[:68],bounds,flush=True)
                if button:adb('shell','input','tap',(left+right)//2,(top+bottom)//2)
                return text,bounds
        if scroll and len(nodes)>3 and i in (4,10):adb('shell','input','swipe',460,1420,460,670,420)
        time.sleep(0.5)
    print('UI packages',last_packages)
    print('UI controls:',[a[:32] for a,_,_ in nodes if a][:40])
    raise RuntimeError('Missing '+pattern)
locate('开始学习|开始练习',True)
upgrade=os.environ.get('ECHO_UPGRADE')
if upgrade=='before':
    # Old UI is drawn beneath Android 15's bars. Move the rating into the visible area.
    locate('独立说出',False,True)
    adb('shell','input','swipe',460,1510,460,910,440)
    locate('独立说出',True,True)
    time.sleep(1.5)
    adb('shell','am','force-stop',pkg)
    adb('shell','am','start','-W','-n',pkg+'/.Main')
    # The old journal button can be under the status bar. Use the persisted home counter,
    # then check the exact earlier rating in the upgraded app's journal.
    locate('开始学习|开始练习',False)
    locate(r'^1 $',False)
    print('PASS seeded one self-rated exercise in the previous release, persisted after restart')
    raise SystemExit(0)
if os.environ['TAG']!='v2.1.0-beta.1':
    locate('▶ 听原声',True,True)
    time.sleep(3)
    locate('^播放结束 ',False,True)
    print('PASS original signed app played the bundled example before microphone access')
    # WebView 113 may expose the accessible label, newer WebView exposes the selected value.
    locate(r'^(?:播放速度|1[.]0×) ',True)
    locate(r'^0[.]8× ',True)
    locate('▶ 听原声',True,True)
    time.sleep(3)
    locate('^播放结束 ',False,True)
    print('PASS signed app selected 0.8x speed and finished a second listen')
if os.environ.get('API')=='36' and os.environ['TAG']=='v2.1.0-beta.3':
    locate('● 跟读',True,True)
    locate('permission_deny_button$',True)
    locate('未获麦克风授权',False,True)
    assert 'android.permission.RECORD_AUDIO: granted=true' not in adb('shell','dumpsys','package',pkg)
    print('PASS declined Android permission, warning shown without microphone access')
locate('● 跟读',True,True)
provider=os.environ.get('ECHO_WEBVIEW')
if provider=='after':
    assert 'android.permission.RECORD_AUDIO: granted=true' in adb('shell','dumpsys','package',pkg)
else:
    locate('permission_allow_foreground_only_button|permission_allow_button',True)
status,_=locate('正在录音|未检测到足够声音|麦克风未能启动|麦克风不可用|没有检测到麦克风|已停止采集|录音中断|无法启动录音|当前环境不支持录音|未获麦克风授权')
if os.environ['TAG']!='v2.1.0-beta.1':
    assert re.search('正在录音|未检测到足够声音',status),status
    if '正在录音' in status:locate('未检测到足够声音',False,True)
    # Use an original bundled sentence, through the actual Android DocumentsUI.
    with zipfile.ZipFile('Echo-Android.apk') as z:
        with open('echo-qa.wav','wb') as w:w.write(z.read('assets/line2.wav'))
    adb('push','echo-qa.wav','/sdcard/Download/echo-qa.wav')
    adb('shell','am','broadcast','-a','android.intent.action.MEDIA_SCANNER_SCAN_FILE','-d','file:///sdcard/Download/echo-qa.wav')
    locate('导入跟读录音',True,True)
    time.sleep(1)
    drawer=False
    for attempt in range(12):
        try:nodes=read()
        except (ET.ParseError,subprocess.SubprocessError) as e:
            print('Retrying DocumentsUI snapshot',type(e).__name__,flush=True)
            time.sleep(1);continue
        if any('echo-qa' in x[0] for x in nodes):break
        if drawer and any(x[0]=='Downloads' for x in nodes):
            locate('^Downloads ',True)
            break
        if not drawer and attempt>=2 and any('Show roots' in x[0] or 'Open navigation' in x[0] for x in nodes):
            locate('Show roots|Open navigation',True)
            drawer=True
        time.sleep(1)
    locate(r'^echo-qa(?:[.]wav)? ',True)
    # The shipped Moonshine model also decoded this fixture on stock WebView 91.
    # Require a real transcript both before and after the provider update.
    transcript,_=locate('听到 · ',False,True)
    assert 'notebook' in transcript.lower() or 'leave' in transcript.lower(),transcript
    print('PASS Android UI, SAF WAV input, local ASR output')
    if provider=='before':
        locate('导入录音 2[.]68 秒',False,True)
        locate('回听录音',True,True)
        time.sleep(3)
        locate('保存这次录音',True,True)
        print('WebView 91: tested local ASR, replay and requested retention')
    adb('shell','input','swipe',460,1450,460,520,420)
    locate('基本掌握',True,True)
    time.sleep(1.5)
    adb('shell','am','force-stop',pkg)
    adb('shell','am','start','-W','-n',pkg+'/.Main')
    _,bounds=locate('^记录 ',True)
    if int(os.environ['API'])>=34:
        top=128
        if os.getenv('ECHO_SMALL')=='1':
            lines=adb('shell','dumpsys','window','displays').splitlines()
            bars=[line for line in lines if 'type=statusBars' in line and 'frame=' in line]
            heights=[int(h) for line in bars for h in re.findall(r'frame=\[0,0\]\[720,(\d+)\]',line)]
            assert heights and 0<max(heights)<300, [b[:140] for b in bars[:2]]
            top=max(heights)
            print('Measured top inset',top)
        assert int(re.findall(r'\d+',bounds)[1])>=top,'Journal overlaps the test device status bar'
    if upgrade=='after':
        locate('2 次练习',False)
        locate('1 次独立说出',False)
        print('PASS Android in-place upgrade retained previous exercise')
    elif provider=='after':
        locate('2 次练习',False)
        locate('^回听 ',False,True)
        print('PASS old practice record and saved audio still available after WebView update')
    else:
        locate('1 次练习',False)
    locate('notebook|leave',False,True)
    if provider=='before':
        locate('^回听 ',True,True)
        print('PASS WebView 91 kept transcript, saved recording and self-rating')
    locate('重练此句',False,True)
    print('PASS Android launch and persisted practice history')
print('Permission transition:',status)
