"""Run only on the throwaway Android emulator with synthetic demo data."""
import subprocess as sp, re, time
def adb(*args):
    return sp.check_output(['adb',*args],timeout=55,text=True,errors='replace').strip()
def sh(*args):return adb('shell',*args)
def recent(t=.95):
    time.sleep(t)
    log=adb('logcat','-d','-v','raw','ReaderUtterance:I','*:S')
    adb('logcat','-c')
    out=' '.join(log.split())
    print('TalkBack → TTS:',out[:440])
    return out
assert sh('getprop','ro.kernel.qemu')=='1'
print('ABIs', sh('getprop','ro.product.cpu.abilist'))
app='io.github.rongyaolee.scorebraille'
pkg='com.android.talkback'
for path in ['tts/sink.apk','.build/android/ScoreBraille-debug.apk','download/talkback-test.apk']:
    print('Install',path,adb('install','-r',path))
service=pkg+'/com.google.android.marvin.talkback.TalkBackService'
# Avoid first-use training taking focus from the demo on this test AVD.
prefs='<map><boolean name="first_time_user" value="false"/><boolean name="has_training_exit" value="true"/></map>'
for parent in ['/data/user_de/0/','/data/user/0/']:
    folder=parent+pkg+'/shared_prefs'
    print(sh('run-as',pkg,'mkdir','-p',folder))
    sp.run(['adb','shell','-T','run-as',pkg,'tee',folder+'/'+pkg+'_preferences.xml'],input=prefs,text=True,check=True)
sh('settings','put','secure','tts_default_synth','org.example.speechtest')
sh('settings','put','secure','enabled_accessibility_services',service)
sh('settings','put','secure','accessibility_enabled','1')
time.sleep(9)
def diagnostics():
    print('Window',sh('dumpsys window | grep -E "mCurrentFocus|mFocusedApp"')[:430])
    print('A11y',sh('dumpsys accessibility | grep -Ei "TouchExploration|TalkBackService|enabledServices"')[:720])
    print('Crashes',adb('logcat','-d','-b','crash','-t','20')[-650:])
diagnostics()
print('Start',sh('am','start','-W','-n',app+'/.MainActivity'))
recent(5)
diagnostics()
def swipe():
    sh('input touchscreen swipe 240 730 820 730 110')
    return recent()
def activate():
    sh('input tap 530 810; input tap 530 810')
    return recent(1.65)
def shortcut(code):
    sh('input keycombination 57 '+str(code))
    return recent(1.5)
def move(label,limit):
    for i in range(limit):
        out=swipe() if i<5 or gestures[0] else shortcut(22)
        if i<5 and out:gestures[0]=True
        if re.search(label,out,re.I):return out
    diagnostics()
    raise AssertionError('TalkBack could not find '+label)
gestures=[False]
move(r'Next note',38)
for n in [2,3]:
    out=activate() if gestures[0] else shortcut(66)
    if not re.search('note '+str(n),out,re.I) and not out:
        out=shortcut(66)
    assert re.search('note '+str(n),out,re.I),out
print('Verified successive TalkBack note announcements', 'swipes' if gestures[0] else 'external keyboard')
