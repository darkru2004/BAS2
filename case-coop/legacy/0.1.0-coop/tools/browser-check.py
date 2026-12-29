#!/usr/bin/env python3
"""Run on the archive side, against final package bytes; no network dependencies.
pip install playwright && python -m playwright install chromium
"""
import argparse, functools, http.server, json, pathlib, subprocess, threading, time, math, os
from playwright.sync_api import sync_playwright

PARENT = r"""<!doctype html><meta charset="utf-8"><style>html,body{margin:0}iframe{border:0;width:100vw;height:100vh;display:block}</style>
<script>
window.f=[];window.messages=[];window.off=new Set();
window.send=(seat,type,payload)=>f[seat].contentWindow.postMessage({type,protocolVersion:1,payload},location.origin);
window.openFrames=n=>{for(let i=0;i<n;i++){const el=document.createElement('iframe');el.src='/game/index.html?baCaseTest=1';f.push(el);document.body.append(el);}};
window.addEventListener('message',e=>{
 const seat=f.findIndex(x=>x.contentWindow===e.source);
 if(seat<0||e.origin!==location.origin||e.data?.protocolVersion!==1)return;
 const {type,payload}=e.data;messages.push({seat,type,payload});
 if(type==='NET_SEND'&&!off.has(seat)&&!off.has(payload.to)&&f[payload.to])
  send(payload.to,'NET_RECEIVE',{matchId:payload.matchId,from:seat,data:payload.data});
});
window.sendPresence=(matchId,n)=>{for(let i=0;i<n;i++)send(i,'NET_STATUS',{matchId,seat:i,online:!off.has(i),locked:true,count:n,seats:Array.from({length:n},(_,seat)=>({seat,online:!off.has(seat),compatible:!off.has(seat)}))})};
window.summaries=()=>f.map(x=>{const t=x.contentWindow.__BAS2_CASE_TEST__;const {view,context}=t.inspect();return {managed:t.managed,phase:context?.phase,matchId:context?.matchId,revision:context?.revision,actors:view?.actors,waiting:context?.waiting,acked:context?.acked,seat:context?.seat,error:context?.error};});
window.step=()=>{for(const x of f){const t=x.contentWindow.__BAS2_CASE_TEST__;if(t.inspect().context?.phase==='running')t.step();}};
</script><body></body>"""

def require(ok, message):
    if not ok:
        raise AssertionError(message)

def manifest_identity(root, fixture):
    module = (pathlib.Path(__file__).resolve().parent / 'package.mjs').as_uri()
    code = f"import {{verifyStatic,requiredChecks}} from {json.dumps(module)};const i=await verifyStatic(process.argv[1],{{fixture:process.argv[2]==='fixture'}});console.log(JSON.stringify({{identity:i,required:requiredChecks(i)}}));"
    return json.loads(subprocess.check_output(['node','--input-type=module','-e',code,str(root),'fixture' if fixture else 'production'], text=True))

def roster(n,h):
    return [{'seat':i,'type':'human','character':None,'profile':{'name':f'테스트 {i+1}','portrait':None}} if i<h else
            {'seat':i,'type':'ai','character':{'id':f'case-bot-{i}','name':f'봇 {i+1}','skill':1+(i*3)%10,
            'traits':{'aggression':4,'risk':6,'patience':5,'bluff':7},'portrait':None,'expressions':{},'lines':{'start':['테스트 대사'],'win':['승리']}}} for i in range(n)]

def valid_result(p,start,variant):
    require(all(p.get(k)==start[k] for k in ['matchId','gameId','gameVersion']) and p.get('status')=='completed' and isinstance(p.get('durationMs'),(int,float)) and math.isfinite(p['durationMs']) and p['durationMs']>=0,'결과 ID/시간 오류')
    if variant=='competitive':
        a=p.get('ranking',[]);n=len(start['players']);r=sorted(x['rank'] for x in a)
        require(len(a)==n and sorted(x['seat'] for x in a)==list(range(n)) and all(type(x)==int and x==r.index(x)+1 for x in r),'순위/좌석 오류')
        scores=[x['score'] for x in a]
    else:
        a=p.get('result',{})
        require(a.get('outcome') in ['win','lose','draw','completed'],'솔로/협력 결과 오류');scores=[a['score']]
    require(all(x is None or type(x) in (int,float) and math.isfinite(x) for x in scores),'점수 오류')

def main():
    ap=argparse.ArgumentParser();ap.add_argument('game_dir',type=pathlib.Path);ap.add_argument('report',type=pathlib.Path);ap.add_argument('--fixture',action='store_true');ap.add_argument('--timeout',type=int,default=170);args=ap.parse_args()
    root=args.game_dir.resolve();report_path=args.report.resolve()
    require(root not in report_path.parents,'리포트는 게임 폴더 밖에 저장하세요')
    meta=manifest_identity(root,args.fixture);ident=meta['identity']
    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self,*a,**kw):super().__init__(*a,directory=str(root),**kw)
        def do_GET(self):
            if self.path=='/':
                self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.end_headers();self.wfile.write(PARENT.encode());return
            if not self.path.startswith('/game/'):
                self.send_error(404);return
            self.path=self.path[len('/game'):];super().do_GET()
        def log_message(self,*a):pass
    server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=server.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{server.server_port}'
    report={'status':'fail','runner':'bas2-case-browser-v1','identity':ident,'checks':[]}
    variants=[(v,n) for n in ident['counts'] for v in ident['modes'] if v=='competitive' and n>=2 or v=='solo' and n==1 or v=='coop']
    default_variant,default_n=variants[0]
    def start_data(name,n,h,mode,variant,seed):
        return {'matchId':'case-'+name,'gameId':ident['gameId'],'gameVersion':ident['gameVersion'],'mode':mode,'seed':seed,'players':roster(n,h),'options':{'variant':variant},'rematchAllowed':mode=='play','exitAllowed':mode=='play'}
    with sync_playwright() as pw:
        browser=pw.chromium.launch(args=['--no-sandbox'], executable_path=os.environ.get('BAS2_CHROMIUM_PATH') or None)
        for name in meta['required']:
            context=browser.new_context(viewport={'width':390,'height':844})
            errors=[];blocked=[]
            def guard(route):
                if route.request.url.startswith(base+'/') or route.request.url.startswith(('data:','blob:')):route.continue_()
                else:blocked.append(route.request.url[:140]);route.abort()
            context.route('**/*',guard);page=context.new_page();page.on('pageerror',lambda err:errors.append(str(err)))
            begin=time.monotonic()
            def ready(h):
                page.goto(base+'/');page.evaluate('n=>openFrames(n)',h)
                page.wait_for_function("n=>messages.filter(m=>m.type==='READY').length===n",arg=h,timeout=15000)
                require(page.evaluate("()=>messages.filter(m=>m.type==='READY').every(m=>m.payload.gameId===%s&&m.payload.gameVersion===%s)"%(json.dumps(ident['gameId']),json.dumps(ident['gameVersion']))),'READY mismatch')
                page.wait_for_function('()=>f.every(x=>x.contentWindow.__BAS2_CASE_TEST__?.managed)',timeout=15000)
            def launch(s,h,online=False):
                ready(h)
                for seat in range(h):
                    packet=dict(s)
                    if online:packet.update(seed=s['seed'] if seat==0 else 0,network={'version':1,'seat':seat,'hostSeat':0})
                    page.evaluate('([seat,p])=>send(seat,"START",p)',[seat,packet])
                if online:page.evaluate('([id,h])=>sendPresence(id,h)',[s['matchId'],h])
            try:
                if name=='standalone':
                    page.goto(base+'/game/index.html?baCaseTest=1')
                    page.wait_for_function('()=>!!window.__BAS2_CASE_TEST__',timeout=15000)
                    s=start_data(name,default_n,1,'play',default_variant,44)
                    require(page.evaluate('p=>!__BAS2_CASE_TEST__.managed&&__BAS2_CASE_TEST__.startLocal(p)',s),'standalone start')
                    page.wait_for_function("()=>__BAS2_CASE_TEST__.inspect().context?.phase==='running'||__BAS2_CASE_TEST__.inspect().context?.phase==='completed'")
                elif name.startswith('viewport:'):
                    w,h=map(int,name.split(':')[1].split('x'));page.set_viewport_size({'width':w,'height':h})
                    s=start_data(name,default_n,1,'play',default_variant,44);launch(s,1)
                    page.wait_for_function("()=>summaries()[0].phase==='running'||summaries()[0].phase==='completed'")
                    require(page.evaluate('()=>{const d=f[0].contentDocument;return Math.max(d.body.scrollWidth,d.documentElement.scrollWidth)<=f[0].clientWidth+2}'),'가로 overflow')
                    before=page.evaluate('()=>summaries()[0]')
                    page.set_viewport_size({'width':h,'height':w});page.wait_for_timeout(100)
                    after=page.evaluate('()=>summaries()[0]')
                    require(after['matchId']==before['matchId'] and after['revision']>=before['revision'],'회전 시 경기 유실')
                else:
                    fields=name.split(':');mode=fields[0];online=mode=='online';auto=mode=='auto'
                    n=int(fields[1] if mode in ['online','auto'] else fields[2]);h=int(fields[2]) if online else 0 if auto else 1
                    variant=ident['networkVariant'] if online else 'competitive' if auto else fields[1]
                    s=start_data(name,n,h,'multiplayer' if online else 'auto' if auto else 'play',variant,int(fields[2]) if auto else 44)
                    launch(s,max(1,h),online)
                    if online:
                        page.wait_for_function("()=>summaries().every(x=>['running','completed'].includes(x.phase))",timeout=15000)
                        page.evaluate('id=>{off.add(1);sendPresence(id,f.length)}',s['matchId']);page.wait_for_timeout(100)
                        page.evaluate('id=>{off.delete(1);sendPresence(id,f.length)}',s['matchId'])
                        page.wait_for_function("()=>messages.filter(m=>m.type==='NET_SEND'&&m.seat===1&&m.payload.data.kind==='sync').length>=2",timeout=15000)
                    deadline=time.monotonic()+args.timeout
                    while True:
                        snapshots=page.evaluate('()=>summaries()')
                        require(not errors and all(x.get('phase')!='error' for x in snapshots),'엔진/스크립트 오류 '+str(errors or snapshots)[:300])
                        results=page.evaluate("()=>messages.filter(m=>m.type==='RESULT')")
                        if len(results)>=max(1,h):break
                        require(time.monotonic()<deadline,'경기가 종료되지 않음')
                        if not auto:page.evaluate('()=>step()')
                        page.wait_for_timeout(50)
                    require(len(results)==max(1,h) and len({x['seat'] for x in results})==max(1,h),'좌석별 RESULT 중복/누락')
                    for x in results:
                        valid_result(x['payload'],s,variant)
                        require(x['payload']==results[0]['payload'],'좌석 간 결과 불일치')
                        page.evaluate('([seat,id])=>send(seat,"ACK",{matchId:id})',[x['seat'],s['matchId']])
                    page.wait_for_function('()=>summaries().every(x=>x.acked)',timeout=5000)
                    if not online:
                        page.evaluate('p=>send(0,"START",p)',s);page.wait_for_timeout(100)
                        require(page.evaluate("()=>messages.filter(m=>m.type==='RESULT').length===1"),'중복 START 재완료')
                require(not errors,'JS 오류: '+str(errors)[:300]);require(not blocked,'외부 요청: '+str(blocked)[:300])
                report['checks'].append({'name':name,'status':'pass','seconds':round(time.monotonic()-begin,2)})
                print('PASS',name,flush=True)
            except Exception as exc:
                report['checks'].append({'name':name,'status':'fail','error':str(exc)[:500]})
                print('FAIL',name,str(exc)[:500],flush=True)
            finally:
                context.close()
        browser.close()
    server.shutdown();report['status']='pass' if all(x['status']=='pass' for x in report['checks']) else 'fail'
    report_path.parent.mkdir(parents=True,exist_ok=True);report_path.write_text(json.dumps(report,ensure_ascii=False,indent=2))
    print(report['status'].upper(),len(report['checks']),'checks',flush=True)
    return 0 if report['status']=='pass' else 1
if __name__=='__main__':raise SystemExit(main())
