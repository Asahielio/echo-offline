"""Tap the actual launch and permission controls on a disposable Android VM."""
import os,re,time,subprocess
from xml.etree import ElementTree as ET
from pathlib import Path
assert os.environ.get('GITHUB_ACTIONS')=='true'
pkg='app.echo.offline.practice'
def adb(*args):
    return subprocess.check_output([os.environ['ECHO_ADB'],'-s',os.environ['ANDROID_SERIAL'],*map(str,args)],timeout=22).decode(errors='replace')
def read():
    adb('shell','uiautomator','dump','/data/local/tmp/echo-qa.xml')
    root=ET.fromstring(adb('exec-out','cat','/data/local/tmp/echo-qa.xml').strip())
    return [(x.get('text','') or x.get('content-desc',''),x.get('resource-id',''),x.get('bounds',''))
            for x in root.iter('node') if x.get('package','') in [pkg,'com.android.permissioncontroller','com.google.android.permissioncontroller']]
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
status,_=locate('正在录音|未检测到足够声音|麦克风|已停止采集|录音中断|无法启动录音|当前环境不支持录音')
if os.environ['TAG']!='v2.1.0-beta.1':
    assert not re.search('已停止采集|未获麦克风授权|无法启动录音|当前环境不支持录音|响应超时',status),status
    locate('导入跟读录音',False,True)
print('Permission transition:',status)
