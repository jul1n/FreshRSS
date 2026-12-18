"""FreshRSS CLI smoke test. Creates a fresh, disposable copy without user data."""
import json, tempfile, subprocess, sqlite3, shutil, secrets
from pathlib import Path
src = Path(__file__).resolve().parents[2]
def run(name, *args):
    return subprocess.run(['php','cli/'+name+'.php',*args],cwd=root,check=True,stdout=subprocess.PIPE,text=True).stdout
def read(user,*flags):
    return [json.loads(x) for x in run('research','--user',user,*flags).splitlines()]
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)/'demo'
    shutil.copytree(src,root,ignore=shutil.ignore_patterns('vendor','node_modules','.git','data'))
    # Retain bundled Chart.js separately only in release builds.
    (root/'data/users/_').mkdir(parents=True)
    run('prepare')
    run('do-install','--default-user','alice','--auth-type','form','--db-type','sqlite','--language','fr')
    for u in ['alice','bob']:
        run('create-user','--user',u,'--no-default-feeds','--password',secrets.token_hex(18))
    path=root/'data/users/alice/db.sqlite'
    c=sqlite3.connect(path)
    c.execute("CREATE TABLE IF NOT EXISTS research(feed_id BIGINT,guid TEXT,source_name TEXT,title TEXT,author TEXT,link TEXT,published BIGINT,PRIMARY KEY(feed_id,guid))")
    c.execute("INSERT INTO feed(id,url,category,name) VALUES(1,'https://example.invalid',1,'Essais')")
    def insert(i):
        c.execute('INSERT INTO entry(id,guid,title,link,author,date,lastSeen,id_feed) VALUES(?,?,?,?,?,?,?,1)',
                  (1600000000000000+i,str(i),'Béton '+str(i),'https://example.invalid/'+str(i),'Li',1600000000+i,1600000000+i))
    for i in range(500):insert(i)
    c.commit()
    for u in ['bob','alice','alice']:run('research','--user',u,'--enable')
    assert len(read('alice','--export'))==500
    assert not read('bob','--export')
    print('500 références reprises, activation répétée sans doublons, Bob vide')
    insert(500)
    c.execute("UPDATE entry SET title='Essai CPTu' WHERE guid='500'")
    c.commit()
    assert len(read('alice','--search','CPTu'))==1
    assert len(read('alice','--search','BÉTON'))==500
    before=read('alice','--export')
    assert len(before)==501
    for _ in range(2): print(run('purge','--user','alice').strip())
    assert c.execute('select count(*) from entry').fetchone()[0]<501
    assert read('alice','--export')==before
    assert not read('bob','--export')
    print('501 références intactes après deux purges')
    path_copy=Path(tmp)/'copy.sqlite'
    target=sqlite3.connect(path_copy)
    c.backup(target)
    target.close()
    attempt=subprocess.run(['php','cli/import-sqlite-for-user.php','--user','alice','--filename',str(path_copy),'--force-overwrite'],cwd=root,capture_output=True,text=True)
    assert attempt.returncode and 'Research archive enabled' in attempt.stderr+attempt.stdout
    assert read('alice','--export')==before
    print('Écrasement par import refusé, archive préservée')
    backup=sqlite3.connect(Path(tmp)/'archive.sqlite')
    c.backup(backup)
    c.execute('DELETE FROM research')
    c.commit()
    assert not read('alice','--export')
    backup.backup(c)
    assert read('alice','--export')==before
    insert(501);c.commit()
    assert len(read('alice','--export'))==502
    print('Restauration complète vérifiée, capture toujours active')
    c.close();backup.close()
