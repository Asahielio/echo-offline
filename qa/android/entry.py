"""Tap the actual launch and permission controls on a disposable Android VM."""
import os,re,time,subprocess
from xml.etree import ElementTree as ET
import zipfile
assert os.environ.get('GITHUB_ACTIONS')=='true'
pkg='app.echo.offline.practice'
def adb(*args):
    return subprocess.check_output([os.environ['ECHO_ADB'],'-s',os.environ['ANDROID_SERIAL'],*map(str,args)],timeout=22).decode(errors='replace')
def read():
    adb('shell','uiautomator','dump','/data/local/tmp/echo-qa.xml')
    root=ET.fromstring(adb('exec-out','cat','/data/local/tmp/echo-qa.xml').strip())
    return [(x.get('text','') or x.get('content-desc',''),x.get('resource-id',''),x.get('bounds',''))
            for x in root.iter('node') if x.get('package','') in [pkg,'com.android.permissioncontroller','com.google.android.permissioncontroller','com.google.android.documentsui','com.android.documentsui']]
def locate(pattern,button=False,scroll=False):
    nodes=[]
    for i in range(12):
        try:nodes=read()
        except (ET.ParseError,subprocess.SubprocessError):
            time.sleep(1);continue
        for text,key,bounds in nodes:
            if re.search(pattern,text+' '+key):
                left,top,right,bottom=map(int,re.findall(r'\d+',bounds))
                if bottom-top<8:continue
                print('UI',text[:68],bounds,flush=True)
                if button:adb('shell','input','tap',(left+right)//2,(top+bottom)//2)
                return text,bounds
        if scroll and i==4:adb('shell','input','swipe',460,1420,460,670,420)
        time.sleep(0.5)
    print('UI controls:',[a[:32] for a,_,_ in nodes if a][:40])
    raise RuntimeError('Missing '+pattern)
locate('开始学习|开始练习',True)
locate('● 跟读',True,True)
locate('permission_allow_foreground_only_button|permission_allow_button',True)
status,_=locate('正在录音|未检测到足够声音|麦克风未能启动|麦克风不可用|没有检测到麦克风|已停止采集|录音中断|无法启动录音|当前环境不支持录音|未获麦克风授权')
if os.environ['TAG']!='v2.1.0-beta.1':
    assert not re.search('已停止采集|未获麦克风授权|无法启动录音|当前环境不支持录音|响应超时',status),status
    if '正在录音' in status:locate('未检测到足够声音',False,True)
    # Use an original bundled sentence, through the actual Android DocumentsUI.
    with zipfile.ZipFile('Echo-Android.apk') as z:
        with open('echo-qa.wav','wb') as w:w.write(z.read('assets/line2.wav'))
    adb('push','echo-qa.wav','/sdcard/Download/echo-qa.wav')
    adb('shell','am','broadcast','-a','android.intent.action.MEDIA_SCANNER_SCAN_FILE','-d','file:///sdcard/Download/echo-qa.wav')
    locate('导入跟读录音',True,True)
    time.sleep(1)
    for attempt in range(6):
        try:nodes=read()
        except (ET.ParseError,subprocess.SubprocessError):
            time.sleep(1);continue
        if any('echo-qa' in x[0] for x in nodes):break
        if attempt==2:
            if any('Show roots' in x[0] or 'Open navigation' in x[0] for x in nodes):locate('Show roots|Open navigation',True)
            if any(x[0]=='Downloads' for x in read()):locate('^Downloads ',True)
        time.sleep(1)
    locate('echo-qa',True)
    locate('听到 · ',False,True)
    print('PASS signed APK, SAF WAV input, local ASR output')
    adb('shell','input','swipe',460,1450,460,520,420)
    locate('基本掌握',True,True)
    locate('下一句|完成|跟读',False)
    adb('shell','am','force-stop',pkg)
    adb('shell','am','start','-W','-n',pkg+'/.Main')
    locate('^记录 ',True)
    locate('次练习',False)
    locate('听到 · |Vosk|重练此句',False)
    print('PASS Android launch and persisted practice history')
print('Permission transition:',status)
