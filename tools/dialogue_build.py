#!/usr/bin/env python3
"""Platform-owned dialogue source -> standalone snapshot / offline live bundle."""
import argparse
import json
import re
from pathlib import Path

ROOT=Path(__file__).resolve().parent.parent
DATA=ROOT/"data/dialogue"
def read(path): return json.loads(path.read_text(encoding="utf-8"))
def snapshot(game):
    gid={"ticket-to-ride-nordic":"ticket-to-ride","splendor-full":"splendor"}.get(game,game)
    old={c["id"]:c for c in read(DATA/"characters.json")["characters"]}
    active=read(ROOT/"data/characters.json")["characters"]
    ids={c["id"] for c in active}
    extra=read(DATA/"supplement.json")
    characters={}
    for c in active:
        cid=c["id"]
        previous=old.get(cid,{})
        characters[cid]={"name":c["name"],
            "lines":{**previous.get("lines",{}),**extra["characters"].get(cid,{})},
            "gameLines":previous.get("gameTweaks",{}).get(gid,{}).get("lines",{}),
            "withLines":{k:v for k,v in previous.get("withLines",{}).items() if k in ids}}
    characters.update(extra.get("localActors",{}).get(gid,{}))
    path=DATA/"packs"/(gid+".json")
    events=read(path).get("events",{}) if path.is_file() else {}
    return {"gameId":gid,"characters":characters,"events":events}
def js_data(game):
    return "window.__BA_DIALOGUE_DATA__="+json.dumps(snapshot(game),ensure_ascii=False,separators=(",",":")).replace("<","\\u003c")+";\n"
def bundle(game):
    return js_data(game)+(ROOT/"src/dialogue-runtime.js").read_text(encoding="utf-8")
DATA_RE=r"<!-- BA_DIALOGUE_DATA_BEGIN -->[\s\S]*?<!-- BA_DIALOGUE_DATA_END -->"
RUNTIME_RE=r"<!-- BA_DIALOGUE_RUNTIME_BEGIN -->[\s\S]*?<!-- BA_DIALOGUE_RUNTIME_END -->"
def embed(game,html):
    data="<!-- BA_DIALOGUE_DATA_BEGIN -->\n<script>"+js_data(game).strip()+"</script>\n<!-- BA_DIALOGUE_DATA_END -->"
    runtime="<!-- BA_DIALOGUE_RUNTIME_BEGIN -->\n<script>"+(ROOT/"src/dialogue-runtime.js").read_text(encoding="utf-8")+"</script>\n<!-- BA_DIALOGUE_RUNTIME_END -->"
    if re.search(DATA_RE,html):
        if len(re.findall(DATA_RE,html))!=1 or len(re.findall(RUNTIME_RE,html))!=1: raise ValueError("Ambiguous dialogue markers")
        return re.sub(RUNTIME_RE,lambda _:runtime,re.sub(DATA_RE,lambda _:data,html))
    match=re.search(r"<head(?:\s[^>]*)?>",html,re.I)
    if not match: raise ValueError("Missing HTML head")
    return html[:match.end()]+"\n"+data+"\n"+runtime+"\n"+html[match.end():]
def stage(game,dest):
    path=dest/"index.html"
    html=path.read_text(encoding="utf-8")
    if len(re.findall(DATA_RE,html))!=1 or len(re.findall(RUNTIME_RE,html))!=1:
        raise ValueError("Missing or duplicate platform-owned dialogue blocks: "+game)
    html=re.sub(DATA_RE,lambda _:'<script src="./ba-dialogue-live.js"></script>',html)
    html=re.sub(RUNTIME_RE,"",html)
    path.write_text(html,encoding="utf-8")
    (dest/"ba-dialogue-live.js").write_text(bundle(game),encoding="utf-8")
if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("game")
    group=p.add_mutually_exclusive_group(required=True)
    group.add_argument("--json",action="store_true")
    group.add_argument("--embed",type=Path)
    group.add_argument("--bundle",type=Path)
    a=p.parse_args()
    if a.json: print(json.dumps(snapshot(a.game),ensure_ascii=False))
    elif a.embed: a.embed.write_text(embed(a.game,a.embed.read_text(encoding="utf-8")),encoding="utf-8")
    else: a.bundle.write_text(bundle(a.game),encoding="utf-8")
