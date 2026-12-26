from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
import time,mimetypes
ROOT=Path.cwd()
BASE='https://darkru2004.github.io/BAS2/'
def route(r):
 p=urlsplit(r.request.url).path
 if p.startswith('/BAS2/'): f=ROOT/(p[6:] or 'index.html')
 elif p.startswith('/BAG1/'): f=ROOT/'bag-test'/p[6:]
 else: return r.abort()
 if f.is_dir(): f=f/'index.html'
 if not f.is_file(): return r.fulfill(status=404,body='not found')
 r.fulfill(path=str(f),content_type='text/javascript' if f.suffix in ('.js','.mjs') else (mimetypes.guess_type(str(f))[0] or 'application/octet-stream'))
with sync_playwright() as p:
 b=p.chromium.launch()
 contexts=[b.new_context(viewport={'width':390,'height':844},service_workers='block') for _ in range(2)]
 pages=[c.new_page() for c in contexts];errors=[]
 for c,q in zip(contexts,pages):
  c.route('https://darkru2004.github.io/**',route)
  q.on('pageerror',lambda e:errors.append(str(e)))
  q.add_init_script("""window.__events=[];window.addEventListener('message',e=>{if(e.data?.type)window.__events.push(e.data)});""")
 h,g=pages
 h.goto(BASE);h.locator('[data-game="azul"]').first.click();h.locator('#library-play').click();h.locator('#network-play').click()
 h.locator('#net-count').select_option('2');h.locator('#net-create').click()
 h.locator('#net-total').wait_for(timeout=25000)
 assert h.locator('#net-total').input_value()=='4'
 assert h.locator('[data-bot]').count()==2
 code=h.locator('#net-lobby h1').inner_text()
 g.goto(BASE+'?online='+code+'&game=azul#library');g.locator('#net-join').click()
 h.locator('#net-start:enabled').wait_for(timeout=25000);h.locator('#net-start').click()
 for q in pages:
  q.locator('#game-frame iframe').wait_for(timeout=25000)
  fr=q.frame_locator('#game-frame iframe');fr.locator('.az-board').first.wait_for(timeout=25000)
  assert fr.locator('.az-board').count()==4
  assert fr.locator('.av.is-bot').count()==2
  assert fr.locator('.av.is-bot img').count()==2
 print('LIVE Azul two actual clients + two AI, bot portraits present',flush=True)
 start=time.monotonic();done=False;botmoves=False;humanmoves=set()
 while time.monotonic()-start<190:
  for i,q in enumerate(pages):
   fr=q.frame_locator('#game-frame iframe')
   # Use actual game input handlers, no state injection.
   try:
    fr.locator('.g-azul').evaluate("""root=>{const wall=root.querySelector('.az-me [data-wall]:not([disabled])');if(wall){wall.click();return;}const blocked=root.querySelector('.az-me [data-blocked]');if(blocked){blocked.click();return;}const selected=root.querySelector('.az-me [data-row].az-valid');if(selected){selected.click();return;}const t=root.querySelector('[data-src][data-color]:not([disabled])');if(t)t.click();}""",timeout=1200)
   except:pass
  event=h.evaluate("window.__events.filter(e=>e.type==='NET_SEND'&&e.payload?.data?.kind==='snapshot').at(-1)")
  if event:
   assert event['payload']['to']==1
   v=event['payload']['data']['view']
   assert 'bag' not in v or not v['bag']
   for ev in v.get('events',[]):
    if ev.get('type') in ('draft','wall'):
     if ev.get('player') in (2,3):botmoves=True
     elif ev.get('player') in (0,1):humanmoves.add(ev['player'])
  if h.frame_locator('#game-frame iframe').locator('.ba-rank-row').count()==4:
   g.frame_locator('#game-frame iframe').locator('.ba-rank-row').first.wait_for(timeout=20000)
   assert g.frame_locator('#game-frame iframe').locator('.ba-rank-row').count()==4
   h.get_by_text('저장 완료 · 결과 확인 후 나가기',exact=True).wait_for(timeout=20000)
   g.get_by_text('저장 완료 · 결과 확인 후 나가기',exact=True).wait_for(timeout=20000)
   done=True;break
  h.wait_for_timeout(100)
 assert botmoves,'no AI moves'
 assert humanmoves=={0,1},humanmoves
 assert done,'match not completed'
 assert not errors,errors
 assert h.evaluate("window.__events.filter(e=>e.type==='NET_SEND').every(e=>e.payload.to===1)")
 print('LIVE Azul complete, 4 rankings and both ACK, AI and both humans acted, hidden bag masked',flush=True)
 h.locator('#game-close').click();g.locator('#game-close').click();b.close()
