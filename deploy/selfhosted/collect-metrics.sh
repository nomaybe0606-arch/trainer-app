#!/bin/sh
# No environment dumps, application logs, tokens or customer data.
set -eu
python3 - <<'PY'
import datetime, json, pathlib, subprocess
def command(*args):
    result = subprocess.run(args, text=True, capture_output=True)
    return {'exitCode': result.returncode, 'output': result.stdout.strip()}
stats = command('docker', 'stats', '--no-stream', '--format', '{{json .}}')
containers = command('docker', 'inspect', '--format', '{{json .Name}} {{json .State.Status}} {{json .State.OOMKilled}} {{json .RestartCount}}', *subprocess.check_output(['docker','ps','-aq'], text=True).split())
print(json.dumps({
    'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'memory': pathlib.Path('/proc/meminfo').read_text(),
    'load': pathlib.Path('/proc/loadavg').read_text().strip(),
    'disk': command('df','-B1','/'),
    'dockerDisk': command('docker','system','df'),
    'containers': containers,
    'stats': [json.loads(line) for line in stats['output'].splitlines()] if stats['exitCode']==0 else stats,
    'kernelOom': command('journalctl','-k','--since','today','--grep','Out of memory|oom-kill|Killed process','--no-pager'),
}, ensure_ascii=False, indent=2))
PY
