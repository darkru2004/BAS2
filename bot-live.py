from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
import json,time,mimetypes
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
 pages=[c.new_page() for c in contexts]
 errors=[]
 for c,q in zip(contexts,pages):
  c.route('https://darkru2004.github.io/**',route)
  q.on('pageerror',lambda e:errors.append(str(e)))
  q.add_init_script("""window.__events=[];window.addEventListener('message',e=>{if(e.data?.type)window.__events.push(e.data)});""")
 h,g=pages
 h.goto(BASE)
 h.locator('[data-game="exploding-kittens"]').first.click()
 h.locator('#library-play').click()
 h.locator('#network-play').click()
 h.locator('#net-count').select_option('2')
 h.locator('#net-create').click()
 h.locator('#net-total').wait_for(timeout=25000)
 assert h.locator('#net-total').input_value()=='4'
 assert h.locator('[data-bot]').count()==2
 code=h.locator('#net-lobby h1').inner_text()
 g.goto(BASE+'?online='+code+'&game=exploding-kittens#library')
 g.locator('#net-join').click()
 h.locator('#net-start:enabled').wait_for(timeout=25000)
 h.locator('#net-start').click()
 for q in pages:
  q.locator('#game-frame iframe').wait_for(timeout=25000)
  fr=q.frame_locator('#game-frame iframe')
  fr.locator('.ek-opp').first.wait_for(timeout=25000)
  assert fr.locator('.ek-opp').count()==3
  assert fr.locator('.ek-role-ai').count()==2
 print('LIVE two real clients + two AI seated',flush=True)
 start=time.monotonic();done=False;botmoves=False
 while time.monotonic()-start<160:
  for q in pages:
   fr=q.frame_locator('#game-frame iframe')
   for sel in ['#m-pass','#overlay [data-pos="0"]','#m-peek-ok','#overlay [data-type]','#btn-draw:enabled']:
    x=fr.locator(sel).first
    if x.count() and x.is_visible() and x.is_enabled():
     try:x.click(timeout=700)
     except:pass
     break
  events=h.evaluate("window.__events.filter(e=>e.type==='NET_SEND'&&e.payload?.data?.t==='view')")
  if events:
   assert all(e['payload']['to']==1 for e in events)
   for ev in events[-3:]:
    s=ev['payload']['data']['state'];assert all(x is None for x in s['deck']);assert all(x is None for i,p in enumerate(s['players']) if i!=1 for x in p['hand'])
    if any(x.get('seat') in (2,3) and x.get('k') in ('draw','play','insert','nope','out') for x in s['ev']):botmoves=True
  if h.frame_locator('#game-frame iframe').locator('.ek-rank-item').count()==4:
   g.frame_locator('#game-frame iframe').locator('.ek-rank-item').first.wait_for(timeout=15000)
   assert g.frame_locator('#game-frame iframe').locator('.ek-rank-item').count()==4
   h.get_by_text('저장 완료 · 결과 확인 후 나가기',exact=True).wait_for(timeout=15000)
   g.get_by_text('저장 완료 · 결과 확인 후 나가기',exact=True).wait_for(timeout=15000)
   done=True;break
  h.wait_for_timeout(150)
 assert botmoves,'no AI moves'
 assert done,'match not completed'
 assert not errors,errors
 print('LIVE completed, four rankings, AI actions, private hands masked, both RESULT ACK',flush=True)
 # Close both rooms cleanly.
 h.locator('#game-close').click()
 g.locator('#game-close').click()
 b.close()
