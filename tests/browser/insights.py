"""Run from repo root with Python Playwright. Browser traffic stays local."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from pathlib import Path
import os, re
from playwright.sync_api import sync_playwright

class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
bundle=Path('test-panel/assets/index-exam-republish-v3.js').read_text()
names=re.findall(r'(\w+) as \w+',bundle[:bundle.index('var v=Object')])
fake=''.join('export const '+name+'=()=>({});' for name in names)
builder=bundle.replace('$.jsx)(AM,{})','$.jsx)(Demo,{})')+"""
function Demo(){
 const paper={id:'demo',recipientIds:['a','b','c'],durationMinutes:30,endsAt:{toMillis:()=>1800000},maxScore:10,offlineMarksByStudent:{b:6}};
 const rows=[{studentId:'a',startedAt:{toMillis:()=>0},score:8,ready:true}];
 return L.createElement('main',null,L.createElement(MPInsights.Monitor,{paper,rows,clock:60000}),L.createElement(MPInsights.Results,{paper,rows}));
}
"""
def intercept(r):
    url=r.request.url
    if 'www.gstatic.com/firebasejs/' in url:r.fulfill(content_type='application/javascript',body=fake)
    elif not url.startswith(base+'/'):r.abort()
    elif '/index-exam-republish-v3.js' in url:r.fulfill(content_type='application/javascript',body=builder)
    else:r.continue_()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv('CHROME_PATH'),args=['--no-sandbox','--disable-gpu'])
    for width in (390,1280):
        page=b.new_page(viewport={'width':width,'height':840})
        page.set_default_timeout(8000)
        page.route('**/*',intercept)
        page.goto(base+'/test-panel/')
        page.get_by_text('Student monitor').click()
        page.get_by_label('Attempt status').select_option('Running')
        assert page.locator('tbody tr:visible').count()==1
        page.get_by_text('29:00').wait_for()
        page.get_by_text('Result analysis').click()
        page.get_by_text('Average 7 · Highest 8').wait_for()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        with page.expect_download() as download:
            page.get_by_text('Download preview CSV').click()
        assert '"absent"' in download.value.path().read_text()
        print(width,'monitor, filters, preview and CSV passed')
        page.close()
    b.close()
server.shutdown()
