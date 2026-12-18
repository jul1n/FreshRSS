"""Strates MCP. Run behind a TLS reverse proxy, never bind a public interface."""
import argparse, hashlib, json, os, re, secrets, subprocess, time
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import urlsplit

TOOLS = {'search_publications','search_articles','get_article','get_references','list_collections'}
VERSIONS = ('2025-03-26','2025-06-18','2025-11-25')
SCRIPT = Path(__file__).resolve().with_name('research-mcp.php')

def identity(folder, token):
    if not re.fullmatch(r'[A-Za-z0-9_-]{43}',token):
        return None
    digest=hashlib.sha256(token.encode()).hexdigest()
    try:
        record=json.loads((folder/(digest+'.json')).read_text())
        if record['expires']>time.time() and record['tools'] and set(record['tools'])<=TOOLS:
            return record
    except (OSError,ValueError,TypeError,KeyError):
        pass
    return None

def handle(record, obj, version):
    # Stateless HTTP. Rebuild the local stdio lifecycle on each POST.
    messages=[]
    if obj['method']!='initialize':
        messages=[{'jsonrpc':'2.0','id':0,'method':'initialize','params':{'protocolVersion':version}},
                  {'jsonrpc':'2.0','method':'notifications/initialized'}]
    messages.append(obj)
    wire=''.join(json.dumps(msg,ensure_ascii=False)+'\n' for msg in messages)
    env=dict(os.environ,FRESHRSS_USER=record['user'],STRATES_TOOLS=','.join(record['tools']))
    p=subprocess.run(['php',str(SCRIPT)],input=wire,env=env,timeout=20,
                     cwd=SCRIPT.parents[3],text=True,capture_output=True,check=True)
    lines=p.stdout.splitlines()
    if len(lines)!=(1 if obj['method']=='initialize' else 2):
        raise ValueError()
    response=json.loads(lines[-1])
    if response.get('id')!=obj['id'] or response.get('jsonrpc')!='2.0':
        raise ValueError()
    return response

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def setup(self):
        super().setup()
        self.connection.settimeout(10)
    def reply(self,status,data=None):
        body=b'' if data is None else json.dumps(data).encode()
        self.send_response(status)
        self.send_header('Cache-Control','private, no-store')
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(body)))
        if status==401:self.send_header('WWW-Authenticate','Bearer realm="Strates"')
        if status==405:self.send_header('Allow','POST')
        self.end_headers()
        if body:self.wfile.write(body)
    def do_GET(self): self.reply(405)
    do_DELETE=do_GET
    def do_POST(self):
        if self.path!='/mcp':return self.reply(404)
        if self.headers.get('Host')!=urlsplit(self.server.origin).netloc or self.headers.get('Origin',self.server.origin)!=self.server.origin:
            return self.reply(403)
        if self.headers.get('X-Forwarded-Proto')!='https':return self.reply(403)
        auth=self.headers.get('Authorization','')
        record=identity(self.server.folder,auth[7:]) if auth.startswith('Bearer ') else None
        if not record:return self.reply(401)
        if self.headers.get_content_type()!='application/json':return self.reply(415)
        version=self.headers.get('MCP-Protocol-Version',VERSIONS[1])
        if version not in VERSIONS:return self.reply(400)
        size=self.headers.get('Content-Length','')
        if not re.fullmatch('[0-9]{1,5}',size) or not 1<=int(size)<=48000 or self.headers.get('Transfer-Encoding'):
            return self.reply(413)
        try:
            obj=json.loads(self.rfile.read(int(size)))
            if not isinstance(obj,dict) or obj.get('jsonrpc')!='2.0' or not isinstance(obj.get('method'),str):
                return self.reply(400)
            if 'id' not in obj:return self.reply(202)
            if type(obj['id']) not in (int,str):return self.reply(400)
            if len(json.dumps(obj,ensure_ascii=False).encode())>60000:return self.reply(413)
        except (ValueError,RecursionError):return self.reply(400)
        try:result=handle(record,obj,version)
        except (OSError,ValueError,subprocess.SubprocessError):return self.reply(503)
        self.reply(200,result)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('action',choices=['issue','revoke','serve'])
    parser.add_argument('--dir',required=True,type=Path)
    parser.add_argument('--origin')
    parser.add_argument('--user')
    parser.add_argument('--client')
    parser.add_argument('--days',type=int,default=30)
    parser.add_argument('--tools',default='search_articles,get_article,get_references')
    parser.add_argument('--id')
    parser.add_argument('--port',type=int,default=8765)
    a=parser.parse_args()
    folder=a.dir.resolve()
    if folder.is_relative_to(SCRIPT.parents[3]):parser.error('Use a directory outside FreshRSS')
    os.umask(0o077)
    folder.mkdir(mode=0o700,parents=True,exist_ok=True)
    if folder.stat().st_mode & 0o077:parser.error('Private directory required (0700)')
    if a.action=='issue':
        tools=a.tools.split(',')
        if not re.fullmatch('[A-Za-z0-9_-]+',a.user or '') or not a.client or not 1<=a.days<=90 or not set(tools)<=TOOLS:
            parser.error('Invalid account, client, tools or duration')
        token=secrets.token_urlsafe(32)
        digest=hashlib.sha256(token.encode()).hexdigest()
        record=dict(user=a.user,client=a.client,tools=tools,expires=int(time.time())+a.days*86400)
        with (folder/(digest+'.json')).open('x') as out:json.dump(record,out)
        print(json.dumps(dict(id=digest,token=token,expires=record['expires'])))
    elif a.action=='revoke':
        if not re.fullmatch('[0-9a-f]{64}',a.id or ''):parser.error('Invalid grant ID')
        (folder/(a.id+'.json')).unlink()
    else:
        if not re.fullmatch(r'https://[a-zA-Z0-9.-]+(:[0-9]+)?',a.origin or ''):parser.error('HTTPS origin required')
        with HTTPServer(('127.0.0.1',a.port),Handler) as server:
            server.folder,server.origin=folder,a.origin
            server.serve_forever()

if __name__=='__main__':main()
