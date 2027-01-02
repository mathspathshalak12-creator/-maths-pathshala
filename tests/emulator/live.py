from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright
import os
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
bundle=Path('test-panel/assets/index-exam-republish-v3.js').read_text()
bundle=bundle.replace('$.jsx)(AM,{})','$.jsx)(Harness,{})')+"""
function Harness(){
 const [paper,set]=L.useState();
 L.useEffect(()=>f(a(wM,'sparkTests','demo'),snap=>{if(snap.exists())set({...snap.data(),id:snap.id})}),[]);
 return paper?$.jsx(MPLiveCounts,{db:wM,paper,clock:Date.now(),onChanged:()=>{}}):null;
}
"""
def route(r):
    u=r.request.url
    if 'www.gstatic.com/firebasejs/' in u:
        r.fulfill(content_type='application/javascript',body='export * from "' +base+'/sdk.mjs";',headers={'Access-Control-Allow-Origin':'*'})
    elif u==base+'/sdk.mjs':r.fulfill(content_type='application/javascript',path=os.environ['EXAM_TEST_SDK'])
    elif '/index-exam-republish-v3.js' in u:r.fulfill(content_type='application/javascript',body=bundle)
    elif u.startswith(base+'/') or u.startswith('http://127.0.0.1:8879/'):r.continue_()
    else:r.abort()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROME_PATH'),args=['--no-sandbox','--disable-gpu'])
    def tab(page,url):
        page.set_default_timeout(10000)
        page.route('**/*',route)
        page.on('pageerror',lambda e:print('pageerror',str(e)[:220],flush=True))
        page.on('console',lambda e:print(e.text[:200],flush=True) if e.type=='error' else None)
        page.on('dialog',lambda d:d.accept())
        page.goto(base+url)
    a=b.new_page()
    tab(a,'/test-panel/')
    a.evaluate("""async()=>{
     const {doc,setDoc,getFirestore,Timestamp}=await import('/sdk.mjs');
     const db=getFirestore(),ref=doc(db,'sparkTests','demo'),key='a'.repeat(64),id='demo@example.org';
     const common={kind:'questions',live:true,title:'Sample Maths',durationMinutes:30,startsAt:Timestamp.fromMillis(Date.now()-60000),endsAt:Timestamp.fromMillis(Date.now()+1800000),maxScore:2};
     const q={id:'q1',type:'mcq',marks:2,prompt:'Original',options:[{id:'a',text:'One'},{id:'b',text:'Two'}]};
     await setDoc(ref,{...common,recipientIds:[id],source:{className:'10',questions:[{...q,correctOptionId:'b'}]}});
     await setDoc(doc(db,'sparkCatalog',id,'tests','demo'),common);
     await setDoc(doc(ref,'attempts','demo'),{studentId:id,startedAt:Timestamp.now(),key});
     await setDoc(doc(ref,'keys',key),common);
     await setDoc(doc(ref,'paper','questions'),{questions:[q]});
    }""")
    s=b.new_page(viewport={'width':390,'height':844})
    tab(s,'/attempt/?test=demo')
    def click(label):a.get_by_role('button',name=label,exact=True).click()
    def section(label):a.locator('summary').filter(has_text=label).click()
    try:
        s.locator('input[type=radio]').last.check()
        click('Pause exam')
        s.locator('.ws-paused').wait_for()
        assert s.locator('.spark-attempt-fields').evaluate('e=>e.disabled')
        click('Resume now')
        s.locator('.ws-paused').wait_for(state='detached')
        section('Announcement')
        a.locator('textarea[placeholder^=Message]').fill('Read carefully')
        click('Show message')
        s.get_by_text('Teacher · Read carefully',exact=True).wait_for()
        section('Correct a question')
        a.locator('[aria-label="Choose question"]').select_option('q1')
        a.locator('[aria-label="Updated question"]').fill('Edited question')
        click('Apply correction')
        s.locator('legend').filter(has_text='Edited question').wait_for()
        assert s.locator('input[type=radio]').last.is_checked()
        section('Individual student')
        a.locator('[aria-label="Select attempt"]').select_option('demo')
        click('Add extra time')
        s.wait_for_function("parseInt(document.querySelector('.spark-timer').textContent)>=34")
        click('Force submit')
        s.get_by_text('Test submitted',exact=True).wait_for()
        click('Reopen attempt')
        s.locator('input[type=radio]').last.wait_for()
        assert s.locator('input[type=radio]').last.is_checked()
        print('PASS · two independent browser tabs on emulator, pause, resume, announcement, correction, extra time, force and reopen retained answer')
    except:
        print('admin',a.locator('body').inner_text()[-850:],'student',s.locator('body').inner_text()[-550:]);raise
    finally:b.close()
server.shutdown()
