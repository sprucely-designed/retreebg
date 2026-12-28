const MAX_BODY = 16_384;
const forms = {
  'tree-request': {
    subject: 'Re-Tree BG: new tree request',
    fields: {
      firstName: ['First name',120,true], lastName: ['Last name',120,true],
      email: ['Email',254,true], phone: ['Phone',40,true], address: ['Street address',300,true],
      cityLimits: ['Inside city limits',40,true,['Yes','No','I don’t know']],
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
const emailPattern = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/u;
const json = (body,status=200,extra={}) => Response.json(body,{status,headers:{
  'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...extra
}});
const error = (message,status=400,extra) => json({ok:false,message},status,extra);
const unavailable = () => error('This form is not available right now. Please use the alternate contact option on the page.',503);
const validEmail = s => typeof s==='string' && s.length<=254 && emailPattern.test(s) && !/[\u0000-\u001f\u007f]/u.test(s);
const allowedHosts = env => (env.ALLOWED_HOSTNAMES || '').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
function enabled(env,hostname) {
  return env.FORMS_ENABLED==='true' && Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY && env.POSTMARK_SERVER_TOKEN)
    && env.POSTMARK_SERVER_TOKEN!=='POSTMARK_API_TEST'
    && validEmail(env.POSTMARK_FROM) && validEmail(env.POSTMARK_TO)
    && allowedHosts(env).includes(hostname)
    && typeof env.FORM_RATE_LIMITER?.limit==='function';
}
async function readJson(request) {
  if (Number(request.headers.get('Content-Length'))>MAX_BODY) throw new RangeError();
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
  if(typeof input.website!=='string'||input.website.trim()||typeof input.token!=='string'||!input.token.trim()||input.token.length>2048) return null;
  const result={};
  for(const [key,[label,max,required,options]] of Object.entries(fields)){
    const raw=input[key]??'';
    if(typeof raw!=='string'||raw.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(raw))return null;
    const value=raw.trim();
    if((required&&!value)||(value&&options&&!options.includes(value)))return null;
    if(key==='email'&&!validEmail(value))return null;
    result[key]=value;
  }
  return result;
}
async function verify(fetcher,request,env,token,action,hostname){
  const payload={secret:env.TURNSTILE_SECRET_KEY,response:token};
  const ip=request.headers.get('CF-Connecting-IP');
  if(ip)payload.remoteip=ip;
  const verification=await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(8000)
  });
  if(!verification.ok)throw Error('verification unavailable');
  const result=await verification.json();
  return result.success===true&&result.hostname===hostname&&result.action===action;
}
async function sendMail(fetcher,env,action,schema,data){
  const text=Object.entries(schema.fields).filter(([field])=>data[field])
    .map(([field,[label]])=>label+': '+data[field]).join('\n\n');
  const response=await fetcher('https://api.postmarkapp.com/email',{
    method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json','X-Postmark-Server-Token':env.POSTMARK_SERVER_TOKEN},
    body:JSON.stringify({From:env.POSTMARK_FROM,To:env.POSTMARK_TO,ReplyTo:data.email,Subject:schema.subject,
      TextBody:text,MessageStream:env.POSTMARK_STREAM||'outbound',TrackOpens:false,TrackLinks:'None',Tag:action}),
    signal:AbortSignal.timeout(10000)
  });
  const result=await response.json();
  return response.ok&&result.ErrorCode===0&&typeof result.MessageID==='string'&&result.MessageID.length>0;
}
export function createHandler(fetcher=globalThis.fetch) {
  return async function handle(request,env){
    const url=new URL(request.url);
    if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(request);
    if(url.pathname==='/api/form-config'){
      if(request.method!=='GET')return error('Method not allowed.',405,{Allow:'GET'});
      const ready=enabled(env,url.hostname);
      return json({enabled:ready,siteKey:ready?env.TURNSTILE_SITE_KEY:''});
    }
    const action=url.pathname.slice(5);
    if(!Object.hasOwn(forms,action))return error('Not found.',404);
    if(request.method!=='POST')return error('Method not allowed.',405,{Allow:'POST'});
    if(!enabled(env,url.hostname))return unavailable();
    if(request.headers.get('Origin')!==url.origin || request.headers.get('Sec-Fetch-Site')==='cross-site')return error('Please submit the form from this site.',403);
    if(request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json')return error('Unsupported request format.',415);
    let input;
    try { input=await readJson(request); }
    catch(e){return error(e instanceof RangeError?'The request is too large.':'Invalid request.',e instanceof RangeError?413:400);}
    const schema=forms[action];
    const data=validate(input,schema.fields);
    if(!data)return error('Check the required fields and complete the spam check, then try again.');
    try {
      const ip=request.headers.get('CF-Connecting-IP')||'unknown';
      const {success}=await env.FORM_RATE_LIMITER.limit({key:ip});
      if(!success)return error('Too many attempts. Please wait a minute before trying again.',429,{'Retry-After':'60'});
      if(!await verify(fetcher,request,env,input.token,action,url.hostname))return error('The spam check expired or failed. Please try it again.');
    } catch {return error('Spam protection is temporarily unavailable. Please try again later.',503);}
    try {
      if(!await sendMail(fetcher,env,action,schema,data))return error('We could not confirm delivery. Please contact us directly instead of submitting repeatedly.',502);
    } catch {return error('We could not confirm delivery. Please contact us directly instead of submitting repeatedly.',502);}
    return json({ok:true,message:action==='tree-request'?'Your tree request was submitted. A volunteer will contact you about the next steps.':'Your message was submitted. Thank you for getting in touch.'});
  };
}
export default {fetch:createHandler()};
