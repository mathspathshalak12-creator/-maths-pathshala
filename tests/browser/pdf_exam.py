"""Run at repo root with PyMuPDF and Playwright. Use only mock Firestore."""
import base64,os,re
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import fitz
from playwright.sync_api import sync_playwright

class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

def paper(n):
    with fitz.open() as doc:
        for i in range(n):
            doc.new_page().insert_text((50,60),f'Maths Pathshala   |   Page {i+1} of {n}',fontsize=20)
        return doc.tobytes()

server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
bundle=Path('test-panel/assets/index-exam-republish-v3.js').read_text()
names=re.findall(r'(\w+) as \w+',bundle[:bundle.index('var v=Object')])
admin=''.join('export const '+name+'=()=>({});' for name in names if name not in ['getDocs','Timestamp','doc','writeBatch'])
admin+="""
export const getDocs=async()=>({docs:[{id:'a',data:()=>({name:'Student',batch:'10'})}]}),
Timestamp={fromMillis:x=>x},doc=(...parts)=>({id:String(parts.at(-1)||'p')}),
writeBatch=()=>({set(ref,data){(window.writes??=[]).push(data)},commit:async()=>{}});
"""
builder=bundle.replace('$.jsx)(AM,{})','$.jsx)(dM,{db:{},paper:null})')
student=Path('tests/live-session.test.mjs').read_text().split('const firestore=')[1].split(chr(96))[1]
student=student.replace("kind:'mcq'","kind:'pdf',pdfChunks:1,omr:location.search.includes('written')?null:{count:30,marks:4,penalty:1}")
student=student.replace('snap(path.includes(\'/attempts/\')?',"""snap(path.endsWith('pdf-0')?{base64:exam.pdfRevision?'SECOND':'FIRST',pdfRevision:exam.pdfRevision}:path.includes('/attempts/')?""")
student=student.replace('FIRST',base64.b64encode(paper(2)).decode()).replace('SECOND',base64.b64encode(paper(3)).decode())
student=student.replace('window.resizeExam=',"window.replacePdf=()=>{exam.pdfRevision='v2';cb(snap(exam))};window.resizeExam=")
student=student.replace('updateDoc=()=>{}','updateDoc=async(ref,data)=>{window.submission=data;Object.assign(attempt,data)}')

def intercept(r):
    url=r.request.url
    if 'www.gstatic.com/firebasejs/' in url:
        r.fulfill(content_type='application/javascript',body=student if '/attempt/' in r.request.frame.url else admin)
    elif not url.startswith(base+'/'):r.abort()
    elif '/index-exam-republish-v3.js' in url:r.fulfill(content_type='application/javascript',body=builder)
    else:r.continue_()

with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv('CHROME_PATH'),args=['--no-sandbox','--disable-gpu'])
    for width in (390,1280):
        page=b.new_page(viewport={'width':width,'height':840})
        page.set_default_timeout(5500)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.route('**/*',intercept)
        page.goto(base+'/test-panel/')
        page.locator('[name=title]').fill('Mock PDF')
        page.locator('[name=startsAt]').fill('2035-12-01T09:00')
        page.locator('[name=endsAt]').fill('2035-12-01T14:00')
        page.locator('[name=pdf]').set_input_files({'name':'paper.pdf','mimeType':'application/pdf','buffer':paper(2)})
        page.locator('[name=pdfMode]').select_option('omr')
        page.locator('[name=omrKey]').fill('A C B D')
        page.locator('[name=audience]').select_option('all')
        page.evaluate("document.querySelector('form').requestSubmit()")
        page.wait_for_function('window.writes?.length>=4')
        writes=page.evaluate('window.writes')
        assert writes[0]['source']['questions'][1]['correctOptionId']=='C'
        assert not any('correctOptionId' in str(row) for row in writes[1:])
        print(width,'admin publication passed',flush=True)
        page.goto(base+'/attempt/?test=demo')
        def click(label):page.get_by_role('button',name=label,exact=True).click()
        page.locator('.mp-pdf-scroll canvas').wait_for()
        click('Next page')
        page.locator('canvas[aria-label$="2"]').wait_for()
        click('Zoom in')
        click('Question 2 option B')
        click('Mark question 2 for review')
        click('Question 1 option A')
        click('Clear question 1')
        page.reload()
        page.locator('canvas[aria-label$="2"]').wait_for()
        assert page.get_by_role('button',name='Fit page width').inner_text()=='125%'
        assert page.locator('.mp-omr-row button:not(.ws-omr-mark)[aria-pressed=true]').count()==1
        page.evaluate('replacePdf()')
        page.get_by_text('2 / 3',exact=True).wait_for(state='attached')
        assert page.locator('.mp-omr-row button:not(.ws-omr-mark)[aria-pressed=true]').inner_text()=='B'
        assert page.evaluate('document.documentElement.scrollWidth')==width
        page.on('dialog',lambda d:d.accept())
        click('Submit Test')
        assert page.locator('.ws-stats strong').all_text_contents()==['1','29','1']
        click('Confirm submission')
        page.get_by_text('Test submitted',exact=True).wait_for()
        assert page.evaluate('result.answers["pdf-2"].selectedOptionId')=='B'
        page.goto(base+'/attempt/?test=demo&written=1')
        page.locator('.mp-pdf-scroll canvas').wait_for()
        assert page.locator('.mp-omr').count()==0
        page.locator('textarea').fill('1. x = 6')
        page.reload()
        page.locator('.mp-pdf-scroll canvas').wait_for()
        assert page.locator('textarea').input_value()=='1. x = 6'
        page.locator('input[type=file]').set_input_files({'name':'answer.pdf','mimeType':'application/pdf','buffer':paper(1)})
        page.get_by_text('Ready to submit',exact=False).wait_for()
        assert len(page.context.pages)==1
        assert not errors,errors
        print(width,'OMR, live replacement, refresh, submission and written answers passed')
        page.close()
    b.close()
server.shutdown()
