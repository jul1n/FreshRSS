import json,pathlib,tempfile,subprocess,sys
source=pathlib.Path(sys.argv[1]).resolve()
tool=pathlib.Path(__file__).with_name('catalogue.php')
def call(*args,ok=True):
 r=subprocess.run(['php',tool,*args],capture_output=True,text=True)
 if (r.returncode==0)!=ok:raise RuntimeError(r.stdout+r.stderr)
 return r
with tempfile.TemporaryDirectory() as d:
 p=pathlib.Path(d); f=p/'messages.json'
 call('export',source,f)
 a=json.loads(f.read_text()); dest=p/'out/app/i18n'
 call('build',source,f,dest)
 orig=source/'app/i18n'
 files=list(orig.glob('*/*.php'))
 assert len(files)==310 and all(x.read_bytes()==(dest/x.relative_to(orig)).read_bytes() for x in files)
 print('310 fichiers identiques sans modification')
 seen=set()
 for key,row in a.items():
  for lang,v in row.items():
   pair=(key.split('.')[0],lang)
   if pair not in seen and v and '\n' not in v and ' -> ' not in v:
    row[lang]=v+' [test]'; seen.add(pair)
 assert len(seen)==279
 f.write_text(json.dumps(a))
 call('build',source,f,p/'changed/app/i18n')
 call('export',p/'changed',p/'after.json')
 assert json.loads((p/'after.json').read_text())==a
 print('279 catalogues modifiés puis réexportés sans perte')
 a['admin.auth.allow_anonymous']['fr']='Test'
 f.write_text(json.dumps(a))
 r=call('check',source,f,ok=False)
 assert 'admin.auth.allow_anonymous' in r.stdout+r.stderr
 print('Suppression du paramètre rejetée')
