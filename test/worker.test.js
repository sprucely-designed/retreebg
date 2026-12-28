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
