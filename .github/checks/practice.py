from playwright.sync_api import sync_playwright,expect
from pathlib import Path
import re,sys
sys.stdout.reconfigure(encoding='utf-8')
folder=Path(__file__).resolve().parent
url='https://rongyaolee.github.io/ScoreBraille/web/'+'?lang=zh-CN&reader=notes&demo=lines&v=0.3.11'
with sync_playwright() as engine:
  b=engine.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True)
  p=b.new_page(viewport=dict(width=390,height=844),is_mobile=True,has_touch=True,accept_downloads=True)
  p.add_init_script("Object.defineProperty(window,'speechSynthesis',{value:undefined});")
  p.set_default_timeout(6000)
  p.goto(url)
  assert "0.3.11" in p.locator("footer").inner_text()
  p.on('pageerror',lambda err: print('error',err))
  def tab(label,count=44,reverse=False):
    target=p.get_by_role("button",name=label,exact=True).first
    for i in range(count+1):
      if target.count() and target.evaluate("(x)=>document.activeElement===x"):
        print(('ShiftTab' if reverse else 'Tab'),i,label,flush=True)
        return
      p.keyboard.press("Shift+Tab" if reverse else "Tab")
    print(p.locator('body').aria_snapshot()[:1300])
    raise RuntimeError("could not find "+label)
  def enter(label,reverse=False):
    tab(label,reverse=reverse)
    p.keyboard.press("Enter")
    p.wait_for_timeout(170)
  def position(pattern):
    t=p.locator("#simplePosition")
    expect(t).to_have_text(re.compile(pattern))
    print(t.inner_text(),flush=True)
  def download(label):
    tab(label)
    with p.expect_download() as dl:
      p.keyboard.press("Enter")
    item=dl.value
    data=item.path().read_bytes()
    print('SAVED',item.suggested_filename,len(data),flush=True)
    return data
  position('第 1 行.*第 1 小节.*第 1 音')
  enter('直接读谱')
  enter('下一音')
  enter('打开跳转和书签')
  expect(p.locator('#jumpNumber')).to_be_focused()
  p.keyboard.press('Control+a');p.keyboard.type('6');p.keyboard.press('Enter')
  position('第 3 行.*第 6 小节')
  enter('下一音')
  position('第 6 小节.*第 2 音.*二分音符')
  enter('记住此音')
  enter('上一小节',True)
  position('第 5 小节')
  enter('返回标记')
  position('第 6 小节.*第 2 音')
  enter('查看或导出盲文')
  expect(p.locator('#outputTitle')).to_be_focused()
  brf=download('下载 BRF')
  assert len(brf)>8 and all(32<=v<=95 or v in (12,13,10) for v in brf)
  xml=download('导出 MusicXML')
  assert b'<score-partwise' in xml
  enter('返回读屏简版')
  position('第 6 小节.*第 2 音')
  def loadfile(blob):
    tab('导入乐谱')
    with p.expect_file_chooser() as c:
      p.keyboard.press('Enter')
    c.value.set_files(dict(name='test.musicxml',mimeType='application/vnd.recordare.musicxml+xml',buffer=blob))
    p.wait_for_timeout(500)
  loadfile(b'<wrong>bad')
  expect(p.locator('#problem')).to_be_focused()
  print('Wrong file',p.locator('#problem').inner_text())
  enter('继续使用上一份乐谱')
  position('第 6 小节.*第 2 音')
  loadfile(xml)
  print('Imported',p.locator('body').aria_snapshot()[:570])
  position('第 1 小节.*第 1 音')
  enter('下一音')
  position('第 2 音')
  print('OK independent keyboard run')
  # Only the sample generator is used as an image fixture.
  # All navigation remains on the keyboard and labelled controls.
  import base64
  fixture=base64.b64decode(p.evaluate("()=>Score.linesExample().toDataURL('image/png').split(',')[1]"))
  tab('导入乐谱',reverse=True)
  with p.expect_file_chooser() as c:
    p.keyboard.press('Enter')
  c.value.set_files(dict(name='exercise-page.png',mimeType='image/png',buffer=fixture))
  position('第 1 行.*3 行.*第 1 小节')
  enter('下一行')
  position('第 2 行.*第 3 小节')
  enter('下一行')
  position('第 3 行.*第 5 小节')
  enter('下一小节')
  position('第 3 行.*第 6 小节')
  enter('下一音')
  position('第 3 行.*第 6 小节.*第 2 音.*二分音符')
  print('OK keyboard-only PNG import with independent navigation to line 3, bar 6, note 2.')
  for lang,read,next_label,repeat in [
      ('en','Read score','Next note','Where am I?'),
      ('zh-CN','直接读谱','下一音','当前位置'),
      ('fr','Lire la partition','Note suivante','Où suis-je ?'),
      ('ja','楽譜を読む','次の音符','現在位置')]:
    p.goto(url.replace("zh-CN",lang))
    enter(read)
    enter(next_label)
    enter(next_label)
    enter(repeat)
    text=p.get_by_role('status').inner_text()
    print(lang,'position feedback',text)
    # Pitch names use solfège in some localizations.
    assert re.search({'en':r'Note 3 of 4.*G 4','fr':r'Note 3 sur 4.*sol 4','zh-CN':r'第 3 音.*G 4','ja':r'3.*(?:G|ソ|ト)\s*4'}[lang],text,re.I),text
    assert '1' in text
  print("Checked all practice links and localized third-note summaries")
  b.close()
