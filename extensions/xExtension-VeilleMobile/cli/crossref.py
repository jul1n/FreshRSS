"""Monthly Crossref importer. Python 3.10+, curl and FreshRSS PHP CLI."""
import argparse,calendar,datetime as dt,json,os,re,subprocess,tempfile,time
from pathlib import Path
from urllib.parse import urlencode

ROOT=Path(__file__).resolve().parents[3]

def issn(value):
    s=value.upper().replace('-','')
    if not re.fullmatch(r'\d{7}[\dX]',s) or sum((8-i)*(10 if x=='X' else int(x)) for i,x in enumerate(s))%11:
        raise argparse.ArgumentTypeError('ISSN invalide')
    return s[:4]+'-'+s[4:]

def months(start,end):
    current=dt.date.fromisoformat(start+'-01')
    last=dt.date.fromisoformat(end+'-01')
    if last<current: raise ValueError('Dates inversées')
    while current<=last:
        until=current.replace(day=calendar.monthrange(current.year,current.month)[1])
        yield current,until
        if until.month==12 and until.year==9999:break
        current=until+dt.timedelta(days=1)

def fetch(url):
    # curl respects server Retry-After for transient HTTP errors, including 429.
    body=subprocess.check_output(['curl','-q','-fsS','--proto','=https','--retry','4',
        '--retry-max-time','180','--max-time','60','-A','FreshRSS-Research/1.0',url])
    return json.loads(body)

def import_month(args,start,end):
    cursor='*'
    count=0
    expected=None
    seen=set()
    for page in range(1,10001):
        query={'filter':f'from-pub-date:{start},until-pub-date:{end},type:journal-article','rows':args.rows,'cursor':cursor}
        if args.mailto: query['mailto']=args.mailto
        url='https://api.crossref.org/journals/'+args.issn+'/works?'+urlencode(query)
        data=fetch(url)
        msg=data['message']
        items=msg['items']
        if data['status']!='ok' or not isinstance(items,list):raise ValueError('Réponse Crossref invalide')
        if expected is None: expected=msg['total-results']
        if items:
            ids={item['DOI'].lower() for item in items}
            if ids<=seen:raise ValueError('Page répétée, relancer le mois')
            if any(args.issn not in item.get('ISSN',[]) for item in items):raise ValueError('Revue inattendue')
            subprocess.run(['php',str(Path(__file__).resolve().with_name('research.php')),'--user',args.user,'--import-crossref','-'],
                input=json.dumps(data).encode(),cwd=ROOT,check=True)
            count+=len(items)
            seen.update(ids)
        if len(items)<args.rows:
            if len(seen)!=expected:raise ValueError(f'Couverture incomplète {len(seen)}/{expected}')
            return {'month':str(start)[:7],'issn':args.issn,'items':count,'unique':len(seen),'pages':page}
        cursor=msg['next-cursor']
        if not cursor:raise ValueError('Curseur manquant')
        time.sleep(1.1)
    raise RuntimeError('Limite de pages atteinte')

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--user',required=True)
    p.add_argument('--issn',required=True,type=issn)
    p.add_argument('--start',required=True,metavar='YYYY-MM')
    p.add_argument('--end',required=True,metavar='YYYY-MM')
    p.add_argument('--rows',type=int,default=100)
    p.add_argument('--mailto')
    p.add_argument('--refresh',action='store_true')
    args=p.parse_args()
    if not 1<=args.rows<=500 or not re.fullmatch(r'[a-zA-Z0-9_-]+',args.user):p.error('Compte ou taille de page invalide')
    directory=ROOT/'data'/'users'/args.user
    if not (directory/'config.php').is_file():p.error('Compte local introuvable')
    directory=directory/'crossref'
    directory.mkdir(mode=0o700,exist_ok=True)
    for start,end in months(args.start,args.end):
        checkpoint=directory/(args.issn+'-'+str(start)[:7]+'.json')
        if checkpoint.is_file() and not args.refresh:
            print('Déjà traité',start);continue
        result=import_month(args,start,end)
        with tempfile.NamedTemporaryFile('w',dir=directory,delete=False) as f:json.dump(result,f)
        os.replace(f.name,checkpoint)
        print(result,flush=True)
        time.sleep(1.1)
if __name__=='__main__':main()
