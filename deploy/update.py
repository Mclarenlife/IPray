#!/usr/bin/env python3
"""Update the existing IPRay service, preserving the portfolio and other subsites."""
import datetime
import json
import os
import pathlib
import shutil
import subprocess
import sys
import time
import urllib.request

release = pathlib.Path(sys.argv[1]).resolve()
expected_current = pathlib.Path(sys.argv[2]).resolve()
base = pathlib.Path('/opt/ipray/releases').resolve()
current = pathlib.Path('/opt/ipray/current')
config = pathlib.Path('/etc/nginx/conf.d/mclary.conf')
if base not in release.parents or not (release / 'dist/index.html').is_file():
    raise SystemExit('Invalid built release path')
if current.resolve() != expected_current:
    raise SystemExit('Current release changed; inspect before deployment')
old_config = config.read_text()
anchor = 'location ^~ /ipray/ {'
if old_config.count(anchor) != 1:
    raise SystemExit('Expected exactly one existing IPRay Nginx location')
speed_location = '''location ^~ /ipray/api/speed/ {
        proxy_pass http://127.0.0.1:19439/api/speed/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
        proxy_request_buffering off;
        proxy_connect_timeout 5s;
        proxy_read_timeout 20s;
        client_body_timeout 15s;
        client_max_body_size 2m;
        gzip off;
        access_log off;
    }
    '''
new_config = old_config if 'location ^~ /ipray/api/speed/' in old_config else old_config.replace(anchor, speed_location + anchor)
stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%d-%H%M%S')
backup = pathlib.Path('/var/www/mclary/backups') / ('ipray-update-' + stamp)
backup.mkdir(parents=True, exist_ok=False)
shutil.copy2(config, backup / 'nginx.conf')
(backup / 'manifest.json').write_text(json.dumps({'previousRelease':str(expected_current),'newRelease':str(release)},indent=2))

def run(*args):
    subprocess.run(args, check=True)

def point(target):
    temporary = current.with_name('next-' + stamp)
    temporary.symlink_to(target)
    os.replace(temporary, current)

def check(url):
    with urllib.request.urlopen(url, timeout=25) as response:
        if response.status != 200:
            raise RuntimeError('Health check failed: ' + url)
        return response.read()

try:
    config.write_text(new_config)
    run('nginx','-t')
    point(release)
    run('systemctl','restart','ipray')
    for attempt in range(20):
        try:
            check('http://127.0.0.1:19439/')
            break
        except Exception:
            if attempt == 19:
                raise
            time.sleep(0.25)
    run('systemctl','reload','nginx')
    for attempt in range(20):
        try:
            request = urllib.request.Request('https://47.106.192.155/ipray/api/speed/upload',data=b'x'*16000,method='POST')
            with urllib.request.urlopen(request,timeout=20) as response:
                if json.load(response)['received'] != 16000:
                    raise RuntimeError('Upload mismatch')
            break
        except Exception:
            if attempt == 19:
                raise
            time.sleep(0.25)
    for path in ['/','/work/','/texite/','/collection/','/files/','/bw/','/rift-timer/','/ipray/','/ipray/LICENSE','/ipray/source/ipray-source.tar.gz']:
        check('https://47.106.192.155'+path)
    run('systemctl','is-active','ipray')
    print(json.dumps({'status':'deployed','release':str(release),'backup':str(backup)}))
except BaseException:
    config.write_text(old_config)
    point(expected_current)
    run('systemctl','restart','ipray')
    run('nginx','-t')
    run('systemctl','reload','nginx')
    raise
