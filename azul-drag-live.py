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
def drag(q,fr,cdp,touch):
 tile=fr.locator('[data-src][data-color]:not([disabled])').first
 if not tile.count() or not tile.is_visible():return False
 tile.scroll_into_view_if_needed()
 r=tile.bounding_box();x=r['x']+r['width']/2;y=r['y']+r['height']/2
 def ev(kind,x=None,y=None):
  cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[] if x is None else [{'x':x,'y':y,'id':1,'radiusX':3,'radiusY':3}]})
 if touch: ev('touchStart',x,y);ev('touchMove',x+12,y)
 else:q.mouse.move(x,y);q.mouse.down();q.mouse.move(x+12,y,steps=2)
 try:
  fr.locator('.ba-drag-ghost').wait_for(timeout=2500)
  target=fr.locator('.az-me .az-line.az-valid').first
  if not target.count():target=fr.locator('.az-me .az-floor.az-valid').first
  target.scroll_into_view_if_needed()
  b=target.bounding_box();tx=b['x']+b['width']/2;ty=b['y']+b['height']/2
  assert 0<tx<390 and 0<ty<844,(b,tx,ty)
  if touch:
   for i in range(1,8):ev('touchMove',x+12+(tx-x-12)*i/7,y+(ty-y)*i/7)
  else:q.mouse.move(tx,ty,steps=8)
  q.wait_for_timeout(80)
  assert target.evaluate("(e)=>e.classList.contains('az-drop')"),'no drop highlight'
  if touch:ev('touchEnd')
  else:q.mouse.up()
  return True
 except:
  if touch:ev('touchCancel')
  else:q.mouse.up()
  raise
def count_moves(q):
 return q.evaluate("window.__events.filter(e=>e.type==='NET_SEND'&&e.payload?.data?.kind==='action').length")
with sync_playwright() as p:
 b=p.chromium.launch()
 contexts=[b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,service_workers='block') for _ in range(2)]
 pages=[c.new_page() for c in contexts];errors=[]
 for c,q in zip(contexts,pages):
  c.route('https://darkru2004.github.io/**',route);q.on('pageerror',lambda e:errors.append(str(e)))
  q.add_init_script("""window.__events=[];window.addEventListener('message',e=>{if(e.data?.type)window.__events.push(e.data)});""")
 h,g=pages;cdp=contexts[1].new_cdp_session(g)
 h.goto(BASE);h.locator('[data-game="azul"]').first.click();h.locator('#library-play').click();h.locator('#network-play').click()
 h.locator('#net-count').select_option('2');h.locator('#net-create').click()
 h.locator('#net-total').wait_for(timeout=25000);h.locator('#net-total').select_option('2')
 code=h.locator('#net-lobby h1').inner_text()
 g.goto(BASE+'?online='+code+'&game=azul#library');g.locator('#net-join').click()
 h.locator('#net-start:enabled').wait_for(timeout=25000);h.locator('#net-start').click()
 for q in pages:
  q.locator('#game-frame iframe').wait_for(timeout=25000);q.frame_locator('#game-frame iframe').locator('.az-board').first.wait_for(timeout=25000)
  assert q.frame_locator('#game-frame iframe').locator('.az-board').count()==2
 print('LIVE 2P 1.1.3, mobile contexts',flush=True)
 start=time.monotonic();done=False;drags=0;rounds=1;wallseats=set()
 while time.monotonic()-start<170:
  hf=h.frame_locator('#game-frame iframe');gf=g.frame_locator('#game-frame iframe')
  # Host drafts via standard tap/click. Guest never clicks a row: all drafts are real pointer drops.
  hf.locator('.g-azul').evaluate("""root=>{const row=root.querySelector('.az-me .az-line.az-valid')||root.querySelector('.az-me .az-floor.az-valid');if(row){row.click();return;}const t=root.querySelector('[data-src][data-color]:not([disabled])');if(t)t.click();}""")
  tile=gf.locator('[data-src][data-color]:not([disabled])').first
  if tile.count() and tile.is_visible() and drags<3:
   before=count_moves(g)
   assert drag(g,gf,cdp,touch=(drags!=1))
   g.wait_for_function("n=>window.__events.filter(e=>e.type==='NET_SEND'&&e.payload?.data?.kind==='action').length===n+1",arg=before,timeout=5000)
   move=g.evaluate("window.__events.filter(e=>e.type==='NET_SEND'&&e.payload?.data?.kind==='action').at(-1).payload.data.move")
   assert move['type']=='draft'
   h.wait_for_function("""m=>window.__events.filter(e=>e.type==='NET_SEND'&&e.payload?.data?.kind==='snapshot').at(-1)?.payload.data.view.events.some(e=>e.type==='draft'&&e.player===1&&e.src===m.src&&e.color===m.color&&e.row===m.row)""",arg=move,timeout=5000)
   g.wait_for_timeout(150)
   assert count_moves(g)==before+1,'drop sent duplicate'
   drags+=1
   if drags<=3:print('LIVE guest',('mouse' if drags==2 else 'touch'),'drop accepted without second tap',move,flush=True)
  elif drags>=3:
   gf.locator('.g-azul').evaluate("""root=>{const row=root.querySelector('.az-me .az-line.az-valid')||root.querySelector('.az-me .az-floor.az-valid');if(row){row.click();return;}const t=root.querySelector('[data-src][data-color]:not([disabled])');if(t)t.click();}""")
  event=h.evaluate("window.__events.filter(e=>e.type==='NET_SEND'&&e.payload?.data?.kind==='snapshot').at(-1)")
  if event:
   v=event['payload']['data']['view']
   for ev in v.get('events',[]):
    if ev.get('type')=='wall':wallseats.add(ev['player'])
   if v['round']>rounds:rounds=v['round'];print('LIVE new round',rounds,flush=True)
  if hf.locator('.ba-rank-row').count()==2:
   gf.locator('.ba-rank-row').first.wait_for(timeout=20000)
   h.get_by_text('저장 완료 · 결과 확인 후 나가기',exact=True).wait_for(timeout=20000);g.get_by_text('저장 완료 · 결과 확인 후 나가기',exact=True).wait_for(timeout=20000)
   done=True;break
  h.wait_for_timeout(80)
 assert drags>=3,drags
 assert rounds>=2 and wallseats=={0,1},(rounds,wallseats)
 assert done,'match not completed'
 assert not errors,errors
 print('LIVE full game; guest',drags,'physical draft drops; no extra tap, no duplicate request, automatic round settlements and both ACK',flush=True)
 h.locator('#game-close').click();g.locator('#game-close').click();b.close()
