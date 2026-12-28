from pathlib import Path
from playwright.sync_api import sync_playwright
from urllib.parse import urlsplit
import mimetypes, os
root=Path(__file__).resolve().parents[1]/'public'
out=Path(os.environ.get('PREVIEW_OUTPUT', '/tmp/retreebg-previews'));out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox','--disable-dev-shm-usage'])
  for width,height,label in [(1440,1000,'desktop'),(375,812,'mobile')]:
    page=browser.new_page(viewport={'width':width,'height':height},device_scale_factor=1)
    errors=[]
    page.on('pageerror', lambda err: errors.append(str(err)))
    def mock(route):
      path=urlsplit(route.request.url).path
      if path=='/api/form-config':return route.fulfill(status=200,json={'enabled':False,'siteKey':''})
      if path.startswith('/api/'):return route.fulfill(status=503,json={'ok':False})
      f=root/path.lstrip('/')
      if f.is_dir():f=f/'index.html'
      if not f.is_file():return route.fulfill(status=404,body=(root/'404.html').read_text(),content_type='text/html')
      return route.fulfill(path=str(f),content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
    page.route('https://preview.retreebg.org/**',mock)
    for path,name in [('/','home'),('/organization/','organization'),('/request-tree/','request'),('/contact/','contact'),('/privacy/','privacy')]:
      response=page.goto('https://preview.retreebg.org'+path,wait_until='networkidle')
      assert response.status==200
      assert page.locator('h1').count()==1
      assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),f'{name} {label}: horizontal overflow'
      assert page.locator('img').evaluate_all('(imgs)=>imgs.every(i=>i.complete&&i.naturalWidth>0)'),f'{name}: broken image'
      assert page.locator('a[href^="/"]').evaluate_all('(links)=>links.every(a=>a.getAttribute("href").length>0)')
      if name in ('request','contact'):
        assert 'not configured' in page.locator('#form-status').inner_text()
        assert page.locator('form input[required]').count()>0
      if name in ('home','request'):
        page.screenshot(path=str(out/f'{name}-{label}.png'),full_page=True)
      print(f'{label} {path} passed')
    assert not errors,errors
    page.close()
  browser.close()

# Test client submission and retention of data on server failure. All traffic
# is intercepted by the test, including the simulated Turnstile script.
with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox','--disable-dev-shm-usage'])
  page=browser.new_page(viewport={'width':375,'height':812})
  messages=[]
  failures=[True,False]
  def mock_enabled(route):
    path=urlsplit(route.request.url).path
    if path=='/api/form-config':return route.fulfill(status=200,json={'enabled':True,'siteKey':'fake-public-key'})
    if path=='/api/contact':
      messages.append(route.request.post_data_json)
      fail=failures.pop(0)
      return route.fulfill(status=502 if fail else 200,json={'ok':not fail,'message':'Delivery could not be confirmed.' if fail else 'Your message was submitted.'})
    f=root/path.lstrip('/')
    if f.is_dir():f=f/'index.html'
    if not f.is_file():return route.fulfill(status=404,body='')
    return route.fulfill(path=str(f),content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
  page.route('https://preview.retreebg.org/**',mock_enabled)
  page.route('https://challenges.cloudflare.com/turnstile/v0/api.js*',lambda route:route.fulfill(content_type='application/javascript',body="""
  let opts; window.turnstile={
    render(selector, options){opts=options;queueMicrotask(()=>opts.callback('fake-token'));return 'mock-widget'},
    getResponse(){return 'fake-token'},
    reset(){queueMicrotask(()=>opts.callback('fake-token'))}
  };
  """))
  page.goto('https://preview.retreebg.org/contact/',wait_until='networkidle')
  page.get_by_label('Name *',exact=True).fill('Synthetic Test')
  page.get_by_label('Email address *',exact=True).fill('test@example.org')
  page.get_by_label('Volunteering',exact=True).check()
  page.get_by_label('Message *',exact=True).fill('Synthetic preview form test')
  page.get_by_role('button',name='Send message').click()
  page.wait_for_function("document.querySelector('#form-status').textContent.includes('could not be confirmed')")
  assert page.get_by_label('Message *',exact=True).input_value()=='Synthetic preview form test'
  page.get_by_role('button',name='Send message').click()
  page.wait_for_function("document.querySelector('#form-status').textContent.includes('Your message was submitted')")
  assert page.get_by_label('Message *',exact=True).input_value()==''
  assert len(messages)==2 and messages[0]['token']=='fake-token'
  print('mobile contact form: simulated failure retained input; success cleared input and announced result')
  browser.close()
