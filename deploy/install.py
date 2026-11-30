#!/usr/bin/env python3
"""Guarded initial rollout into an existing Nginx/McLary portfolio.

Usage: python3 deploy/install.py RELEASE_DIR EXPECTED_PORTFOLIO_BUNDLE_SHA256
Run as root after extracting a verified release and installing the official Node
runtime. A backup and rollback.sh are created before any live file is changed.
"""
import datetime
import gzip
import hashlib
import json
import os
from pathlib import Path
import pwd
import re
import shlex
import shutil
import subprocess
import sys
import time
import urllib.request

release = Path(sys.argv[1]).resolve()
expected = sys.argv[2]
site = Path('/var/www/mclary/current').resolve()
conf = Path('/etc/nginx/conf.d/mclary.conf')
link = Path('/opt/ipray/current')
unit = Path('/etc/systemd/system/ipray.service')
assert release.is_dir() and str(release).startswith('/opt/ipray/releases/')
assert (release/'dist/source/ipray-source.tar.gz').is_file()
node = Path('/opt/ipray/runtime/node-v24.22.3-linux-x64/bin/node')
assert node.is_file(), 'Verified Node runtime must be installed first'
original_conf = conf.read_text()
assert 'location ^~ /ipray/' not in original_conf, 'Use an update release; already installed'
home = (site/'index.html').read_text()
matches = re.findall(r'/assets/index-[A-Za-z0-9_-]+\.js', home)
assert len(set(matches)) == 1, 'Cannot uniquely identify the host bundle'
old_url = matches[0]
old_bundle = site/old_url.lstrip('/')
original_bundle = old_bundle.read_bytes()
assert hashlib.sha256(original_bundle).hexdigest() == expected, 'Host bundle changed; do not overwrite'
bundle_text = original_bundle.decode('utf-8')
assert bundle_text.count('un=[') == 1 and '"id": "ipray"' not in bundle_text
project = json.loads((release/'deploy/portfolio-project.json').read_text())
new_bundle = bundle_text.replace('un=[', 'un=['+json.dumps(project, ensure_ascii=False)+',', 1).encode()
new_hash = hashlib.sha256(new_bundle).hexdigest()[:8]
new_url = '/assets/index-'+new_hash+'.js'
html_files = [p for p in site.rglob('*.html') if old_url in p.read_text(errors='replace')]
assert site/'work/index.html' in html_files and len(html_files) >= 4
assert original_conf.count('    location / {') == 1

stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%d-%H%M%S')
backup = Path('/var/www/mclary/backups')/('ipray-'+stamp)
backup.mkdir(parents=True)
shutil.copy2(conf, backup/'mclary.conf')
shutil.copy2(old_bundle, backup/old_bundle.name)
old_link = os.readlink(link) if link.is_symlink() else None
if link.exists() and not link.is_symlink(): raise RuntimeError('Existing non-symlink app path')
unit_existed = unit.exists()
was_active = subprocess.run(['systemctl','is-active','--quiet','ipray']).returncode == 0
was_enabled = subprocess.run(['systemctl','is-enabled','--quiet','ipray']).returncode == 0
if unit_existed: shutil.copy2(unit,backup/'ipray.service')
for file in html_files:
    target=backup/'pages'/file.relative_to(site)
    target.parent.mkdir(parents=True,exist_ok=True)
    shutil.copy2(file,target)
    compressed=Path(str(file)+'.gz')
    if compressed.exists(): shutil.copy2(compressed,Path(str(target)+'.gz'))
manifest={'release':str(release),'site':str(site),'oldBundle':old_url,'newBundle':new_url,'previousRelease':old_link,'htmlFiles':[str(p.relative_to(site)) for p in html_files]}
(backup/'manifest.json').write_text(json.dumps(manifest,indent=2))

def run(*args): subprocess.run(args,check=True)
def atomic(path,data):
    tmp=Path(str(path)+'.ipray-new')
    tmp.write_bytes(data);tmp.chmod(0o644);os.replace(tmp,path)
def restore():
    shutil.copy2(backup/'mclary.conf',conf)
    for file in html_files:
        saved=backup/'pages'/file.relative_to(site)
        shutil.copy2(saved,file)
        if Path(str(saved)+'.gz').exists(): shutil.copy2(Path(str(saved)+'.gz'),Path(str(file)+'.gz'))
    if old_link:
        tmp=Path('/opt/ipray/current.restore');tmp.symlink_to(old_link);os.replace(tmp,link)
    else:
        if link.is_symlink(): link.unlink()
    if unit_existed:
        shutil.copy2(backup/'ipray.service',unit)
        run('systemctl','daemon-reload')
        run('systemctl','restart' if was_active else 'stop','ipray')
        run('systemctl','enable' if was_enabled else 'disable','ipray')
    else:
        subprocess.run(['systemctl','disable','--now','ipray'],check=False)
    run('nginx','-t');run('systemctl','reload','nginx')

# A standalone recovery script remains usable after the install process exits.
lines=['#!/bin/bash','set -euo pipefail','cp -p '+shlex.quote(str(backup/'mclary.conf'))+' '+shlex.quote(str(conf))]
for file in html_files:
    saved=backup/'pages'/file.relative_to(site)
    lines.append('cp -p '+shlex.quote(str(saved))+' '+shlex.quote(str(file)))
    if Path(str(saved)+'.gz').exists():lines.append('cp -p '+shlex.quote(str(saved)+'.gz')+' '+shlex.quote(str(file)+'.gz'))
if old_link:lines.append('ln -sfn '+shlex.quote(old_link)+' /opt/ipray/current')
if unit_existed:lines.extend(['cp -p '+shlex.quote(str(backup/'ipray.service'))+' '+str(unit),'systemctl daemon-reload','systemctl '+('restart' if was_active else 'stop')+' ipray','systemctl '+('enable' if was_enabled else 'disable')+' ipray'])
else:lines.append('systemctl disable --now ipray')
lines.extend(['nginx -t','systemctl reload nginx'])
(backup/'rollback.sh').write_text('\n'.join(lines)+'\n');(backup/'rollback.sh').chmod(0o700)

try:
    try:pwd.getpwnam('ipray')
    except KeyError:run('useradd','--system','--user-group','--no-create-home','--shell','/sbin/nologin','ipray')
    run('chmod','-R','a+rX',str(release))
    tmp_link=Path('/opt/ipray/current.next');tmp_link.symlink_to(release);os.replace(tmp_link,link)
    shutil.copy2(release/'deploy/ipray.service',unit)
    run('systemctl','daemon-reload');run('systemctl','enable','--now','ipray')
    ready=False
    for _ in range(30):
        try:
            with urllib.request.urlopen('http://127.0.0.1:19439/',timeout=2) as r:
                ready=r.status==200
            if ready:break
        except Exception:time.sleep(.2)
    assert ready,'Application did not become healthy'
    snippet=(release/'deploy/nginx-location.conf').read_text()
    new_conf=original_conf.replace('    location / {', '\n'+snippet+'\n    location / {',1)
    atomic(conf,new_conf.encode())
    run('nginx','-t');run('systemctl','reload','nginx')
    routed=False
    for _ in range(30):
        try:
            with urllib.request.urlopen('http://127.0.0.1/ipray/',timeout=4) as r:routed=r.status==200
            if routed:break
        except Exception:time.sleep(.25)
    assert routed,'Nginx subsite route did not become healthy'
    # Install new immutable assets first; references are switched only afterward.
    atomic(site/new_url.lstrip('/'),new_bundle)
    atomic(Path(str(site/new_url.lstrip('/'))+'.gz'),gzip.compress(new_bundle))
    atomic(site/'covers/ipray-v1.webp',(release/'public/cover.webp').read_bytes())
    atomic(site/'covers/ipray.svg',(release/'design/cover.svg').read_bytes())
    for file in html_files:
        text=file.read_text().replace(old_url,new_url)
        atomic(file,text.encode())
        if Path(str(file)+'.gz').exists():atomic(Path(str(file)+'.gz'),gzip.compress(text.encode()))
    for route in ['/','/work/','/texite/','/collection/','/files/','/bw/','/rift-timer/','/ipray/','/ipray/app.js','/ipray/LICENSE','/ipray/source/ipray-source.tar.gz']:
        with urllib.request.urlopen('http://127.0.0.1'+route,timeout=5) as r:assert r.status==200,route
    print(json.dumps({'status':'deployed','backup':str(backup),'release':str(release),'portfolioBundle':new_url,'pagesUpdated':len(html_files)}))
except BaseException:
    restore()
    raise
