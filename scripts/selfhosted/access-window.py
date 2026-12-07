#!/usr/bin/env python3
"""Root-only exact-IP acceptance window; Auth/signup/AI checks remain unchanged."""
import fcntl
import ipaddress
import json
import os
from pathlib import Path
import subprocess
import sys
import time

ROOT = Path('/opt/coachmode/production-ready')

def public_ip(value):
    ip = ipaddress.IPv4Address(value)
    if not ip.is_global:
        raise ValueError('A public IPv4 address is required')
    return str(ip)

def render(base, windows, now):
    marker = 'geo $coachmode_admin_ip {\n'
    if base.count(marker) != 1 or '$http_' in base:
        raise ValueError('Unexpected gate configuration')
    active = {public_ip(ip): until for ip, until in windows.items() if isinstance(until, (int, float)) and until > now}
    lines = ''.join(' '+ip+'/32 1;\n' for ip in sorted(active))
    return base.replace(marker, marker+lines), active

def main():
    os.umask(0o077)
    if 'COACHFLOW_PROJECT_ID=beget-coachmode-production' not in (ROOT / '.env').read_text():
        raise ValueError('Wrong environment')
    with (ROOT / '.acceptance.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        gate = ROOT / 'closed-access.conf'
        basefile = ROOT / 'acceptance-base.conf'
        if not basefile.exists():
            basefile.write_text(gate.read_text()); basefile.chmod(0o600)
        base = basefile.read_text()
        statefile = ROOT / 'acceptance-windows.json'
        windows = json.loads(statefile.read_text()) if statefile.exists() else {}
        action = sys.argv[1] if len(sys.argv)>1 else 'expire'
        now = time.time()
        if action in ('grant', 'revoke'):
            data = json.load(sys.stdin)
            ip = public_ip(data['ip'])
            if action == 'grant':
                hours = data.get('hours',8)
                if isinstance(hours,bool) or not isinstance(hours,int) or not 1<=hours<=24:
                    raise ValueError('Use 1 to 24 hours')
                if ip+'/32 1;' not in base:
                    windows[ip] = now+hours*3600
            else:
                windows.pop(ip,None)
        elif action != 'expire':
            raise ValueError('Unsupported action')
        text, windows = render(base,windows,now)
        before = gate.read_text()
        if text != before:
            # Keep the same inode: Docker bind-mounts this individual file.
            gate.write_text(text)
            try:
                subprocess.run(['docker','exec','beget-coachmode-production-coachflow-web-1','nginx','-t'],check=True,capture_output=True)
                subprocess.run(['docker','exec','beget-coachmode-production-coachflow-web-1','nginx','-s','reload'],check=True,capture_output=True)
            except Exception:
                gate.write_text(before)
                raise
        temp = statefile.with_suffix('.tmp')
        temp.write_text(json.dumps(windows)); temp.chmod(0o600); temp.replace(statefile)
        print(json.dumps({'updated':text!=before,'temporaryWindows':len(windows),'expirySweepSeconds':60,'signupOpened':False}))

if __name__ == '__main__':
    try: main()
    except Exception as e:
        print('Access window not changed:',type(e).__name__,file=sys.stderr)
        sys.exit(1)
