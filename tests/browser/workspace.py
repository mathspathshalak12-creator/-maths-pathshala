"""Local browser integration with synthetic accounts and no external network."""
import os
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright

class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
student=Path('tests/live-session.test.mjs').read_text().split('const firestore=')[1].split(chr(96))[1]
student=student.replace("title:'Practice'","title:'Class 10 · Mathematics',maxScore:12").replace("stamp(start-10000)","stamp(Date.now()+1100)")
student=student.replace("const attempt={startedAt:stamp(start),key:'demo'};","let attempt;")
student=student.replace('exists:()=>true','exists:()=>!!data')
student=student.replace("get:getDocFromServer,update:","get:getDocFromServer,set:(ref,value)=>attempt=value,update:")
student=student.replace('updateDoc=()=>{}','updateDoc=async(ref,data)=>{window.result=data;Object.assign(attempt,data)}')
student=student.replace("prompt:'Question '+id,marks:1","prompt:'Which value satisfies 3x + 4 = 19?',marks:4,section:'A',negativeMarks:1")
student=student.replace("text:'First'},{id:'b',text:'Second'","text:'3'},{id:'b',text:'5'},{id:'c',text:'7'},{id:'d',text:'9'")
student=student.replace("seconds:1","seconds:30")
student=student.replace("const snap=data", "questions[1].type='one_word';questions[1].numeric=true;const snap=data")

def intercept(r):
    if 'www.gstatic.com/firebasejs/' in r.request.url:
        r.fulfill(content_type='application/javascript',body=student)
    elif r.request.url.startswith(base+'/'):r.continue_()
    else:r.abort()

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROME_PATH'),args=['--no-sandbox','--disable-gpu'])
    for width in [390,768,1280]:
        page=browser.new_page(viewport={'width':width,'height':844})
        page.set_default_timeout(6500)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.route('**/*',intercept)
        page.goto(base+'/attempt/?test=demo')
        def click(label):page.get_by_role('button',name=label,exact=True).click()
        def check(stage):
            assert page.evaluate('document.documentElement.scrollWidth')==width
            if os.environ.get('CAPTURE'):page.screenshot(path=f'/tmp/{stage}-{width}.png')
        page.locator('.ws-countdown').wait_for()
        check('waiting')
        page.locator('input[type=password]').fill('sample')
        click('Unlock')
        click('Start test')
        page.locator('input[type=radio]').nth(1).check()
        click('Mark for review')
        check('exam')
        click('Save & Next')
        page.locator('.cloud-exam-question input[type=text]').fill('8')
        click('Clear response')
        if width<720:click('Questions')
        click('Question 3')
        page.locator('input[type=checkbox]').first.check()
        page.evaluate("Object.defineProperty(document,'hidden',{configurable:true,value:true}); document.dispatchEvent(new Event('visibilitychange'));Object.defineProperty(document,'hidden',{value:false});document.dispatchEvent(new Event('visibilitychange'))")
        click('Dismiss')
        click('Review test')
        check('summary')
        assert page.locator('.ws-stats strong').all_text_contents()==['2','1','1']
        click('Q2')
        page.locator('.cloud-exam-question input[type=text]').fill('5')
        click('Submit Test')
        click('Keep working')
        click('Submit Test')
        click('Confirm submission')
        page.get_by_text('Test submitted',exact=True).wait_for()
        assert page.evaluate('result.answers.q2.textAnswer')=='5'
        assert page.evaluate('result.answers.q1.selectedOptionId')=='b'
        assert not errors,errors
        print(width,'lobby, unlock, palette, warnings, summary and submission passed',flush=True)
        page.close()
    browser.close()
server.shutdown()
