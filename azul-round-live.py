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
 h.locator('#net-total').wait_for(timeout=25000);h.locator('#net-total').select_option('2')
 assert h.locator('[data-bot]').count()==0
 code=h.locator('#net-lobby h1').inner_text()
 g.goto(BASE+'?online='+code+'&game=azul#library');g.locator('#net-join').click()
 h.locator('#net-start:enabled').wait_for(timeout=25000);h.locator('#net-start').click()
 for q in pages:
  q.locator('#game-frame iframe').wait_for(timeout=25000)
  fr=q.frame_locator('#game-frame iframe');fr.locator('.az-board').first.wait_for(timeout=25000)
  assert fr.locator('.az-board').count()==2
 print('LIVE 2 human players started Azul 1.1.2',flush=True)
 start=time.monotonic();done=False;wallseats=set();rounds=1;last_rev=-1;last_change=time.monotonic();last=None
 # Intentionally never click a wall-placement button. Human draft inputs only.
 while time.monotonic()-start<150:
  for q in pages:
   fr=q.frame_locator('#game-frame iframe')
   try:
    fr.locator('.g-azul').evaluate("""root=>{const row=root.querySelector('.az-me .az-line.az-valid')||root.querySelector('.az-me .az-floor.az-valid');if(row){row.click();return;}const t=root.querySelector('[data-src][data-color]:not([disabled])');if(t)t.click();}""",timeout=1200)
   except:pass
  event=h.evaluate("window.__events.filter(e=>e.type==='NET_SEND'&&e.payload?.data?.kind==='snapshot').at(-1)")
  if event:
   d=event['payload']['data'];v=d['view'];last=v
   if d['rev']!=last_rev:last_rev=d['rev'];last_change=time.monotonic()
   assert event['payload']['to']==1
   for ev in v.get('events',[]):
    if ev.get('type')=='wall':wallseats.add(ev['player'])
   if v['round']>rounds:
    rounds=v['round'];print('LIVE automatic round transition',rounds,'wall seats',wallseats,flush=True)
   if time.monotonic()-last_change>12 and v['phase']=='wall':raise AssertionError('wall stalled: '+str((v['round'],v['turn'],v['wallRow'])))
  if h.frame_locator('#game-frame iframe').locator('.ba-rank-row').count()==2:
   g.frame_locator('#game-frame iframe').locator('.ba-rank-row').first.wait_for(timeout=20000)
   assert g.frame_locator('#game-frame iframe').locator('.ba-rank-row').count()==2
   h.get_by_text('저장 완료 · 결과 확인 후 나가기',exact=True).wait_for(timeout=20000)
   g.get_by_text('저장 완료 · 결과 확인 후 나가기',exact=True).wait_for(timeout=20000)
   done=True;break
  h.wait_for_timeout(80)
 assert rounds>=2,('no next round',last)
 assert wallseats=={0,1},wallseats
 assert done,('match not completed',last)
 assert not errors,errors
 # No guest wall actions were ever sent; authority resolved every forced placement.
 guest_moves=g.evaluate("window.__events.filter(e=>e.type==='NET_SEND'&&e.payload?.data?.kind==='action').map(e=>e.payload.data.move.type)")
 assert guest_moves and set(guest_moves)=={'draft'},guest_moves
 print('LIVE 2P full match complete; both wall seats auto-placed, rounds advanced, no guest wall actions, both ACK',flush=True)
 h.locator('#game-close').click();g.locator('#game-close').click();b.close()
