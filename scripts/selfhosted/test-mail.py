#!/usr/bin/env python3
"""Controlled Beget-only SMTP/Auth rehearsal. Never prints mail tokens/passwords."""
import email
import email.header
import hashlib
import html
import imaplib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

STACK = Path('/opt/coachmode/qa')
REPORT = STACK / 'smtp-rehearsal.json'

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None

def main():
    os.umask(0o077)
    assert 'COACHFLOW_PROJECT_ID=beget-coachmode-qa' in (STACK / '.env').read_text()
    info = json.loads(subprocess.check_output(['docker','inspect','supabase-auth']))[0]
    env = dict(x.split('=',1) for x in info['Config']['Env'])
    assert env['GOTRUE_DISABLE_SIGNUP'] == 'true'
    assert env['GOTRUE_MAILER_AUTOCONFIRM'] == 'false'
    assert env['GOTRUE_SMTP_HOST'] == 'smtp.beget.com'
    mailbox = 'noreply@coachmode.ru'
    password = secrets.token_urlsafe(24)
    anon = next(x.split('=',1)[1] for x in (STACK / 'migration.env').read_text().splitlines() if x.startswith('SUPABASE_ANON_KEY='))
    service = next(x.split('=',1)[1] for x in (STACK / 'migration.env').read_text().splitlines() if x.startswith('SUPABASE_SERVICE_ROLE_KEY='))
    network = next(iter(info['NetworkSettings']['Networks']))
    name = 'coachmode-mail-check-' + secrets.token_hex(4)
    testenv = {k:v for k,v in env.items() if k.startswith('GOTRUE_') or k=='API_EXTERNAL_URL'}
    testenv.update(GOTRUE_DISABLE_SIGNUP='false',GOTRUE_SMTP_MAX_FREQUENCY='1s')
    checks = []
    mail = imaplib.IMAP4_SSL('imap.beget.com',993)
    mail.login(mailbox,env['GOTRUE_SMTP_PASS'])
    mail.select('INBOX',readonly=True)
    before = set(mail.uid('search',None,'ALL')[1][0].split())
    user_id = None
    opener = urllib.request.build_opener(NoRedirect())
    def request(base,path,body=None,token=None,method=None):
        headers={'apikey':anon}
        if body is not None: headers['Content-Type']='application/json'
        if token: headers['Authorization']='Bearer '+token
        req=urllib.request.Request(base+path,data=None if body is None else json.dumps(body).encode(),headers=headers,method=method)
        try:
            r=opener.open(req,timeout=30)
        except urllib.error.HTTPError as e:
            r=e
        return r.code,r.headers,r.read()
    def delivered(subject):
        for _ in range(45):
            mail.noop();mail.select('INBOX',readonly=True)
            ids=mail.uid('search',None,'ALL')[1][0].split()
            for uid in ids:
                if uid in before: continue
                raw=mail.uid('fetch',uid,'(BODY.PEEK[])')[1]
                raw=next(x[1] for x in raw if isinstance(x,tuple))
                msg=email.message_from_bytes(raw)
                title=str(email.header.make_header(email.header.decode_header(msg.get('Subject',''))))
                if title!=subject: continue
                before.add(uid)
                parts=msg.walk() if msg.is_multipart() else [msg]
                body='\n'.join(p.get_payload(decode=True).decode(p.get_content_charset() or 'utf-8') for p in parts if p.get_content_type()=='text/html')
                assert 'CoachMode' in body and ('Подтверд' in body or 'парол' in body)
                links=[html.unescape(x) for x in re.findall(r'href="([^"]+)"',body)]
                link=next(x for x in links if '/verify?' in x)
                u=urllib.parse.urlsplit(link);assert u.scheme=='https' and u.hostname=='db.coachmode.ru'
                query=urllib.parse.parse_qs(u.query);redirect=urllib.parse.urlsplit(query['redirect_to'][0]);assert redirect.scheme=='https' and redirect.hostname=='coachmode.ru'
                return link,{'subject':title,'from':msg.get('From'),'spf_headers':msg.get_all('Received-SPF',[]),'authentication_results':msg.get_all('Authentication-Results',[]),'dkim_present':bool(msg.get('DKIM-Signature')),'message_sha256':hashlib.sha256(raw).hexdigest(),'link_host':u.hostname,'redirect_host':redirect.hostname}
            time.sleep(2)
        raise RuntimeError('Mail delivery timeout')
    temp = None
    try:
        # Refuse to repurpose any existing technical mailbox account.
        code,_,data=request('http://127.0.0.1:55430','/auth/v1/admin/users',token=service)
        assert code==200 and not any(u.get('email')==mailbox for u in json.loads(data)['users'])
        with tempfile.NamedTemporaryFile(mode='w',dir=STACK,prefix='.auth-mail-',delete=False) as out:
            for k,v in testenv.items():
                assert '\n' not in v and '\r' not in v
                out.write(k+'='+v+'\n')
            temp=Path(out.name)
        subprocess.run(['docker','run','-d','--name',name,'--network',network,'--env-file',str(temp),'-p','127.0.0.1:55999:9999',info['Config']['Image']],capture_output=True,check=True)
        temp.unlink();temp=None
        for _ in range(30):
            try:
                if request('http://127.0.0.1:55999','/health')[0]==200:break
            except OSError:pass
            time.sleep(1)
        code,_,data=request('http://127.0.0.1:55999','/signup?redirect_to=https%3A%2F%2Fcoachmode.ru%2F',{'email':mailbox,'password':password,'data':{'full_name':'SMTP controlled synthetic test'}})
        assert code==200
        result=json.loads(data);user_id=result.get('id') or result['user']['id'];checks.append('Controlled signup accepted only on temporary loopback Auth')
        code,_,_=request('http://127.0.0.1:55430','/auth/v1/token?grant_type=password',{'email':mailbox,'password':password});assert code==400
        checks.append('Unconfirmed account cannot sign in')
        link,registration=delivered('Подтвердите регистрацию в CoachMode')
        u=urllib.parse.urlsplit(link);code,headers,_=request('http://127.0.0.1:55430','/auth/v1/verify?'+u.query);assert code in [302,303]
        assert urllib.parse.urlsplit(headers['Location']).hostname=='coachmode.ru'
        code,_,_=request('http://127.0.0.1:55430','/auth/v1/token?grant_type=password',{'email':mailbox,'password':password});assert code==200
        checks.append('Delivered Russian confirmation link verified by main Auth; sign-in succeeds')
        time.sleep(2)
        code,_,_=request('http://127.0.0.1:55999','/recover?redirect_to=https%3A%2F%2Fcoachmode.ru%2F%3Fpassword-recovery%3D1',{'email':mailbox});assert code==200
        link,recovery=delivered('Восстановление пароля CoachMode')
        u=urllib.parse.urlsplit(link);code,headers,_=request('http://127.0.0.1:55430','/auth/v1/verify?'+u.query);assert code in [302,303]
        dest=urllib.parse.urlsplit(headers['Location']);assert dest.hostname=='coachmode.ru' and 'password-recovery=1' in dest.query
        fragment=urllib.parse.parse_qs(dest.fragment);assert fragment['type']==['recovery']
        new_password=secrets.token_urlsafe(24)
        code,_,_=request('http://127.0.0.1:55430','/auth/v1/user',{'password':new_password},token=fragment['access_token'][0],method='PUT');assert code==200
        code,_,_=request('http://127.0.0.1:55430','/auth/v1/token?grant_type=password',{'email':mailbox,'password':password});assert code==400
        code,_,_=request('http://127.0.0.1:55430','/auth/v1/token?grant_type=password',{'email':mailbox,'password':new_password});assert code==200
        checks.append('Delivered Russian recovery link resets password; old password rejected')
        code,_,data=request('http://127.0.0.1:55430','/auth/v1/signup',{'email':'blocked-'+secrets.token_hex(4)+'@example.invalid','password':password});assert code==422 and json.loads(data)['error_code']=='signup_disabled'
        checks.append('Main public Auth registration remains disabled')
        report={'status':'PASS','checks':checks,'registration':registration,'recovery':recovery,'secrets_printed':False,'public_signup':False,'test_mailbox':mailbox}
    finally:
        if temp:temp.unlink(missing_ok=True)
        subprocess.run(['docker','rm','-f',name],capture_output=True)
        if user_id:
            code,_,_=request('http://127.0.0.1:55430','/auth/v1/admin/users/'+user_id,token=service,method='DELETE')
            if code!=200:raise RuntimeError('Controlled account cleanup failed')
        mail.logout()
    report['controlled_account_removed']=True
    REPORT.write_text(json.dumps(report,ensure_ascii=False,indent=2));REPORT.chmod(0o600)
    print(json.dumps(report,ensure_ascii=False))

if __name__=='__main__':
    try:main()
    except Exception as e:
        # No traceback, request payload, email body or URL may expose a token.
        print('SMTP rehearsal failed safely:',type(e).__name__)
        raise SystemExit(1)
