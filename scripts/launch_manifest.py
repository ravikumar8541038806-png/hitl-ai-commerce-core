"""Freeze a local portal review candidate and index the campaign materials."""
from pathlib import Path
from hashlib import sha256
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

def digest(p):
    return sha256(p.read_bytes()).hexdigest()

root=Path('apps/public-portal/dist')
docs=Path('docs')
archive=docs/'Portal-review-01.zip'
names=sorted(p.relative_to(root).as_posix() for p in root.rglob('*') if p.is_file())
allowed={'_headers','app.js','config.js','discovery.svg','favicon.svg','index.html','legal.html','styles.css'}
allowed.update('starter/'+b+s for b in ['ember','zest'] for s in ['.mp4','-feed.png','-story.png'])
assert set(names)==allowed
with ZipFile(archive,'w') as z:
    for n in names:
        if n.startswith('starter/'):
            assert digest(root/n)==digest(root.parent/'public'/n)
        z.writestr(ZipInfo(n),(root/n).read_bytes(),compress_type=ZIP_DEFLATED)
with ZipFile(archive) as z:
    assert z.testzip() is None and all(z.read(n)==(root/n).read_bytes() for n in names)
entries=['# Master Content Registry | StambhaOne','',
'Founder approval pending for every publication. No scheduled posts. IDs identify these exact bytes. Changes require a new review.','',
'| ID | Source | Use | SHA-256 |','|---|---|---|---|']
paths=sorted((root.parent/'public/starter').glob('*'))+sorted((docs/'launch-015').glob('*'))+[docs/'CAMPAIGN_014.md',docs/'StambhaOne-Launch-015.zip',archive]
for i,p in enumerate(paths,1):
    state='Internal only'
    if 'public' in p.parts:
        state='Silent site candidate'
    if p.name.startswith('ember') and 'public' in p.parts:
        state+=' / private viewer test'
    if p.suffix=='.mp3' or p.name.startswith('Ember-'):
        state='Hold • voice rights unresolved'
    if p.name.startswith('starter') or p.name.startswith('CAMPAIGN'):
        state='Campaign draft only'
    entries.append(f'| SO-{i:03} | {p.as_posix()} | {state} | {digest(p)} |')
entries+=['','## Portal review 01 • build manifest','']+[f'- {n} {digest(root/n)}' for n in names]
(docs/'MASTER_CONTENT_REGISTRY.md').write_text('\n'.join(entries)+'\n',encoding='utf8')
print(len(paths),digest(archive))
