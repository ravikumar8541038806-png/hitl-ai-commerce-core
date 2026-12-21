"""Prepare a separate email-only pilot from the public portal build. No network."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
from hashlib import sha256
from urllib.parse import urlencode, quote
import re
import subprocess

root = Path('apps/public-portal/dist')
out = Path('docs/Portal-email-02.zip')
files = {p.relative_to(root).as_posix():p.read_bytes() for p in root.rglob('*') if p.is_file()}
allowed = {'index.html','legal.html','config.js','app.js','styles.css','discovery.svg','favicon.svg','_headers'}
allowed.update('starter/'+name+ext for name in ('ember','zest') for ext in ('.mp4','-feed.png','-story.png'))
assert set(files)==allowed
email = 'stambhaoneofficial@gmail.com'
link = 'mailto:'+email+'?'+urlencode({'subject':'Promo Starter enquiry','body':'My offer: \r\nPreferred date: \r\n'},quote_via=quote).replace('&','&amp;')
html = files['index.html'].decode()
html = html[:html.index('<!-- Services & Custom Orders -->')] + '</main>\n\n  '+html[html.index('<!-- Footer -->'):]
html = html.replace('<section id="starter"', '<div id="services"></div>\n    <section id="starter"')
html = html.replace('#services','#starter').replace('Services &amp; Custom Orders','Promo Starter')
html = html.replace('request custom digital services: B2B automation, design and content, and print-on-demand orders.', 'email StambhaOne for a Promo Starter quote.')
html = html.replace('href="#order-form"',f'href="{link}"').replace('Ask for a pilot slot','Email for a quote')
html = re.sub(r'Choose Design .*?</p>',f'''Tell us your offer and preferred date. We reply with a written quote. Work starts after your approval. We send final files privately by email after proof approval and payment verification.</p>
          <p class="mt-3 text-sm">No email app? Write to <a class="underline" href="{link}">{email}</a>. Please leave out passwords, payment details and confidential files. <a class="underline" href="/legal.html#privacy">Privacy</a></p>''',html)
js = files['app.js'].decode()
js = js[:js.index("  var form = document.getElementById('order-form');")] + js[js.rindex('  loadDeals();'):]
legal = files['legal.html'].decode()
legal = re.sub('When you send the order form:.*?</li>', 'When you email us, we receive your email address, sender name and the message you choose to send.</li>',legal)
legal = re.sub('ClearDeal Hub stores your inquiry.*?When you click', 'StambhaOne uses Gmail to handle enquiries, manual quotes and private delivery. Email attachments can be saved or forwarded and cannot be recalled once received. When you click',legal)
legal = re.sub('To make a request, use the service form.*?</p>',f'Email <a href="mailto:{email}">{email}</a> with the subject Privacy request.</p>',legal)
legal = legal.replace('A form submission is an inquiry, not a binding order.', 'An enquiry email does not place an order.').replace('through the order form','by email')
legal = re.sub('Send us a note through the service form.*?</p>',f'Email <a href="mailto:{email}">{email}</a>.</p>',legal)
assert html.count(link)==2 and 'id="price-compare"' in html and 'id="privacy"' in legal
assert all(x not in html+legal+js for x in ('order-form','/api/orders','service form','order form','inquiry-v1'))
assert all('/'+n in html and files[n]==(root.parent/'public'/n).read_bytes() for n in allowed if n.startswith('starter/'))
subprocess.run(['node','--check'],input=js.encode(),check=True)
files.update({'index.html':html.encode(),'legal.html':legal.encode(),'app.js':js.encode()})
with ZipFile(out,'w') as z:
    for n in sorted(files):
        z.writestr(ZipInfo(n),files[n],compress_type=ZIP_DEFLATED)
with ZipFile(out) as z:
    assert z.testzip() is None and all(z.read(n)==v for n,v in files.items())
manifest = [sha256(out.read_bytes()).hexdigest()+'  '+out.name]+[sha256(files[n]).hexdigest()+'  '+n for n in sorted(files)]
out.with_suffix('.sha256').write_text('\n'.join(manifest)+'\n',encoding='utf8')
print(manifest[0])
