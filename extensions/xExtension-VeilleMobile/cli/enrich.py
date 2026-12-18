"""Import one or more explicitly selected DOIs from Crossref, no publisher credentials."""
import argparse
import json
import re
import subprocess
import time
from pathlib import Path
from urllib.parse import quote, unquote
from crossref import fetch, ROOT

def normalize(value):
    value=value.strip()
    if re.match(r'^https?://(?:dx\.)?doi\.org/',value,re.I):
        value=unquote(value.split('/',3)[3].split('?')[0].split('#')[0])
    value=re.sub(r'^doi:\s*','',value,flags=re.I).lower()
    if not re.fullmatch(r'10\.\d{4,9}/[^\s\x00-\x1f]+',value) or len(value)>256:
        raise argparse.ArgumentTypeError('Invalid DOI')
    return value

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--user',required=True)
    parser.add_argument('doi',nargs='+',type=normalize)
    args=parser.parse_args()
    if not re.fullmatch(r'[A-Za-z0-9_-]+',args.user):parser.error('Invalid account')
    command=['php',str(Path(__file__).with_name('research.php').resolve()),'--user',args.user]
    failed=0
    for i,doi in enumerate(dict.fromkeys(args.doi)):
        if i:time.sleep(1.1)
        try:
            data=fetch('https://api.crossref.org/works/'+quote(doi,safe=''))
            if normalize(data['message']['DOI'])!=doi:raise ValueError('Mismatched DOI')
            subprocess.run(command+['--import-crossref','-'],cwd=ROOT,input=json.dumps(data).encode(),check=True)
        except (ValueError,TypeError,KeyError,subprocess.CalledProcessError,argparse.ArgumentTypeError):
            failed+=1
            print('Import failed:',doi)
    raise SystemExit(int(failed>0))

if __name__=='__main__':main()
