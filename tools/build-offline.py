#!/usr/bin/env python3
"""Assemble an offline Pages build from BAS2 and the registered BAG1 source."""
import hashlib
import json
import shutil
import sys
from pathlib import Path
from urllib.parse import urlparse
from dialogue_build import stage as stage_dialogue

root=Path(__file__).resolve().parent.parent
bag=Path(sys.argv[1]).resolve()
site=Path(sys.argv[2]).resolve()
build=sys.argv[3]
site.mkdir(parents=True,exist_ok=True)
for name in ("index.html","manifest.webmanifest","sw.js","src","data","icons"):
    source=root/name
    target=site/name
    if source.is_dir():
        shutil.copytree(source,target,dirs_exist_ok=True)
    else:
        shutil.copy2(source,target)
shutil.rmtree(site/"data/dialogue",ignore_errors=True) # authoring source remains in BAS2; only compiled snapshots are shipped
for file in [site/"sw.js",site/"index.html",*(site/"src").glob("*.mjs")]:
    file.write_text(file.read_text().replace("__BAS2_BUILD__",build),encoding="utf-8")
catalog=site/"data/games.json"
data=json.loads(catalog.read_text(encoding="utf-8"))
def local_path(url,game):
    u=urlparse(url)
    prefix=f"/BAG1/{game}/"
    if u.scheme!="https" or u.netloc!="darkru2004.github.io" or not u.path.startswith(prefix):
        raise ValueError(f"Unsupported game source: {url}")
    rel=Path(u.path[len(prefix):])
    if rel.is_absolute() or ".." in rel.parts or not (bag/game/rel).is_file():
        raise ValueError(f"Missing game file: {url}")
    return f"offline-games/{game}/{rel.as_posix()}"
for game in data["games"]:
    gid=game["id"]
    source=bag/gid
    dest=site/"offline-games"/gid
    meta=json.loads((source/"game.json").read_text(encoding="utf-8"))
    if meta["id"]!=gid or meta["version"]!=game["version"] or meta.get("uiRevision")!=game.get("uiRevision"):
        raise ValueError(f"Catalog/game revision mismatch: {gid}")
    # Retain the canonical remote entry for existing match IDs and pending saves.
    game["localEntry"]=local_path(game["entry"],gid)
    for field in ("cover","spine"):
        if game.get(field):
            game[field]=local_path(game[field],gid)
    shutil.copytree(source,dest,dirs_exist_ok=True)
    stage_dialogue(gid,dest)
    # Register the actual package integrity using the same sorted-file convention.
    h=hashlib.sha256()
    size=0
    for file in sorted((p for p in source.rglob("*") if p.is_file()),key=lambda p: tuple(s.casefold() for s in p.relative_to(source).parts)):
        body=file.read_bytes()
        size+=len(body)
        h.update(file.relative_to(source).as_posix().encode())
        h.update(b"\0")
        h.update(hashlib.sha256(body).digest())
    game["bytes"]=size
    game["sha256"]=h.hexdigest()
catalog.write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
files=[]
for file in sorted(p for p in site.rglob("*") if p.is_file()):
    path=file.relative_to(site).as_posix()
    if path in ("sw.js","offline-manifest.json",".nojekyll"): continue
    body=file.read_bytes()
    files.append({"path":path,"bytes":len(body),"sha256":hashlib.sha256(body).hexdigest()})
manifest={"build":build,"totalBytes":sum(f["bytes"] for f in files),"files":files}
(site/"offline-manifest.json").write_text(json.dumps(manifest,separators=(",",":")),encoding="utf-8")
(site/".nojekyll").touch()
print(f"Offline build: {len(files)} files, {manifest['totalBytes']} bytes, {len(data['games'])} games")
