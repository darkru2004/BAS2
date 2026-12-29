from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from pathlib import Path
from threading import Thread
import json, tempfile, sys, os
from playwright.sync_api import sync_playwright
source_root=Path(__file__).resolve().parent.parent
root=Path(os.environ.get('BAS2_TEST_ROOT',source_root))
class Silent(SimpleHTTPRequestHandler):
    build="test-a"
    def log_message(self,*args): pass
    def translate_path(self,path):
        if path.split("?")[0].startswith("/tests/fixtures/"):
            return str(source_root/path.split("?")[0].lstrip("/"))
        return super().translate_path(path)
    def do_GET(self):
        path=self.path.split("?")[0]
        if path in ("/sw.js","/offline-manifest.json"):
            if path=="/sw.js":
                body=(root/"sw.js").read_text().replace(os.environ.get("GITHUB_SHA","__BAS2_BUILD__"),type(self).build).encode()
            else:
                m=json.loads((root/"offline-manifest.json").read_text());m["build"]=type(self).build
                body=json.dumps(m).encode()
            self.send_response(200)
            self.send_header("Content-Type","text/javascript" if path=="/sw.js" else "application/json")
            self.send_header("Cache-Control","no-store")
            self.send_header("Content-Length",str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        return super().do_GET()

server=ThreadingHTTPServer(('127.0.0.1',0),partial(Silent,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
base=f"http://127.0.0.1:{server.server_port}"
errors=[]
catalog=json.loads((root/'data/games.json').read_text())['games']
def wait_for_catalog(page):
    if catalog:
        page.locator('[data-game="'+catalog[0]['id']+'"]').first.wait_for()
    else:
        page.get_by_text('아직 등록된 게임이 없습니다').wait_for()
def init_page(ctx):
    p=ctx.new_page()
    p.on('pageerror',lambda e: errors.append(str(e)))
    return p
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH") or None,headless=True,args=['--no-sandbox'])
    ctx=browser.new_context(viewport={'width':393,'height':852},device_scale_factor=1,is_mobile=True,has_touch=True,service_workers='block')
    p=init_page(ctx);p.goto(base);wait_for_catalog(p)
    assert p.locator('body').evaluate('(el)=>el.scrollWidth===innerWidth')
    for g in catalog:
        if g.get('spine'):
            art=p.locator(f'.library-spine[data-game="{g["id"]}"] img.spine-art')
            art.wait_for()
            art.evaluate('im=>im.decode()')
            assert art.evaluate('im=>im.naturalWidth===256 && im.naturalHeight===1024')
    p.screenshot(path='/tmp/bas2-library.png')
    p.get_by_role('link',name='캐릭터').click();p.get_by_text('50명').wait_for()
    assert p.locator('[data-character]').count()==50
    assert p.locator('[data-charsort]').count()==2
    assert not p.get_by_role('button',name='은퇴',exact=True).count()
    p.wait_for_function("document.querySelector('[data-portrait=rapi] img')?.naturalWidth > 0")
    p.wait_for_function("document.querySelector('[data-portrait=rapi] img')?.naturalWidth === 384")
    # Every legacy neutral portrait must reach the bottom of the same-size 3:4 canvas.
    legacy=json.loads((root/'data/character-art/index.json').read_text())['framing']
    for id in legacy:
        card=p.locator(f'[data-character="{id}"]')
        card.scroll_into_view_if_needed()
        portrait=card.locator('img')
        portrait.wait_for()
        portrait.evaluate("im=>im.decode()")
        assert portrait.evaluate('''(im)=>{
            if(im.naturalWidth!==384||im.naturalHeight!==512)return false;
            const cv=document.createElement('canvas');cv.width=384;cv.height=512;
            const ctx=cv.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);
            const row=ctx.getImageData(0,511,384,1).data;
            return Array.from(row).filter((a,i)=>i%4===3&&a>=32).length>30;
        }'''), id
    # The already-normalized artwork is not re-framed.
    card=p.locator('[data-character="walter"]');card.scroll_into_view_if_needed()
    card.locator('img').wait_for()
    assert card.locator('img').get_attribute('src')==json.loads((root/'data/character-art/walter.json').read_text())['images']['neutral']
    p.locator('#char-search').fill('사마의');assert p.locator('[data-character]').count()==1
    p.locator('[data-character]').click();p.get_by_role('heading',name='사마의').wait_for()
    p.wait_for_function("document.querySelector('.detail-portrait img')?.naturalWidth===384")
    assert p.locator('[data-expression]').count()==5
    assert not p.locator('#portrait-upload').count()
    neutral=p.locator('.detail-portrait img').get_attribute('src')
    p.get_by_role('button',name='기쁨',exact=True).click()
    p.wait_for_function("(src)=>document.querySelector('.detail-portrait img')?.src!==src",arg=neutral)
    assert p.locator('[data-expression=happy]').get_attribute('aria-pressed')=='true'
    p.screenshot(path='/tmp/bas2-character.png');p.get_by_role('button',name='닫기').click()
    p.get_by_role('link',name='리그').click();p.get_by_text('진행 중인 리그가 없습니다').wait_for()
    p.get_by_role('link',name='기록').click();p.get_by_text('기록이 없습니다').wait_for()
    p.get_by_role('button',name='아카이브 설정').click()
    p.get_by_role('button',name='백업 내보내기').wait_for()
    assert not p.locator('#import-art').count()
    assert not p.get_by_text('S1 캐릭터 이미지 이전').count()
    with p.expect_download() as dl: p.get_by_role('button',name='백업 내보내기').click()
    assert dl.value.suggested_filename.startswith('BAS2-backup-')
    p.get_by_role('button',name='닫기').click()
    p.get_by_role('link',name='캐릭터').click();p.locator('#char-search').fill('');p.screenshot(path='/tmp/bas2-characters.png',full_page=False)
    ctx.close()
    ctx=browser.new_context(viewport={'width':393,'height':852},device_scale_factor=1,is_mobile=True,has_touch=True,service_workers='block')
    p=init_page(ctx)
    fixture={"id":"connection-fixture","nameKo":"연결 검증 전용","nameEn":"Fixture","version":"0.0.1","players":{"min":2,"max":4},"leaguePlayers":[2,4],"modes":["competitive","auto"],"cover":base+"/cover.webp","entry":base+"/tests/fixtures/index.html","protocolVersion":1}
    p.route('**/data/games.json',lambda route: route.fulfill(json={"version":1,"games":[fixture]}))
    p.goto(base);p.locator('[data-game="connection-fixture"]').first.wait_for()
    p.get_by_role('button',name='아카이브 설정').click()
    p.locator('#human-profile-name').fill('프로필 테스트')
    p.locator('#human-profile-file').set_input_files(str(root/'icons/icon-192.png'))
    p.locator('#human-profile-preview img').wait_for()
    p.locator('#human-profile-save').click()
    p.get_by_text('내 프로필 저장 완료').wait_for()
    p.get_by_role('button',name='닫기').click()
    p.reload();p.locator('[data-game="connection-fixture"]').first.wait_for()
    spine=p.locator('.library-spine[data-game="connection-fixture"]');spine.wait_for()
    rect=spine.bounding_box();assert rect['width']<rect['height']*.4
    spine.click();p.locator('#library-picker[open]').wait_for()
    assert p.locator('.library-spine.is-pulled').count()==1
    p.locator('[data-fav="connection-fixture"]').click();p.locator('[data-fav="connection-fixture"][aria-pressed=true]').wait_for()
    p.locator('[data-picker-close]').click();p.locator('#library-picker').wait_for(state='hidden')
    p.locator('[data-filter="favorites"]').click();assert p.locator('.game-card').count()==1
    p.locator('.shelf-face[data-game="connection-fixture"]').click();p.locator('#library-play').click();p.locator('#game-count').select_option('2');p.locator('#opponent-0').select_option('rapi');p.get_by_role('button',name='경기 시작').click()
    game_frame=p.frame_locator('#game-frame iframe')
    game_frame.locator('#finish:not([disabled])').wait_for()
    assert game_frame.locator('body').evaluate("()=>current.players[0].profile.name==='프로필 테스트' && current.players[0].profile.portrait.startsWith('data:image/')")
    assert game_frame.locator('body').evaluate("()=>current.players[1].character.portrait.startsWith('data:image/webp;base64,') && Object.keys(current.players[1].character.expressions).length===5")
    first_match=game_frame.locator('body').evaluate("()=>current.matchId")
    assert game_frame.locator('body').evaluate("()=>current.rematchAllowed===true")
    # Premature rematches cannot replace an unsaved match.
    game_frame.locator('body').evaluate("()=>post('REMATCH',{matchId:current.matchId,gameId:current.gameId})")
    p.wait_for_timeout(150)
    assert game_frame.locator('body').evaluate("()=>current.matchId")==first_match
    p.frame_locator('#game-frame iframe').get_by_role('button',name='Finish fixture').click()
    p.locator('#game-status').get_by_text('저장 완료 · 결과 확인 후 나가기').wait_for()
    p.wait_for_function("id=>localStorage.getItem('fixture-ack')===id",arg=first_match)
    game_frame.locator('body').evaluate("()=>post('REMATCH',{matchId:current.matchId,gameId:current.gameId})")
    p.wait_for_function("id=>{try{const f=document.querySelector('#game-frame iframe');const m=f?.contentWindow?.eval('current?.matchId');return !!m&&m!==id;}catch(e){return false;}}",arg=first_match,timeout=15000)
    game_frame.locator('#finish:not([disabled])').wait_for()
    assert game_frame.locator('body').evaluate("()=>current.players[0].profile.name==='프로필 테스트' && current.players[1].character.id==='rapi'")
    second_match=game_frame.locator('body').evaluate("()=>current.matchId")
    assert second_match != first_match
    game_frame.get_by_role('button',name='Finish fixture').click()
    p.locator('#game-status').get_by_text('저장 완료 · 결과 확인 후 나가기').wait_for()
    p.wait_for_function("id=>localStorage.getItem('fixture-ack')===id",arg=second_match)
    assert p.locator('#game-overlay').is_visible()
    dialogs=[]
    on_dlg=lambda d:(dialogs.append(d.message),d.dismiss())
    p.on('dialog',on_dlg)
    p.locator('#game-close').click()
    p.locator('#game-overlay').wait_for(state='hidden')
    p.remove_listener('dialog',on_dlg)
    assert not dialogs, f'Unexpected confirm dialog after save: {dialogs}'
    p.get_by_role('link',name='기록').click();p.locator('.record-row').first.wait_for()
    assert p.locator('.record-row').count()==2
    p.reload();p.locator('.record-row').first.wait_for();assert p.locator('.record-row').count()==2
    p.get_by_role('link',name='리그').click();p.get_by_role('button',name='새 시즌').click();p.locator('#season-n').select_option('4');p.get_by_role('button',name='시즌 생성').click()
    p.get_by_text('정규리그 순위표').wait_for()
    p.get_by_role('button',name='AI 경기 진행').click()
    p.wait_for_function("async () => await new Promise(resolve=>{const q=indexedDB.open('board-archive-s2');q.onsuccess=()=>{const r=q.result.transaction('state').objectStore('state').get('main');r.onsuccess=()=>resolve(r.result.records.length>2)}})")
    if p.locator('#stop-auto').count():p.locator('#stop-auto').click()
    p.wait_for_timeout(300)
    assert p.locator('body').evaluate('(el)=>el.scrollWidth===innerWidth')
    p.screenshot(path='/tmp/bas2-league.png')
    ctx.close()
    # Standalone migration: real iframe with no managed handshake, no records.
    ctx=browser.new_context(viewport={'width':393,'height':852},device_scale_factor=1,is_mobile=True,has_touch=True,service_workers='block')
    p=init_page(ctx)
    local={**fixture,"id":"local-fixture","nameKo":"로컬 검증","entry":base+"/standalone-fixture/index.html","modes":["standalone"],"launchMode":"standalone","leaguePlayers":[],"onlineBots":False}
    p.route('**/data/games.json',lambda route: route.fulfill(json={"version":1,"games":[local]}))
    p.route('**/standalone-fixture/index.html*',lambda route: route.fulfill(content_type='text/html',body='<!doctype html><button id="local-ready">Local game</button><script>window.addEventListener("message",()=>document.body.dataset.message="unexpected")</script>'))
    p.goto(base);p.locator('[data-game="local-fixture"]').first.wait_for()
    p.locator('.library-spine[data-game="local-fixture"]').click();p.locator('#library-play').click()
    p.locator('#game-overlay').wait_for()
    p.frame_locator('#game-frame iframe').locator('#local-ready').wait_for()
    assert p.locator('#game-status').inner_text()=='로컬 전용 · 전적 미연동'
    assert p.frame_locator('#game-frame iframe').locator('body').get_attribute('data-message') is None
    p.locator('#game-fullscreen').click();p.locator('#game-restore').wait_for();p.locator('#game-restore').click()
    p.once('dialog',lambda d:d.accept());p.locator('#game-close').click()
    p.locator('#game-overlay').wait_for(state='hidden')
    assert p.locator('#game-frame iframe').count()==0
    p.get_by_role('link',name='기록').click()
    assert p.locator('.record-row').count()==0
    ctx.close()
    # Native managed cooperative game: options and the actual coop RESULT
    # contract reach durable personal records, not the league.
    ctx=browser.new_context(viewport={'width':393,'height':852},device_scale_factor=1,is_mobile=True,has_touch=True,service_workers='block')
    p=init_page(ctx)
    coop={**fixture,"id":"coop-fixture","nameKo":"협력 검증","entry":base+"/coop-fixture/index.html","modes":["coop","multiplayer"],"integration":"native-host","networkVariant":"coop","networkVersion":1,"leaguePlayers":[],"onlineBots":True,"resultScoreLabel":"남은 타워","localSeatSelection":True,"gameOptions":[{"id":"difficulty","label":"난이도","default":"normal","choices":[{"value":"normal","label":"보통"},{"value":"hard","label":"어려움"}]}]}
    p.route('**/data/games.json',lambda route: route.fulfill(json={"version":1,"games":[coop]}))
    p.route('**/coop-fixture/index.html*',lambda route: route.fulfill(content_type='text/html',body="""<!doctype html><button id="finish" disabled>Finish</button><script>let cur;const send=(type,payload)=>parent.postMessage({type,protocolVersion:1,payload},location.origin);addEventListener('message',e=>{if(e.source!==parent)return;if(e.data.type==='START'){cur=e.data.payload;document.body.dataset.option=cur.options.difficulty;document.body.dataset.humanSeat=cur.players.find(p=>p.type==='human').seat;document.querySelector('#finish').disabled=false;}});document.querySelector('#finish').onclick=()=>send('RESULT',{matchId:cur.matchId,gameId:cur.gameId,gameVersion:cur.gameVersion,status:'completed',durationMs:100,result:{outcome:'win',score:3}});send('READY',{gameId:'coop-fixture',gameVersion:'0.0.1',networkVersion:1});</script>"""))
    p.goto(base);p.locator('.library-spine[data-game="coop-fixture"]').click();p.locator('#library-play').click()
    assert p.locator('#network-play').inner_text()=='온라인 협력전'
    p.locator('#game-count').select_option('2');p.locator('#game-option-difficulty').select_option('hard')
    assert p.locator('#local-seat').input_value()=='random'
    p.locator('#local-seat').select_option('1')
    p.locator('#launch').click()
    cf=p.frame_locator('#game-frame iframe');cf.locator('#finish:not([disabled])').wait_for()
    assert cf.locator('body').get_attribute('data-option')=='hard'
    assert cf.locator('body').get_attribute('data-human-seat')=='1'
    cf.locator('#finish').click();p.locator('#game-status').get_by_text('저장 완료 · 결과 확인 후 나가기').wait_for()
    p.locator('#game-close').click();p.locator('#game-overlay').wait_for(state='hidden');p.get_by_role('link',name='기록').click()
    p.get_by_text('남은 타워 3',exact=False).wait_for()
    assert p.locator('.record-row').count()==1
    p.locator('[data-rfilter="league"]').click();assert p.locator('.record-row').count()==0
    ctx.close()
    # Large collection: narrow independent spines, no squeezed front images,
    # no horizontal page overflow on the phone or an 8-inch tablet viewport.
    ctx=browser.new_context(viewport={'width':393,'height':852},device_scale_factor=1,is_mobile=True,has_touch=True,service_workers='block')
    p=init_page(ctx)
    many=[{**fixture,"id":f"shelf-{i}","nameKo":f"테스트 게임 {i+1}"} for i in range(100)]
    p.route('**/data/games.json',lambda route: route.fulfill(json={"version":1,"games":many}))
    p.goto(base);p.locator('.library-spine').first.wait_for()
    assert p.locator('.library-spine').count()==100
    assert not p.locator('.library-spine img').count()
    assert p.locator('body').evaluate('(el)=>el.scrollWidth===innerWidth')
    b=p.locator('.library-spine').first.bounding_box();assert b['width']<b['height']*.4
    other=p.locator('.library-spine').nth(1).bounding_box()
    p.locator('.library-spine').first.click();p.locator('#library-picker[open]').wait_for()
    assert p.locator('.library-spine.is-pulled').count()==1
    assert p.locator('.library-spine').nth(1).bounding_box()==other
    p.locator('[data-picker-close]').click();p.locator('#library-picker').wait_for(state='hidden')
    p.locator('#game-search').fill('테스트 게임 100');assert p.locator('.library-spine').count()==1
    p.locator('#game-search').fill('');p.locator('#game-players').select_option('2')
    assert p.locator('.library-spine').count()==100
    p.set_viewport_size({'width':800,'height':1200})
    assert p.locator('body').evaluate('(el)=>el.scrollWidth===innerWidth')
    ctx.close()
    # Archive art: all shipped images decode, all four tabs fit the three target
    # orientations, and no image-based controls disappear on resize.
    ctx=browser.new_context(viewport={'width':390,'height':844},device_scale_factor=1,is_mobile=True,has_touch=True,service_workers='block')
    p=init_page(ctx);p.goto(base);wait_for_catalog(p)
    art_paths=['/'+str(x.relative_to(root)) for x in sorted((root/'data/archive-art').glob('*.webp'))]
    assert len(art_paths)==49
    assert p.evaluate("""async paths=>{const decoded=await Promise.all(paths.map(async path=>{const im=new Image();im.src=path;await im.decode();return im.naturalWidth>0&&im.naturalHeight>0}));return decoded.every(Boolean)}""",art_paths)
    for width,height in [(390,844),(750,1200),(1200,750)]:
        p.set_viewport_size({'width':width,'height':height})
        for tab in ['library','characters','league','records']:
            p.locator(f'.bottom-nav [data-tab="{tab}"]').click()
            p.wait_for_function("(tab)=>document.body.dataset.archiveTab===tab",arg=tab)
            assert p.locator('body').evaluate('(el)=>el.scrollWidth===innerWidth'),(width,height,tab)
            assert p.locator('.nav-icon').count()==4
            assert p.locator('.brand-logo').evaluate('im=>im.complete&&im.naturalWidth>0')
            assert p.locator('.topbar').evaluate("e=>getComputedStyle(e).backgroundImage.includes('P05-header-backplate')")
            # Archived textures cannot tile, and both trait rows must remain
            # inside the true nine-slice card frame instead of the ornament.
            assert p.evaluate("""()=>{const a=getComputedStyle(document.querySelector('#app'),'::before');return a.position==='fixed'&&a.backgroundRepeat.split(',').every(x=>x.trim()==='no-repeat')&&a.backgroundSize.includes('cover')}""")
            if tab=='characters':
                assert p.locator('.character-card').count()==50
                assert p.locator('.character-card').evaluate_all("""cards=>cards.every(c=>{
                    const b=c.getBoundingClientRect(),cs=getComputedStyle(c),edge=parseFloat(cs.borderBottomWidth),items=[...c.querySelectorAll('.trait-item')];
                    return edge>=10&&cs.borderImageSource.includes('P17-universal-content-panel')&&items.length===4&&items.every(e=>{const r=e.getBoundingClientRect(),bar=e.querySelector('i').getBoundingClientRect();return r.left>=b.left+edge-1&&r.right<=b.right-edge+1&&r.bottom<=b.bottom-edge-3&&bar.width>15&&bar.height>=8;})&&items[0].getBoundingClientRect().bottom<items[2].getBoundingClientRect().top;
                })"""),(width,height)

            p.screenshot(path=f'/tmp/bas2-art-{width}-{tab}.png')
    ctx.close()
    # Real service worker install, offline reload, cache isolation and update gating.
    ctx=browser.new_context(viewport={'width':393,'height':852},device_scale_factor=1,is_mobile=True,has_touch=True)
    p=init_page(ctx);p.goto(base);wait_for_catalog(p)
    p.wait_for_function("navigator.serviceWorker.controller !== null")
    assert p.evaluate("async () => (await navigator.serviceWorker.getRegistration()).scope") == base+"/"
    assert p.evaluate("""async()=>{const c=await caches.open('bas2-content-v1');return (await c.keys()).filter(r=>r.url.includes('/data/archive-art/')).length===49}""")
    assert p.evaluate("""async()=>{const c=await caches.open('bas2-content-v1');const keys=await c.keys();return keys.filter(r=>r.url.includes('/offline-games/')).length>0&&keys.filter(r=>r.url.includes('/data/character-art/')&&r.url.includes('ba-hash=')).length>=51}""")
    p.evaluate("async () => {const c=await caches.open('boardarchive-s1-test');await c.put('/s1-test',new Response('keep'));await fetch('/tests/fixtures/index.html')}")
    assert p.evaluate("""async () => {const c=await caches.open('bas2-content-v1');return !(await c.match('/tests/fixtures/index.html'))&&(await caches.keys()).includes('boardarchive-s1-test')}""")
    p.get_by_role('link',name='캐릭터').click();p.wait_for_function("document.querySelector('[data-portrait=rapi] img')?.naturalWidth > 0")
    p.wait_for_function("async ()=>{const c=await caches.open('bas2-content-v1');return (await c.keys()).some(r=>r.url.includes('/data/character-art/rapi.json?ba-hash='))}")
    p.get_by_role('link',name='라이브러리').click()
    ctx.set_offline(True);p.reload(wait_until='domcontentloaded');wait_for_catalog(p)
    p.get_by_text('오프라인 · 로컬 게임·리그·기록 사용 가능').wait_for()
    # Cold, offline launch of every registered standalone page; no BAG1 network request.
    for g in catalog:
        assert g.get('localEntry'),g['id']
        q=ctx.new_page()
        response=q.goto(base+'/'+g['localEntry'],wait_until='domcontentloaded')
        assert response and response.ok,g['id']
        assert q.locator('body').count()==1,g['id']
        assert q.evaluate("Boolean(window.BADialogue && window.BADialogue.version===1)"),g['id']
        assert q.evaluate("Boolean(window.BADialogue.say(1,'start',{actor:{id:'rapi'}}))"),g['id']
        q.close()
    # Start a real managed game while offline, using the original canonical match entry.
    p.locator('.library-spine[data-game="scout"]').click();p.locator('#library-play').click();p.locator('#launch').click()
    p.locator('#game-status').get_by_text('경기 진행 중',exact=True).wait_for(timeout=20000)
    p.once('dialog',lambda d:d.accept());p.locator('#game-close').click();p.locator('#game-overlay').wait_for(state='hidden')
    p.get_by_role('link',name='캐릭터').click();p.get_by_text('50명').wait_for()
    p.wait_for_function("document.querySelector('[data-portrait=rapi] img')?.naturalWidth > 0")
    Silent.build="test-b"
    ctx.set_offline(False)
    p.evaluate("async () => (await navigator.serviceWorker.getRegistration()).update()")
    p.locator('#update-banner').wait_for()
    p.evaluate("document.documentElement.dataset.baBusy='1'")
    p.locator('#apply-update').click();p.get_by_text('진행 중인 경기를 끝낸 후 업데이트하세요.').wait_for()
    assert p.evaluate("async () => (await navigator.serviceWorker.getRegistration()).waiting !== null")
    p.evaluate("delete document.documentElement.dataset.baBusy")
    with p.expect_navigation(wait_until='domcontentloaded'):p.locator('#apply-update').click()
    p.get_by_text('50명').wait_for()
    p.wait_for_function("async () => (await caches.keys()).includes('bas2-shell-test-b') && !(await caches.keys()).includes('bas2-shell-test-a') && (await caches.keys()).includes('bas2-content-v1')")
    assert p.evaluate("async () => (await caches.keys()).includes('boardarchive-s1-test')")
    p.get_by_role('button',name='아카이브 설정').click();p.get_by_text('앱 설치 및 오프라인').wait_for()
    p.get_by_text('전체 오프라인 준비 완료',exact=False).wait_for()
    browser.close()
server.shutdown()
assert not errors, errors
print('Browser verification passed: catalog, 4 tabs, 50 active characters, search, backup, real iframe START/RESULT/ACK, duplicate result idempotence, reload, league automatic matches, PWA full offline library, cache isolation and update gating.')

