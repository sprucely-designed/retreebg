import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../src/worker.js';

const vars = {
  FORMS_ENABLED: 'true',
  TURNSTILE_SITE_KEY: 'public-key',
  TURNSTILE_SECRET_KEY: 'secret-key',
  ALLOWED_HOSTNAMES: 'preview.retreebg.org,www.retreebg.org',
  POSTMARK_SERVER_TOKEN: 'mock-server-token',
  POSTMARK_FROM: 'website@example.org',
  POSTMARK_TO: 'team@example.org',
  POSTMARK_STREAM: 'outbound',
  FORM_RATE_LIMITER: { limit: async () => ({ success: true }) }
};
const origin = 'https://preview.retreebg.org';
const tree = { firstName:'Jane',lastName:'Example',email:'jane@example.org',phone:'270-555-0110',address:'123 Sample St',cityLimits:'Yes',benefit:'Shade',conditions:'Sunny, no overhead lines.',contactPreference:'Email',referral:'Friend',website:'',token:'one-time-token' };
const contact = { name:'José Example',email:'jose@example.org',topic:'Volunteering',message:'How can I help?',website:'',token:'one-time-token' };
function request(path, body, extra={}) {
  return new Request(origin+path, {method:'POST',headers:{Origin:origin,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1'},body:JSON.stringify(body),...extra});
}
function harness({action='tree-request', verification={success:true,hostname:'preview.retreebg.org',action}, postmark={ErrorCode:0,MessageID:'mock'}, postStatus=200}={}) {
 const calls=[];
 const handler=createHandler(async (url,options)=>{
  calls.push({ url, options });
  if(url.includes('siteverify')) return Response.json(verification);
  if(url==='https://api.postmarkapp.com/email') return Response.json(postmark,{status:postStatus});
  throw Error('Unexpected network request');
 });
 return {handler,calls};
}
test('tree form maps fields to a fixed recipient; verifies Turnstile first',async()=>{
 const {handler,calls}=harness();
 const res=await handler(request('/api/tree-request',tree),vars);
 assert.equal(res.status,200);assert.equal((await res.json()).ok,true);
 assert.equal(calls.length,2);
 assert.match(calls[0].url,/siteverify/);
 assert.equal(JSON.parse(calls[0].options.body).response,tree.token);
 const payload=JSON.parse(calls[1].options.body);
 assert.equal(payload.To,vars.POSTMARK_TO);assert.equal(payload.From,vars.POSTMARK_FROM);
 assert.equal(payload.ReplyTo,tree.email);
 assert.equal(payload.MessageStream,'outbound');
 assert.match(payload.TextBody,/Jane/);assert.match(payload.TextBody,/123 Sample St/);
 assert.equal(payload.HtmlBody,undefined);
 assert.equal(payload.TrackOpens,false);
});
test('contact form sends plain-text message',async()=>{
 const {handler,calls}=harness({action:'contact'});
 const r=await handler(request('/api/contact',contact),vars);
 assert.equal(r.status,200);
 assert.match(JSON.parse(calls[1].options.body).TextBody,/José Example/);
});
test('disabled or unconfigured fails closed',async()=>{
 const {handler,calls}=harness();
 for (const env of [{...vars,FORMS_ENABLED:'false'},{...vars,POSTMARK_SERVER_TOKEN:''},{...vars,FORM_RATE_LIMITER:null}]) {
   assert.equal((await handler(request('/api/tree-request',tree),env)).status,503);
 }
 assert.equal(calls.length,0);
});
test('config exposes only enabled state and public site key',async()=>{
 const {handler}=harness(); const result=await handler(new Request(origin+'/api/form-config'),vars);
 assert.deepEqual(await result.json(),{enabled:true,siteKey:'public-key'});
});
test('rejects malformed and missing fields, email injection, disallowed values, oversize and extra fields',async()=>{
 const {handler,calls}=harness();
 for(const body of [{...tree,email:'a@example.org\r\nbcc:b@example.org'},{...tree,conditions:''},{...tree,cityLimits:'Maybe'},{...tree,conditions:'x'.repeat(2100)},{...tree,to:'other@example.org'},{...tree,website:'spam'},{...tree,token:''}]){
   assert.equal((await handler(request('/api/tree-request',body),vars)).status,400);
 }
 assert.equal(calls.length,0);
});
test('rejects cross-site and unsupported methods',async()=>{
 const {handler,calls}=harness();
 const rogue=request('/api/tree-request',tree,{headers:{Origin:'https://evil.example','Content-Type':'application/json'}});
 assert.equal((await handler(rogue,vars)).status,403);
 assert.equal((await handler(new Request(origin+'/api/contact'),vars)).status,405);
 assert.equal((await handler(new Request(origin+'/api/nope'),vars)).status,404);
 assert.equal(calls.length,0);
});
test('rate limited send stops before external calls',async()=>{
 const {handler,calls}=harness();
 const env={...vars,FORM_RATE_LIMITER:{limit:async()=>({success:false})}};
 assert.equal((await handler(request('/api/tree-request',tree),env)).status,429);
 assert.equal(calls.length,0);
});
test('invalid or replayed challenge, hostname and action stop before Postmark',async()=>{
 for (const verification of [{success:false},{success:true,hostname:'evil.example',action:'tree-request'},{success:true,hostname:'www.retreebg.org',action:'tree-request'},{success:true,hostname:'preview.retreebg.org',action:'contact'}]) {
  const {handler,calls}=harness({verification});
  assert.equal((await handler(request('/api/tree-request',tree),vars)).status,400);
  assert.equal(calls.length,1);
 }
});
test('Postmark refusal does not show success or disclose provider details',async()=>{
 const {handler}=harness({postmark:{ErrorCode:300,Message:'Sensitive provider response'},postStatus:422});
 const res=await handler(request('/api/tree-request',tree),vars);
 assert.equal(res.status,502);assert.doesNotMatch(await res.text(),/Sensitive provider/);
});
test('oversized raw body stops before parsing',async()=>{
 const {handler,calls}=harness();
 const r=await handler(request('/api/contact',{...contact,message:'x'.repeat(33000)}),vars);
 assert.equal(r.status,413);assert.equal(calls.length,0);
});
test('static assets are forwarded without contacting external APIs',async()=>{
 const {handler,calls}=harness();
 const result=await handler(new Request(origin+'/organization/'),{...vars,ASSETS:{fetch:async()=>new Response('organization')}});
 assert.equal(await result.text(),'organization');assert.equal(calls.length,0);
});

test('incomplete or test configuration hides the widget and disables both endpoints',async()=>{
  const {handler,calls}=harness();
  const invalid = [
    {TURNSTILE_SITE_KEY:' '}, {TURNSTILE_SECRET_KEY:' '}, {POSTMARK_SERVER_TOKEN:' '},
    {POSTMARK_SERVER_TOKEN:' POSTMARK_API_TEST '}, {POSTMARK_SERVER_TOKEN:'POSTMARK_API_TEST'},
    {TURNSTILE_SITE_KEY:'1x'+'0'.repeat(20)+'AA'}, {TURNSTILE_SECRET_KEY:'3x'+'0'.repeat(31)+'AA'},
    {TURNSTILE_SECRET_KEY:'replace-with-test-or-preview-secret'},
    {TURNSTILE_SITE_KEY:vars.TURNSTILE_SECRET_KEY}, {TURNSTILE_SITE_KEY:vars.POSTMARK_SERVER_TOKEN},
    {POSTMARK_STREAM:undefined}, {POSTMARK_STREAM:'  '}, {POSTMARK_STREAM:'wrong stream'},
    {POSTMARK_FROM:'bad@address'}, {POSTMARK_TO:'one@example.org,two@example.org'},
    {ALLOWED_HOSTNAMES:['preview.retreebg.org']}, {ALLOWED_HOSTNAMES:'*,preview.retreebg.org'}
  ];
  for (const change of invalid) {
    const env={...vars,...change};
    const config=await handler(new Request(origin+'/api/form-config'),env);
    assert.deepEqual(await config.json(),{enabled:false,siteKey:''},Object.keys(change)[0]);
    assert.equal((await handler(request('/api/contact',contact),env)).status,503);
    assert.equal((await handler(request('/api/tree-request',tree),env)).status,503);
  }
  assert.equal(calls.length,0);
});

test('config and submissions require an exact HTTPS origin',async()=>{
  const {handler,calls}=harness({action:'contact'});
  for (const base of ['http://preview.retreebg.org',origin+':8443',origin+'.example.org',origin+'.']) {
    const config=await handler(new Request(base+'/api/form-config'),vars);
    assert.deepEqual(await config.json(),{enabled:false,siteKey:''});
    const submit=new Request(base+'/api/contact',{
      method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify(contact)
    });
    assert.equal((await handler(submit,vars)).status,503);
  }
  for (const extra of [
    {Origin:null}, {Origin:'null'}, {Origin:'https://www.retreebg.org'},
    {Origin:origin+':8443'}, {Host:'other.example.org'},
    {'Sec-Fetch-Site':'cross-site'}, {'Sec-Fetch-Site':'same-site'}
  ]) {
    const submit=request('/api/contact',contact);
    for (const [name,value] of Object.entries(extra)) {
      if (value===null) submit.headers.delete(name);
      else submit.headers.set(name,value);
    }
    assert.equal((await handler(submit,vars)).status,403);
  }
  assert.equal(calls.length,0);
  const valid=request('/api/contact',contact);
  valid.headers.set('Sec-Fetch-Site','same-origin');
  valid.headers.set('Host','preview.retreebg.org');
  assert.equal((await handler(valid,vars)).status,200);
});

test('limiter must explicitly allow a submission before any provider sees it',async()=>{
  const {handler,calls}=harness();
  for (const result of [{success:'false'},{success:1},{},null,new Error('unavailable')]) {
    const env={...vars,FORM_RATE_LIMITER:{limit:async()=>{
      if (result instanceof Error) throw result;
      return result;
    }}};
    assert.equal((await handler(request('/api/tree-request',tree),env)).status,503);
  }
  const keys=[];
  const env={...vars,FORM_RATE_LIMITER:{limit:async({key})=>{
    keys.push(key);
    return {success:false};
  }}};
  for (const [route,payload] of [['tree-request',tree],['contact',contact]]) {
    const response=await handler(request('/api/'+route,payload),env);
    assert.equal(response.status,429);
    assert.equal(response.headers.get('Retry-After'),'60');
  }
  assert.deepEqual(keys,['192.0.2.1','192.0.2.1']);
  assert.equal(calls.length,0);
});

test('provider redirects and network failures stop without retries or leaking details',async()=>{
  for (const stage of ['verify','mail']) {
    for (const failure of [
      ()=>new Response(null,{status:307,headers:{Location:'https://other.example.org/'}}),
      ()=>new Response('invalid provider body'), ()=>{ throw new Error('provider details'); }
    ]) {
      const calls=[];
      const handler=createHandler(async (url,options)=>{
        calls.push({url,options});
        if (stage==='mail' && url.includes('siteverify')) {
          return Response.json({success:true,hostname:'preview.retreebg.org',action:'contact'});
        }
        return failure();
      });
      const response=await handler(request('/api/contact',contact),vars);
      assert.equal(response.status,stage==='verify'?503:502);
      assert.doesNotMatch(await response.text(),/provider details|provider body|other\.example\.org/);
      assert.equal(calls.length,stage==='verify'?1:2);
      for (const {options} of calls) {
        assert.ok(['manual','error'].includes(options.redirect));
        assert.ok(options.signal instanceof AbortSignal);
      }
    }
  }
});

test('acceptance needs an HTTP 200, numeric zero error and a nonblank Postmark receipt',async()=>{
  for (const [postmark,postStatus] of [
    [{ErrorCode:0,MessageID:'  '},200], [{ErrorCode:0,MessageID:3},200], [{ErrorCode:0},200],
    [{ErrorCode:'0',MessageID:'receipt'},200], [{ErrorCode:10,MessageID:'receipt'},200],
    [{ErrorCode:0,MessageID:'receipt'},202], [{ErrorCode:0,MessageID:'receipt'},500]
  ]) {
    const {handler,calls}=harness({action:'contact',postmark,postStatus});
    const response=await handler(request('/api/contact',contact),vars);
    assert.equal(response.status,502);
    assert.equal((await response.json()).ok,false);
    assert.equal(calls.length,2);
  }
  const {handler,calls}=harness({action:'contact'});
  const response=await handler(request('/api/contact',contact),{...vars,POSTMARK_STREAM:'preview-forms'});
  assert.match((await response.json()).message,/accepted/i);
  const mail=JSON.parse(calls[1].options.body);
  assert.equal(mail.From,'website@example.org');
  assert.equal(mail.To,'team@example.org');
  assert.equal(mail.ReplyTo,'jose@example.org');
  assert.equal(mail.MessageStream,'preview-forms');
  assert.equal(mail.TrackLinks,'None');
  assert.equal(mail.TrackOpens,false);
  assert.equal(mail.Cc,undefined);
  assert.equal(mail.Bcc,undefined);
  assert.doesNotMatch(mail.TextBody,/one-time-token|secret-key|mock-server-token/);
});

test('expired or contradictory Turnstile replies stop before Postmark',async()=>{
  const valid={success:true,hostname:'preview.retreebg.org',action:'contact'};
  for (const [verification,status,expected] of [
    [{success:false,'error-codes':['timeout-or-duplicate']},200,400],
    [{...valid,'error-codes':['invalid-input-response']},200,400],
    [{...valid,success:'true'},200,400],
    [valid,202,503], [valid,500,503]
  ]) {
    const calls=[];
    const handler=createHandler(async (url,options)=>{
      calls.push({url,options});
      return Response.json(verification,{status});
    });
    const response=await handler(request('/api/contact',contact),vars);
    assert.equal(response.status,expected);
    assert.equal(calls.length,1);
    assert.equal(calls[0].url,'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    assert.deepEqual(JSON.parse(calls[0].options.body),{
      secret:'secret-key',response:'one-time-token',remoteip:'192.0.2.1'
    });
  }
});

test('sender, recipient and Reply-To require single mailboxes',async()=>{
  const {handler,calls}=harness({action:'contact'});
  for (const email of [
    'jane@example..org','jane@-example.org','jane@host.example:443','jane..doe@example.org',
    'jane@example.org\r\n','jane@example.org,other@example.org','Jane <jane@example.org>',
    'jane(comment)@example.org','a'.repeat(65)+'@example.org'
  ]) {
    assert.equal((await handler(request('/api/contact',{...contact,email}),vars)).status,400);
    for (const field of ['POSTMARK_FROM','POSTMARK_TO']) {
      const env={...vars,[field]:email};
      assert.equal((await handler(request('/api/contact',contact),env)).status,503);
    }
  }
  assert.equal(calls.length,0);
  const email="d'angelo+tree@sub-domain.example.org";
  assert.equal((await handler(request('/api/contact',{...contact,email}),vars)).status,200);
  assert.equal(JSON.parse(calls[1].options.body).ReplyTo,email);
});

test('reject malformed values before spam checks and retain legitimate multiline text',async()=>{
  const {handler,calls}=harness({action:'contact'});
  for (const change of [
    {name:'A\nTopic: Other'}, {phone:null}, {phone:'x\rtext'}, {topic:['Volunteering']},
    {website:' '}, {token:'has spaces'}, {token:'x'.repeat(2049)},
    {message:'\u0000'}, {message:'\ud800'}, {message:'\u0085'}, {message:'\u2028'},
    {cc:'other@example.org'}, {['__proto__']:{to:'other@example.org'}}
  ]) {
    const response=await handler(request('/api/contact',{...contact,...change}),vars);
    assert.equal(response.status,400);
  }
  assert.equal(calls.length,0);
  const message="Morning or afternoon?\nCan we bring <tools> & gloves?";
  const response=await handler(request('/api/contact',{...contact,message}),vars);
  assert.equal(response.status,200);
  const mail=JSON.parse(calls[1].options.body);
  assert.ok(mail.TextBody.endsWith(message));
  assert.equal(mail.HtmlBody,undefined);
});

test('require bounded UTF-8 JSON even without an advertised body size',async()=>{
  const {handler,calls}=harness({action:'contact'});
  const json=JSON.stringify({...contact,message:'🌳'.repeat(1000)});
  for (const [body,headers,status] of [
    [json,{'Content-Length':'16385'},413], [json,{'Content-Length':'invalid'},400],
    [json,{'Content-Type':'text/plain'},415], [json,{'Content-Type':'application/jsonp'},415],
    [json,{'Content-Encoding':'gzip'},415], ['{',{},400], ['null',{},400],
    [new Uint8Array([0xff]),{},400], [null,{},400]
  ]) {
    const submit=request('/api/contact',contact,{body});
    for (const [name,value] of Object.entries(headers))submit.headers.set(name,value);
    assert.equal((await handler(submit,vars)).status,status);
  }
  assert.equal(calls.length,0);
  for (const size of [16385,16384]) {
    const bytes=Buffer.from(json+' '.repeat(size-Buffer.byteLength(json)));
    const split=bytes.indexOf('🌳')+1;
    const body=new ReadableStream({start(controller){
      controller.enqueue(bytes.subarray(0,split));
      controller.enqueue(bytes.subarray(split,16384));
      if(size>16384)controller.enqueue(bytes.subarray(16384));
      controller.close();
    }});
    const submit=request('/api/contact',contact,{body,duplex:'half'});
    submit.headers.set('Content-Type','application/json; charset=UTF-8');
    assert.equal((await handler(submit,vars)).status,size===16384?200:413);
  }
  assert.equal(calls.length,2);
});

test('API responses stay private and exclude user data and provider diagnostics',async t=>{
  const logs=['log','info','warn','error','debug'].map(method=>t.mock.method(console,method,()=>{}));
  const {handler}=harness({action:'contact'});
  const refused=harness({action:'contact',postmark:{ErrorCode:10,Message:'private-provider-detail'}});
  const cases=[
    [await handler(new Request(origin+'/api/form-config'),vars),200],
    [await handler(request('/api/contact',contact),vars),200],
    [await handler(request('/api/contact',{...contact,name:''}),vars),400],
    [await handler(new Request(origin+'/api/nope'),vars),404],
    [await handler(new Request(origin+'/api/contact'),vars),405,'POST'],
    [await handler(request('/api/form-config',contact),vars),405,'GET'],
    [await refused.handler(request('/api/contact',contact),vars),502]
  ];
  for(const [response,status,allow] of cases) {
    assert.equal(response.status,status);
    const h=response.headers;
    if(allow)assert.equal(h.get('Allow'),allow);
    assert.equal(h.get('Cache-Control'),'no-store');
    assert.equal(h.get('X-Robots-Tag'),'noindex, nofollow');
    assert.equal(h.get('X-Content-Type-Options'),'nosniff');
    assert.equal(h.get('Referrer-Policy'),'no-referrer');
    assert.match(h.get('Content-Security-Policy'),/default-src 'none'/);
    assert.match(h.get('Content-Security-Policy'),/frame-ancestors 'none'/);
    assert.equal(h.has('Access-Control-Allow-Origin'),false);
    assert.doesNotMatch(await response.text(),/José|jose@|How can|example\.org|secret-key|mock-server-token|one-time-token|private-provider-detail/);
  }
  for(const log of logs)assert.equal(log.mock.callCount(),0);
});

test('tree request preserves the residence question and optional choices',async()=>{
  const {handler,calls}=harness();
  const payload={
    ...tree,cityLimits:'I don’t know',address:'123 Sample St\nBuilding 2',conditions:'Shade\nUtility lines',
    benefit:'Other',benefitOther:'Wind protection',referral:'Other',referralOther:'Neighborhood group'
  };
  const response=await handler(request('/api/tree-request',payload),vars);
  assert.equal(response.status,200);
  const {TextBody}=JSON.parse(calls[1].options.body);
  assert.match(TextBody,/Residence inside Bowling Green city limits: I don’t know/);
  assert.match(TextBody,/Other benefit: Wind protection/);
  assert.match(TextBody,/Other source: Neighborhood group/);
  const minimal={...tree,benefit:undefined,referral:undefined};
  assert.equal((await handler(request('/api/tree-request',minimal),vars)).status,200);
  assert.doesNotMatch(JSON.parse(calls[3].options.body).TextBody,/Tree benefit|Referral source/);
});

test('skip or change an optional choice without mailing a previous Other answer',async()=>{
  for (const choices of [{benefit:'',referral:''},{benefit:undefined,referral:undefined},
    {benefit:'Shade',referral:'Friend'},{benefit:'Other',referral:'Google'},{benefit:'Beauty',referral:'Other'}]){
    const {handler,calls}=harness();
    const payload={...tree,...choices,benefitOther:'prior benefit',referralOther:'prior referral'};
    assert.equal((await handler(request('/api/tree-request',payload),vars)).status,200);
    const {TextBody}=JSON.parse(calls[1].options.body);
    assert.equal(TextBody.includes('prior benefit'),choices.benefit==='Other');
    assert.equal(TextBody.includes('prior referral'),choices.referral==='Other');
  }
});

test('field errors identify the first correction without echoing input or sending mail',async()=>{
  const {handler,calls}=harness();
  for (const [route,form,field,value,instruction] of [
    ['contact',contact,'name','  ',/enter.*name/i],
    ['contact',contact,'message',' \n\t',/enter.*message/i],
    ['contact',contact,'email','a@b',/email address.*domain/i],
    ['contact',contact,'email','a..b@example.org',/email address.*name@example\.org/i],
    ['contact',contact,'message','x'.repeat(2001),/2000.*message/i],
    ['contact',contact,'topic','private-input',/choose.*topic/i],
    ['tree-request',tree,'firstName','\t',/enter.*first name/i],
    ['tree-request',tree,'address','  ',/enter.*street address/i],
    ['tree-request',tree,'email','a@b',/email address.*domain/i],
    ['tree-request',tree,'email','.example@example.org',/email address.*name@example\.org/i],
    ['tree-request',tree,'conditions','x'.repeat(2001),/2000.*planting/i],
    ['tree-request',tree,'cityLimits','private-input',/choose.*city limits/i]
  ]) {
    const response=await handler(request('/api/'+route,{...form,[field]:value}),vars);
    assert.equal(response.status,400);
    const body=await response.json();
    assert.deepEqual(body,{ok:false,field,message:body.message});
    assert.match(body.message,instruction);
    assert.doesNotMatch(body.message,/spam|private-input|a@b|a\.\.b|\.example@|xxxx|secret-key|one-time-token|mock-server-token/i);
  }
  assert.equal(calls.length,0);
});

test('invalid envelopes and provider errors never disclose fields or submitted values',async()=>{
  const {handler,calls}=harness();
  for(const change of [{'private-key':'private-input'},{website:'private-input'},{token:''}]){
    const response=await handler(request('/api/contact',{...contact,name:'',...change}),vars);
    assert.equal(response.status,400);
    assert.doesNotMatch(await response.text(),/"field"|private-key|private-input/);
  }
  const malformed=await handler(request('/api/contact',contact,{body:'{"private-key":'}),vars);
  assert.equal(malformed.status,400);
  assert.doesNotMatch(await malformed.text(),/"field"|private-key/);
  assert.equal(calls.length,0);
  for(const [options,status] of [[{verification:{success:false}},400],[{postmark:{ErrorCode:300}},502]]){
    const response=await harness(options).handler(request('/api/tree-request',tree),vars);
    assert.equal(response.status,status);
    assert.doesNotMatch(await response.text(),/"field"|Jane|one-time-token|secret-key|mock-server-token/);
  }
});
