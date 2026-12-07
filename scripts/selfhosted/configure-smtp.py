#!/usr/bin/env python3
"""Read a mailbox password from SSH stdin; authenticate TLS, then save server-only."""
import json
import hashlib
import os
from pathlib import Path
import re
import smtplib
import ssl
import subprocess
import sys
import tempfile

STACK = Path('/opt/coachmode/qa')

def dotenv_literal(value):
    if any(c in value for c in '\r\n\0'):
        raise ValueError('single-line secret required')
    # Compose dotenv interpolation: JSON quoting handles slash/quotes/UTF-8;
    # doubling dollars prevents expansion. The exact roundtrip is checked below.
    return json.dumps(value.replace('$', '$$'), ensure_ascii=False)

def main():
    os.umask(0o077)
    data = json.load(sys.stdin)
    password = data.get('password')
    if not isinstance(password, str) or not password or len(password) > 1024:
        raise ValueError('invalid secret')
    text = (STACK / '.env').read_text()
    if not re.search(r'^COACHFLOW_PROJECT_ID=beget-coachmode-qa$', text, re.M):
        raise ValueError('not isolated QA')
    with smtplib.SMTP_SSL('smtp.beget.com', 465, context=ssl.create_default_context(), timeout=20) as smtp:
        smtp.login('noreply@coachmode.ru', password)
    values = {'SMTP_HOST': 'smtp.beget.com', 'SMTP_PORT': '465',
              'SMTP_USER': 'noreply@coachmode.ru', 'SMTP_ADMIN_EMAIL': 'noreply@coachmode.ru',
              'SMTP_SENDER_NAME': 'CoachMode', 'SMTP_PASS': dotenv_literal(password)}
    for key, value in values.items():
        pattern = re.compile(r'^' + key + '=.*$', re.M)
        text = pattern.sub(lambda _: key + '=' + value, text) if pattern.search(text) else text + '\n' + key + '=' + value
    with tempfile.NamedTemporaryFile(mode='w', dir=STACK, prefix='.smtp-', delete=False) as out:
        out.write(text)
        temp = Path(out.name)
    try:
        temp.chmod(0o600)
        # Compose config serializes dollar signs escaped, so compare the actual
        # runtime value, not that representation. No Auth/DB process is started.
        # Only a hash is sent through stdin; the process emits no hash or secret.
        probe = 'IFS= read -r expected; actual=$(printf %s "$GOTRUE_SMTP_PASS" | sha256sum); test "${actual%% *}" = "$expected"'
        subprocess.run(['docker', 'compose', '--project-directory', str(STACK), '--env-file', str(temp), 'run', '-T', '--rm', '--no-deps', '--entrypoint', '/bin/sh', 'auth', '-c', probe], input=hashlib.sha256(password.encode()).hexdigest()+'\n', cwd=STACK, capture_output=True, text=True, check=True)
        temp.replace(STACK / '.env')
    finally:
        temp.unlink(missing_ok=True)
    print('SMTP authentication verified; settings saved only in server .env. Password not logged.')

if __name__ == '__main__':
    try:
        main()
    except smtplib.SMTPAuthenticationError:
        print('Mailbox authentication rejected. Check the password; settings were not changed.', file=sys.stderr)
        sys.exit(1)
    except Exception:
        print('SMTP configuration did not complete. No secret details are printed.', file=sys.stderr)
        sys.exit(1)
