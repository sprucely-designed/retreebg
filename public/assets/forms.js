const form=document.querySelector('form[data-form]');
const status=document.querySelector('#form-status');
const button=form.querySelector('button[type="submit"]');
let widget, ready=false, sending=false;
function show(message,isError=false,focus=false){
  status.textContent=message;
  status.toggleAttribute('data-error',isError);
  if(focus)status.focus();
}
function loadTurnstile(){
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async=true;
    script.onload=()=>window.turnstile?resolve(window.turnstile):reject();
    script.onerror=reject;
    document.head.append(script);
  });
}
async function init(){
  try {
    const response=await fetch('/api/form-config',{headers:{Accept:'application/json'}});
    const config=await response.json();
    if(!response.ok||!config.enabled) {
      show('Online sending is not configured for this version. You can use the alternate contact option below.',true);
      return;
    }
    const turnstile=await loadTurnstile();
    widget=turnstile.render('#challenge',{
      sitekey:config.siteKey,action:form.dataset.form,
      appearance:'interaction-only',size:document.querySelector('#challenge').getBoundingClientRect().width >= 300 ? 'flexible' : 'compact',
      callback:()=>{ready=true;},
      'expired-callback':()=>{ready=false;},
      'error-callback':()=>{ready=false;show('The spam check could not load. Please use the alternate option if it continues.',true);}
    });
  } catch {
    show('The online form is temporarily unavailable. Please use the alternate contact option below.',true);
  }
}
form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(sending)return;
  if(!ready||widget===undefined){show('Please complete the spam check, or use the alternate contact option below.',true,true);return;}
  const data=Object.fromEntries(new FormData(form));
  const token=window.turnstile.getResponse(widget);
  delete data['cf-turnstile-response'];
  data.token=token;
  sending=true;ready=false;button.disabled=true;
  show('Sending your message…');
  try {
    const res=await fetch(form.action,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(data)});
    const result=await res.json();
    if(res.ok&&result.ok){
      form.reset();
      show(result.message,false,true);
    }else show(result.message||'We could not confirm delivery. Please contact us directly.',true,true);
  } catch {
    show('We could not confirm delivery. Please contact us directly instead of submitting repeatedly.',true,true);
  } finally {
    sending=false;button.disabled=false;window.turnstile.reset(widget);
  }
});
init();
