"""Run against local assets or PREVIEW_ORIGIN (loopback only). Never use real providers."""
import mimetypes
import os
from pathlib import Path
from tempfile import gettempdir
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1] / 'public'
OUT = Path(os.environ.get('PREVIEW_OUTPUT', Path(gettempdir()) / 'retreebg-previews'))
OUT.mkdir(parents=True, exist_ok=True)
SERVER = os.environ.get('PREVIEW_ORIGIN', '').rstrip('/')
BASE = SERVER or 'https://preview.example.org'
if SERVER and urlsplit(BASE).hostname not in ('127.0.0.1', 'localhost', '::1'):
    raise ValueError('Use a loopback test server only.')
ROUTES = {'home':'/', 'organization':'/organization/', 'request':'/request-tree/',
          'contact':'/contact/', 'privacy':'/privacy/', '404':'/missing-page/'}
GOOGLE = 'https://docs.google.com/forms/d/e/1FAIpQLSc3QIUaPT0Nlcw6y_Bkc7wOlPMTreTgbYML5L_2wWvhwQfzVQ/viewform'
WIDGET = """
window.turnstile = {
  render(selector, options) {
    this.options = options;
    this.reset();
    return 'mock-widget';
  },
  getResponse() { return this.token; },
  reset() {
    this.token = 'synthetic-token';
    queueMicrotask(() => this.options.callback(this.token));
  }
};
"""


def assets(route):
    req = route.request
    url = urlsplit(req.url)
    if req.method != 'GET' or not req.url.startswith(BASE + '/'):
        return route.abort()
    if SERVER:
        return route.continue_()
    if url.path == '/api/form-config':
        return route.fulfill(json={'enabled':False, 'siteKey':''})
    file = (ROOT / url.path.lstrip('/')).resolve()
    if ROOT not in file.parents and file != ROOT:
        return route.abort()
    if file.is_dir():
        file /= 'index.html'
    if not file.is_file():
        return route.fulfill(status=404, path=str(ROOT / '404.html'), content_type='text/html')
    kind = 'text/javascript' if file.suffix == '.js' else mimetypes.guess_type(file)[0]
    return route.fulfill(path=str(file), content_type=kind or 'application/octet-stream')


def check_fallback(page, name):
    target = GOOGLE if name == 'request' else 'mailto:retreebg@gmail.com'
    expect(page.locator(f'main a[href="{target}"]').first).to_be_visible()
    expect(page.locator('form')).to_be_hidden()
    expect(page.locator('button[type=submit]')).to_be_disabled()
    assert not page.get_by_role('textbox').count()


def content(page, name):
    ids = page.locator('[id]').evaluate_all('nodes => nodes.map(n => n.id)')
    assert len(ids) == len(set(ids))
    if name in ('home', 'organization'):
        sections = ['home','apply-for-a-tree','information','donate','contact'] if name == 'home' else [
            'headline','plain-text']
        for number, section in enumerate(sections, 1):
            assert page.evaluate("""([section, number]) => {
              const target = document.getElementById(section);
              return target && target.contains(document.getElementById(String(number)));
            }""", [section, number]), section
    if name == 'home':
        expect(page.locator('.hero-visual img')).to_have_attribute('src','/assets/retree-planting.webp')
        expect(page.locator('#donate a[href="/contact/"]').first).to_be_visible()
        for method in ('PayPal', 'GoFundMe', 'check'):
            expect(page.locator('#donate')).to_contain_text(method)
        assert not page.locator('a[href*="paypal.com"], a[href*="gofundme.com"]').count()
        faq = page.locator('details').first
        faq.locator('summary').focus()
        page.keyboard.press('Enter')
        expect(faq.locator('p')).to_be_visible()
        expect(faq.locator('p')).to_contain_text('rental')
        page.keyboard.press('Enter')
        expect(faq.locator('p')).to_be_hidden()
    if name == 'organization':
        expect(page.locator('.board dt')).to_have_count(7)
    if name == '404':
        expect(page.get_by_role('heading', level=1)).to_contain_text('Page not found')


def pages(browser, width, height, label, javascript=True):
    page = browser.new_page(viewport={'width':width, 'height':height}, java_script_enabled=javascript,
                            service_workers='block')
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.on('request', lambda req: errors.append('Unexpected request')
            if not req.url.startswith(BASE + '/') or req.method != 'GET' else None)
    page.route('**/*', assets)
    for name, path in ROUTES.items():
        response = page.goto(BASE + path)
        assert response.status == (404 if name == '404' else 200)
        expect(page.get_by_role('heading', level=1)).to_have_count(1)
        expect(page.get_by_role('main')).to_have_count(1)
        assert page.locator('img').evaluate_all('(imgs)=>imgs.every(i=>i.complete && i.naturalWidth>0)')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), (name, label)
        if name in ('request','contact'):
            check_fallback(page, name)
        skip = page.get_by_role('link', name='Skip to content')
        # Playwright WebKit on Windows skips ordinary links with the default Tab setting.
        if engine == 'webkit' and os.name == 'nt':
            skip.focus()
        else:
            page.keyboard.press('Tab')
        expect(skip).to_be_focused()
        page.keyboard.press('Enter')
        expect(page.get_by_role('main')).to_be_focused()
        if label == 'narrow':
            content(page, name)
        page.evaluate("document.documentElement.style.fontSize = '200%'")
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), (name, label, '200% text')
        page.evaluate("document.documentElement.style.removeProperty('font-size')")
        if javascript:
            page.evaluate('document.activeElement.blur(); window.scrollTo(0,0)')
            page.screenshot(path=OUT / f'{name}-{label}.png', full_page=True)
    assert not errors, errors
    print(label, 'six pages, landmarks, keyboard, and fallbacks passed')
    page.close()


def fill(page, name):
    page.locator('[name=email]').fill('test@example.org')
    if name == 'contact':
        page.locator('[name=name]').fill('Synthetic Contact')
        page.get_by_label('Volunteering', exact=True).check()
        page.locator('[name=message]').fill('Can I volunteer?')
        return page.locator('[name=message]')
    page.locator('[name=firstName]').fill('Synthetic')
    page.locator('[name=lastName]').fill('Example')
    page.locator('[name=phone]').fill('270-555-0110')
    page.locator('[name=address]').fill('123 Sample St')
    expect(page.get_by_role('group', name='Do you live inside Bowling Green city limits?')).to_be_visible()
    page.get_by_label('Yes', exact=True).check()
    for key in ('benefit','referral'):
        other = page.locator(f'[name="{key}Other"]')
        expect(other).to_be_disabled()
        page.locator(f'[name="{key}"][value="Other"]').check()
        other.fill('Synthetic alternative')
        page.locator(f'[name="{key}"]').first.check()
        expect(other).to_be_disabled()
        page.locator(f'[name="{key}"][value="Other"]').check()
        expect(other).to_have_value('Synthetic alternative')
        page.locator(f'[name="{key}"][value=""]').check()
        expect(other).to_be_disabled()
        assert page.locator(f'[name="{key}"]:checked').input_value() == ''
    details = page.locator('[name=conditions]').get_attribute('aria-describedby')
    hints = page.locator('#' + details).inner_text()
    for term in ('overhead power lines','underground utilities','distance from structures','lot size'):
        assert term in hints, term
    page.get_by_label('Text', exact=True).check()
    page.locator('[name=conditions]').fill('Sun and shade.')
    return page.locator('[name=conditions]')


def unavailable(browser, name):
    page = browser.new_page(service_workers='block')
    outbound = []
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.route('**/*', assets)
    page.route('https://challenges.cloudflare.com/**',
               lambda route: (outbound.append('widget'), route.abort()))
    for config in ({'enabled':'false','siteKey':'test'}, {'enabled':True,'siteKey':' '},
                   {'enabled':False,'siteKey':''}, None, {'enabled':True,'siteKey':'test'}):
        page.route(BASE + '/api/form-config', lambda route:
                   route.fulfill(json=config) if config else route.abort())
        page.goto(BASE + ROUTES[name], wait_until='networkidle')
        check_fallback(page, name)
        assert len(outbound) == int(config == {'enabled':True,'siteKey':'test'})
        page.unroute(BASE + '/api/form-config')
    assert not errors, errors
    page.close()
    print(name, 'bad config, unavailable network, and widget load failure passed')


def field_errors(page, name, send, action):
    url = BASE + '/api/' + action
    replies = []
    posts = []

    def reject(route):
        posts.append(route.request.post_data_json)
        route.fulfill(status=400, json={'ok':False, **replies.pop(0)})

    page.route(url, reject)
    status = page.get_by_role('status')
    person = 'name' if name == 'contact' else 'firstName'
    details = 'message' if name == 'contact' else 'conditions'
    for key, value, message in [(person, '   ', 'Enter your name.'),
                                (details, '   ', 'Enter the requested details.'),
                                ('email', 'a@b', 'Enter a complete email address.')]:
        field = page.locator(f'[name="{key}"]')
        original = field.input_value()
        described = field.get_attribute('aria-describedby')
        field.fill(value)
        replies.append({'field':key, 'message':message})
        if key == 'email':
            page.evaluate("""() => {
                turnstile.savedReset = turnstile.reset;
                turnstile.reset = () => { throw Error('Widget unavailable'); };
            }""")
        send.click()
        expect(field).to_be_focused()
        expect(field).to_have_attribute('aria-invalid', 'true')
        expect(field).to_have_value(value)
        if key != 'email':
            expect(send).to_be_enabled()
            event = 'error-callback' if key == person else 'expired-callback'
            page.evaluate('event => turnstile.options[event]()', event)
        expect(send).to_be_disabled()
        expect(status).to_contain_text('spam check')
        assert posts[-1][key] == value
        assert field.get_attribute('aria-describedby').split() == (described or '').split() + ['field-error']
        expect(page.locator('#field-error')).to_have_text(message)
        expect(page.locator('#field-error')).to_be_in_viewport(ratio=1)
        expect(field).to_be_in_viewport(ratio=1)
        field.fill(original)
        assert not field.get_attribute('aria-invalid')
        assert field.get_attribute('aria-describedby') == described
        expect(page.locator('#field-error')).to_have_count(0)
        expect(status).to_contain_text('spam check')
        expect(send).to_be_disabled()
        if key == 'email':
            page.evaluate('() => { turnstile.reset = turnstile.savedReset; }')
        page.evaluate('turnstile.reset()')
        expect(send).to_be_enabled()
        expect(status).to_be_empty()
    choice = 'topic' if name == 'contact' else 'contactPreference'
    selected = page.locator(f'input[name="{choice}"]:checked')
    saved = selected.input_value()
    replies.append({'field':choice, 'message':'Choose a listed option.'})
    send.click()
    expect(selected).to_be_focused()
    expect(selected).to_have_attribute('aria-invalid', 'true')
    expect(selected).to_have_accessible_description('Choose a listed option.')
    expect(page.locator('#field-error')).to_be_in_viewport(ratio=1)
    expect(selected).to_be_in_viewport(ratio=1)
    page.evaluate("turnstile.options['timeout-callback']()")
    expect(send).to_be_disabled()
    expect(status).to_contain_text('spam check')
    page.locator(f'input[name="{choice}"]').first.check()
    expect(page.locator('#field-error')).to_have_count(0)
    expect(status).to_contain_text('spam check')
    page.evaluate('turnstile.reset()')
    expect(send).to_be_enabled()
    expect(status).to_be_empty()
    page.locator(f'input[name="{choice}"][value="{saved}"]').check()
    for key in ['website', 'submit', '#form-status', 'constructor']:
        replies.append({'field':key, 'message':'Check your entries.'})
        send.click()
        expect(page.get_by_role('status')).to_be_focused()
        expect(send).to_be_enabled()
        expect(page.locator('[aria-invalid="true"]')).to_have_count(0)
    assert len(posts) == 8 and not replies
    page.unroute(url, reject)


def submissions(browser, name):
    page = browser.new_page(viewport={'width':375,'height':812}, service_workers='block')
    page.set_default_timeout(4500)
    errors, messages = [], []
    page.on('pageerror', lambda err: errors.append(str(err)))
    action = 'contact' if name == 'contact' else 'tree-request'
    results = [(502, {'ok':False, 'message':'Could not confirm delivery.'}),
               (200, {'ok':'false', 'message':'Incorrect success'}),
               (500, {'ok':True, 'message':'Incorrect success'}),
               (202, {'ok':True, 'message':'Incorrect success'}),
               (200, {'ok':True, 'message':'   '}),
               (200, None),
               (429, {'ok':False, 'message':'Too many attempts.'}),
               (200, {'ok':True, 'message':'The email service accepted your message for delivery.'})]

    def intercept(route):
        req = route.request
        if req.url == BASE + '/api/form-config':
            return route.fulfill(json={'enabled':True,'siteKey':'public-key'})
        if req.url.startswith('https://challenges.cloudflare.com/turnstile/v0/api.js?'):
            return route.fulfill(content_type='text/javascript', body=WIDGET)
        if req.url == BASE + '/api/' + action:
            assert req.method == 'POST' and req.headers['content-type'] == 'application/json'
            messages.append(req.post_data_json)
            code, data = results[len(messages)-1]
            if data is None:
                return route.fulfill(status=code, body='<html>Network interrupted</html>')
            return route.fulfill(status=code, json=data)
        return assets(route)

    page.route('**/*', intercept)
    page.goto(BASE + ROUTES[name])
    expect(page.locator('form')).to_be_visible()
    assert page.evaluate('turnstile.options.action') == action
    send = page.locator('button[type=submit]')
    send.click()
    expect(page.locator('input[required]').first).to_be_focused()
    field = fill(page, name)
    original = field.input_value()
    field_errors(page, name, send, action)
    assert field.input_value() == original and not messages
    status = page.get_by_role('status')
    for event in ('expired-callback', 'error-callback', 'timeout-callback'):
        page.evaluate('e => turnstile.options[e]()', event)
        expect(send).to_be_disabled()
        expect(status).not_to_be_empty()
        assert field.input_value() == original
        page.evaluate('turnstile.reset()')
        expect(send).to_be_enabled()
    for invalid in ("turnstile.token = ''", "turnstile.getResponse = () => { throw Error('unavailable') }"):
        page.evaluate("() => { " + invalid + " }")
        send.click()
        assert field.input_value() == original and not messages
        expect(status).to_be_focused()
        expect(status).not_to_be_empty()
        page.evaluate("turnstile.getResponse = () => turnstile.token; turnstile.reset()")
    for index, _ in enumerate(results):
        with page.expect_response(BASE + '/api/' + action):
            send.evaluate("button=>{button.click();button.click()}")
        # The response event can precede JSON parsing and the next challenge callback.
        expect(send).to_be_enabled()
        expect(status).to_be_focused()
        assert len(messages) == index+1
        assert messages[-1]['token'] == 'synthetic-token'
        assert messages[-1]['website'] == ''
        if name == 'request':
            assert 'benefitOther' not in messages[-1] and 'referralOther' not in messages[-1]
        if index < len(results)-1:
            assert field.input_value() == original, (name, 'lost input', index)
            assert 'Incorrect success' not in status.inner_text()
            if results[index][0] == 429:
                assert 'minute' in status.inner_text().lower() or 'too many' in status.inner_text().lower()
        else:
            expect(field).to_have_value('')
            assert 'accepted' in status.inner_text()
    page.evaluate("turnstile.options['error-callback']()")
    expect(status).to_contain_text('accepted')
    expect(send).to_be_disabled()
    assert not errors, errors
    print(name, 'native validation, inline corrections, simulated failures, acceptance, and input retention passed')
    page.close()


with sync_playwright() as pw:
    engine = os.environ.get('ENGINE', 'chromium')
    browser = getattr(pw, engine).launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'))
    print(engine, browser.version)
    pages(browser, 320, 760, 'narrow')
    pages(browser, 375, 812, 'mobile')
    pages(browser, 1440, 1000, 'desktop')
    pages(browser, 320, 760, 'no-script', javascript=False)
    for form in ('contact','request'):
        submissions(browser, form)
        unavailable(browser, form)
    browser.close()
