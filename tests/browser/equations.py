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
builder=bundle.replace('$.jsx)(AM,{})','$.jsx)(rM,{existingCodes:[],cloudDraftOnly:true,onSave:p=>window.saved=p})')
student=Path('tests/live-session.test.mjs').read_text().split('const firestore=')[1].split(chr(96))[1]
student=student.replace('const snap=data=>',r"""questions[0].prompt='Calculate \\(\\int_0^1 x dx\\)';
questions[0].options[0].text='\\(\\frac{1}{2}\\)';
const snap=data=>""")
student=student.replace("getDocs=()=>{}", "getDocs=()=>({docs:[snap({...exam,live:false})]})")
student=student.replace("snap(path.includes('/attempts/')?attempt:",r"""snap(path.includes('/attempts/')?(window.reviewMode?{...attempt,score:1,submittedAt:stamp(Date.now()),responseSheet:[{
  questionId:'q1',questionType:'mcq',questionPrompt:questions[0].prompt,options:questions[0].options,
  selectedOptionId:'a',correctOptionId:'a',isAttempted:true,isCorrect:true,marksAwarded:1,maxMarks:1,
  explanation:'Use \\(x^2/2\\)'}]}:attempt):""")
def intercept(r):
    url=r.request.url
    if 'www.gstatic.com/firebasejs/' in url:
        r.fulfill(content_type='application/javascript',body=student if '/attempt/' in r.request.frame.url else fake)
    elif not url.startswith(base+'/'):r.abort()
    elif '/index-exam-republish-v3.js' in url:r.fulfill(content_type='application/javascript',body=builder)
    else:r.continue_()

with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv('CHROME_PATH'),args=['--no-sandbox','--disable-gpu'])
    for width in (390,1280):
        page=b.new_page(viewport={'width':width,'height':840})
        page.set_default_timeout(4500)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.route('**/*',intercept)
        page.goto(base+'/test-panel/')
        def click(name):page.get_by_role('button',name=name,exact=True).click()
        prompt=page.locator('textarea[placeholder*="multiple-choice"]').first
        prompt.fill('Evaluate ')
        prompt.locator('../..').get_by_text('∑ Maths').click()
        page.locator('math-field').wait_for()
        click('a/b')
        click('Insert formula')
        assert r'\frac' in prompt.input_value()
        option=page.locator('input[placeholder="Option A"]')
        option.fill(r'\(\sqrt{2}\)')
        page.locator('.mp-live-preview .katex').nth(1).wait_for()
        option.locator('../..').get_by_text('∑ Maths').click()
        click('LaTeX')
        tex=page.locator('.mp-editor textarea')
        tex.fill(r'\frac{1}{')
        assert page.locator('.mp-apply').is_disabled()
        tex.fill(r'\begin{bmatrix}1&2\\3&4\end{bmatrix}')
        page.locator('.mp-apply').click()
        assert 'bmatrix' in option.input_value()
        print(width,'admin width',page.evaluate('document.documentElement.scrollWidth'),errors)
        page.goto(base+'/attempt/?test=demo')
        page.locator('legend .katex').first.wait_for()
        page.locator('label .katex').first.click()
        assert page.locator('input[type=radio]').first.is_checked()
        print(width,'student width',page.evaluate('document.documentElement.scrollWidth'),errors)
        assert page.evaluate('document.documentElement.scrollWidth')==width
        page.evaluate('''async()=>{
          window.reviewMode=true;
          const {mountSparkTests}=await import('/js/exams/spark-student.mjs?v=room-1');
          await mountSparkTests({db:{},auth:{currentUser:{uid:'demo',email:'demo@example.org'}}}).refresh();
        }''')
        page.get_by_text('My Results',exact=True).click()
        page.locator('summary.spark-review-toggle').click()
        page.locator('.spark-review-body .katex').nth(2).wait_for()
        print(width,'response sheet includes formula, option and solution')
        assert not errors
        page.close()
    b.close()
server.shutdown()
