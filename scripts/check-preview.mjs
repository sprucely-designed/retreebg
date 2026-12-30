import assert from 'node:assert/strict';

const site = new URL(process.argv[2] || 'http://127.0.0.1:8787');
const local = ['127.0.0.1', 'localhost', '[::1]'].includes(site.hostname);
assert(local || (site.protocol === 'https:' && /^retreebg-preview\.[a-z0-9-]+\.workers\.dev$/.test(site.host)),
  'Check only the local server or the separate retreebg-preview Worker.');

async function check(path, status, type) {
  const response = await fetch(new URL(path, site), {redirect: 'manual', signal: AbortSignal.timeout(15000)});
  assert.equal(response.status, status, path);
  const headers = response.headers;
  const mime = headers.get('content-type')?.split(';')[0];
  if (type === 'text/javascript') assert.match(mime, /^(text|application)\/javascript$/);
  else if (type) assert.equal(mime, type, path + ' content type');
  assert.equal(headers.get('x-content-type-options'), 'nosniff', path);
  assert.match(headers.get('x-robots-tag') || '', /noindex.*nofollow/i, path + ' indexing');
  const csp = headers.get('content-security-policy') || '';
  for (const rule of ["base-uri 'none'", "frame-ancestors 'none'"]) assert.ok(csp.includes(rule), path + ' ' + rule);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
  if (type === 'text/html') {
    for (const rule of ["default-src 'self'", "form-action 'self'", "object-src 'none'",
      "script-src 'self' https://challenges.cloudflare.com", "frame-src https://challenges.cloudflare.com"]) {
      assert.ok(csp.includes(rule), path + ' ' + rule);
    }
    assert.equal(headers.get('x-frame-options'), 'DENY');
    assert.ok(headers.has('referrer-policy') && headers.has('permissions-policy'));
    const html = await response.text();
    assert.match(html, /name="robots" content="noindex,nofollow"/i, path);
    if (status === 404) assert.match(html, /Page not found/i);
  }
  if (type === 'application/json') {
    assert.equal(headers.get('cache-control'), 'no-store');
    assert.equal(headers.has('access-control-allow-origin'), false);
  }
  console.log(status, path);
  return response;
}

for (const page of ['/', '/organization/', '/request-tree/', '/contact/', '/privacy/']) {
  await check(page, 200, 'text/html');
}
for (const path of ['/missing-page', '/missing/nested/']) await check(path, 404, 'text/html');
for (const [path, type] of [['style.css','text/css'], ['forms.js','text/javascript'],
  ['logo.webp','image/webp'], ['retree-planting.webp','image/webp']]) {
  const asset = await check('/assets/' + path, 200, type);
  assert.ok((await asset.arrayBuffer()).byteLength > 0);
}
for (const [path, status, destination] of [['/home',301,'/'], ['/home/',301,'/'],
  ['/organization',307,'/organization/'], ['/organization?review=1',307,'/organization/?review=1'],
  ['/pages/cookie-policy',302,'/privacy/'], ['/pages/cookie-policy/',302,'/privacy/']]) {
  const redirect = await check(path, status);
  assert.equal(new URL(redirect.headers.get('location'), site).href, new URL(destination, site).href);
}
const robots = await check('/robots.txt', 200, 'text/plain');
assert.match(await robots.text(), /User-agent:\s*\*\s+Disallow:\s*\/\s*$/im);
const config = await check('/api/form-config', 200, 'application/json');
assert.deepEqual(await config.json(), {enabled:false, siteKey:''}, 'Native preview forms must be off.');
for (const action of ['tree-request', 'contact']) {
  const denied = await check('/api/' + action, 405, 'application/json');
  assert.equal(denied.headers.get('allow'), 'POST');
  if (local) {
    const response = await fetch(new URL('/api/' + action, site), {method:'POST', redirect:'error'});
    assert.equal(response.status, 503);
    assert.equal((await response.json()).ok, false);
  }
}
await check('/api/unknown', 404, 'application/json');
console.log('Preview checks passed for ' + site.origin);
