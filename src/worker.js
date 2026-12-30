const MAX_BODY = 16_384;
const forms = {
  'tree-request': {
    subject: 'Re-Tree BG: new tree request',
    fields: {
      firstName: ['First name',120,true], lastName: ['Last name',120,true],
      email: ['Email',254,true], phone: ['Phone',40,true], address: ['Street address',300,true],
      cityLimits: ['Residence inside Bowling Green city limits',40,true,['Yes','No','I don’t know']],
      benefit: ['Tree benefit',60,false,['Shade','Privacy or noise barrier','Beauty','Wildlife habitat or food','Other']],
      benefitOther: ['Other benefit',200,false],
      conditions: ['Planting conditions',2000,true],
      contactPreference: ['Preferred contact',40,true,['Email','Phone call','Text']],
      referral: ['Referral source',40,false,['Facebook','Friend','Google','Other']],
      referralOther: ['Other source',200,false]
    }
  },
  contact: {
    subject: 'Re-Tree BG: website message',
    fields: {
      name: ['Name',120,true], email: ['Email',254,true], phone: ['Phone',40,false],
      topic: ['Topic',40,true,['General question','Volunteering','Donations','Tree request']],
      message: ['Message',2000,true]
    }
  }
};
const json = (body,status=200,extra={}) => Response.json(body,{status,headers:{
  'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
  'X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin',
  'Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  ...extra
}});
const error = (message,status=400,extra) => json({ok:false,message},status,extra);
const unavailable = () => error('This form is not available right now. Please use the alternate contact option on the page.',503);
const validToken = value => typeof value==='string' && /^[!-~]+$/.test(value);
// Cloudflare publishes bypass keys for test widgets. They must never enable mail.
const validTurnstileKey = key => validToken(key) && !/^[123]x0{20,}[a-z]{2}$/i.test(key)
  && key!=='replace-with-test-or-preview-secret';
function validDomain(name) {
  return name.length<=253 && name.includes('.') && name.split('.').every(
    label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)
  );
}
function validEmail(address) {
  if(typeof address!=='string' || address.length>254)return false;
  const [local,domain,...extra]=address.split('@');
  return local.length<=64 && domain!==undefined && extra.length===0 && validDomain(domain)
    && local.split('.').every(part=>/^[a-z0-9!#$%&'*+/=?^_`{|}~-]+$/i.test(part));
}
function enabled(env,url) {
  if(url.protocol!=='https:' || url.port) return false;
  if(env.FORMS_ENABLED!=='true' || typeof env.ALLOWED_HOSTNAMES!=='string') return false;
  const hosts=env.ALLOWED_HOSTNAMES.split(',').map(host=>host.trim().toLowerCase());
  return hosts.includes(url.hostname) && hosts.every(validDomain)
    && validTurnstileKey(env.TURNSTILE_SITE_KEY) && validTurnstileKey(env.TURNSTILE_SECRET_KEY)
    && env.TURNSTILE_SITE_KEY!==env.TURNSTILE_SECRET_KEY && env.TURNSTILE_SITE_KEY!==env.POSTMARK_SERVER_TOKEN
    && validToken(env.POSTMARK_SERVER_TOKEN) && env.POSTMARK_SERVER_TOKEN.toUpperCase()!=='POSTMARK_API_TEST'
    && validToken(env.POSTMARK_STREAM)
    && validEmail(env.POSTMARK_FROM) && validEmail(env.POSTMARK_TO)
    && typeof env.FORM_RATE_LIMITER?.limit==='function';
}
async function readJson(request) {
  const size=request.headers.get('Content-Length');
  if(size!==null && !/^\d+$/.test(size))throw new TypeError();
  if(Number(size)>MAX_BODY)throw new RangeError();
  if (!request.body) throw new TypeError();
  const reader=request.body.getReader();
  const chunks=[];let length=0;
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if(done) break;
      length+=value.byteLength;
      if(length>MAX_BODY) { await reader.cancel(); throw new RangeError(); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes=new Uint8Array(length);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
function validate(input,fields) {
  if(!input||typeof input!=='object'||Array.isArray(input)) return null;
  if(Object.keys(input).some(k=>!Object.hasOwn(fields,k)&&k!=='website'&&k!=='token')) return null;
  if(input.website!=='' || !validToken(input.token) || input.token.length>2048) return null;
  const result={};
  for(const [key,[label,max,required,options]] of Object.entries(fields)){
    const raw=Object.hasOwn(input,key)?input[key]:'';
    if(typeof raw!=='string')return null;
    if(raw.length>max)return {field:key,message:`Use ${max} characters or fewer for “${label}”.`};
    const value=raw.trim();
    if(options && (required || value) && !options.includes(value)){
      return {field:key,message:`Choose a listed option for “${label}”.`};
    }
    if(required && !value)return {field:key,message:`Enter your ${label.toLowerCase()}.`};
    if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029\ud800-\udfff]/u.test(raw))return null;
    if(/[\r\n\t]/.test(raw) && !['address','conditions','message'].includes(key))return null;
    if(key==='email' && !validEmail(raw)){
      const domain=raw.split('@')[1];
      const message=domain && !domain.includes('.')
        ? 'Enter an email address with a full domain, including a dot.'
        : 'Check your email address. Use a format like name@example.org.';
      return {field:key,message};
    }
    result[key]=value;
  }
  // A changed or skipped choice withdraws any previous free-text answer.
  if (result.benefit !== 'Other') delete result.benefitOther;
  if (result.referral !== 'Other') delete result.referralOther;
  return {data:result};
}
async function verify(fetcher,request,env,token,action,hostname){
  const payload={secret:env.TURNSTILE_SECRET_KEY,response:token};
  const ip=request.headers.get('CF-Connecting-IP');
  if(ip)payload.remoteip=ip;
  const verification=await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
    method:'POST',redirect:'manual',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(payload),signal:AbortSignal.timeout(8000)
  });
  if(verification.status!==200)throw Error('verification unavailable');
  const result=await verification.json();
  const errors=result['error-codes'];
  return result.success===true && result.hostname===hostname && result.action===action
    && (errors===undefined || (Array.isArray(errors) && errors.length===0));
}
async function sendMail(fetcher,env,action,schema,data){
  const text=Object.entries(schema.fields).filter(([field])=>data[field])
    .map(([field,[label]])=>label+': '+data[field]).join('\n\n');
  const response=await fetcher('https://api.postmarkapp.com/email',{
    method:'POST',redirect:'manual',
    headers:{'Content-Type':'application/json',Accept:'application/json','X-Postmark-Server-Token':env.POSTMARK_SERVER_TOKEN},
    body:JSON.stringify({From:env.POSTMARK_FROM,To:env.POSTMARK_TO,ReplyTo:data.email,Subject:schema.subject,
      TextBody:text,MessageStream:env.POSTMARK_STREAM,TrackOpens:false,TrackLinks:'None',Tag:action}),
    signal:AbortSignal.timeout(10000)
  });
  if(response.status!==200)return false;
  const result=await response.json();
  return result.ErrorCode===0 && validToken(result.MessageID);
}
export function createHandler(fetcher=globalThis.fetch) {
  return async function handle(request,env){
    const url=new URL(request.url);
    if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(request);
    const host=request.headers.get('Host');
    if(host!==null && host.toLowerCase()!==url.host)return error('Invalid request host.',403);
    if(url.pathname==='/api/form-config'){
      if(request.method!=='GET')return error('Method not allowed.',405,{Allow:'GET'});
      const ready=enabled(env,url);
      return json({enabled:ready,siteKey:ready?env.TURNSTILE_SITE_KEY:''});
    }
    const action=url.pathname.slice(5);
    if(!Object.hasOwn(forms,action))return error('Not found.',404);
    if(request.method!=='POST')return error('Method not allowed.',405,{Allow:'POST'});
    if(!enabled(env,url))return unavailable();
    const site=request.headers.get('Sec-Fetch-Site');
    if(request.headers.get('Origin')!==url.origin || (site!==null && site!=='same-origin')){
      return error('Please submit the form from this site.',403);
    }
    const mediaType=request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
    const encoding=request.headers.get('Content-Encoding')?.toLowerCase();
    if(mediaType!=='application/json' || (encoding && encoding!=='identity'))return error('Unsupported request format.',415);
    let input;
    try { input=await readJson(request); }
    catch(e){return error(e instanceof RangeError?'The request is too large.':'Invalid request.',e instanceof RangeError?413:400);}
    const schema=forms[action];
    const validation=validate(input,schema.fields);
    if(!validation)return error('Invalid request. Please try again.');
    const {data,field,message}=validation;
    if(!data)return json({ok:false,field,message},400);
    try {
      const ip=request.headers.get('CF-Connecting-IP')||'unknown';
      const {success}=await env.FORM_RATE_LIMITER.limit({key:ip});
      if(success===false)return error('Too many attempts. Please wait a minute before trying again.',429,{'Retry-After':'60'});
      if(success!==true)throw Error('Missing rate-limit decision');
      if(!await verify(fetcher,request,env,input.token,action,url.hostname))return error('The spam check expired or failed. Please try it again.');
    } catch {return error('Spam protection is temporarily unavailable. Please try again later.',503);}
    const accepted=await sendMail(fetcher,env,action,schema,data).catch(()=>false);
    if(!accepted)return error('We could not confirm delivery. Please contact us directly before trying again.',502);
    const item=action==='tree-request'?'tree request':'message';
    return json({ok:true,message:'The email service accepted your '+item+' for delivery.'});
  };
}
export default {fetch:createHandler()};
