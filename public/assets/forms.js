const form = document.querySelector('form[data-form]');
const status = document.querySelector('#form-status');
const button = form.querySelector('button[type="submit"]');
const challengeProblem = 'The spam check needs another try. Complete the check or use the link above.';
const uncertain = 'We could not confirm delivery. Please contact us directly before trying again.';
let widget;
let sending = false;

// Disabled controls stay out of FormData. Keep earlier text in case the visitor switches back.
if (form.dataset.form === 'tree-request') {
  function syncOtherAnswers() {
    for (const name of ['benefit', 'referral']) {
      form.elements[name + 'Other'].disabled = form.elements[name].value !== 'Other';
    }
  }
  form.addEventListener('change', syncOtherAnswers);
  form.addEventListener('reset', () => queueMicrotask(syncOtherAnswers));
  window.addEventListener('pageshow', syncOtherAnswers);
  syncOtherAnswers();
}

function show(message, isError = false, focus = false) {
  status.textContent = message;
  status.toggleAttribute('data-error', isError);
  if (focus) status.focus();
}

function loadTurnstile() {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = () => window.turnstile ? resolve(window.turnstile) : reject();
    script.onerror = reject;
    document.head.append(script);
  });
}

function pause() {
  button.disabled = true;
  if (!sending && !status.textContent) show(challengeProblem, true);
}

function resetChallenge() {
  button.disabled = true;
  try {
    window.turnstile.reset(widget);
  } catch {
    // Preserve the submission result even when the next challenge fails.
    if (!status.textContent) show(challengeProblem, true);
  }
}

async function init() {
  try {
    const response = await fetch('/api/form-config', {
      headers: {Accept: 'application/json'}, redirect: 'error', signal: AbortSignal.timeout(10000)
    });
    if (response.status !== 200) return;
    const config = await response.json();
    if (config?.enabled !== true || typeof config.siteKey !== 'string' || !config.siteKey.trim()) return;

    const turnstile = await loadTurnstile();
    widget = turnstile.render('#challenge', {
      sitekey: config.siteKey,
      action: form.dataset.form,
      appearance: 'interaction-only',
      size: 'compact',
      'response-field': false,
      callback() {
        if (sending) return;
        form.hidden = false;
        button.disabled = false;
        if (status.textContent === challengeProblem) show('');
      },
      'expired-callback': pause,
      'timeout-callback': pause,
      'error-callback': pause
    });
  } catch {
    // The static application and email links work independently of this service.
    show('The online form is unavailable. Please use the link above.', true);
  }
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (sending || form.hidden || button.disabled || widget === undefined) return;

  let token;
  try {
    token = window.turnstile.getResponse(widget);
  } catch {
    token = '';
  }
  if (typeof token !== 'string' || !token.trim()) {
    show('Nothing was sent. Wait for the spam check and try again, or use the link above.', true, true);
    resetChallenge();
    return;
  }

  const data = Object.fromEntries(new FormData(form));
  data.token = token;
  sending = true;
  button.disabled = true;
  form.inert = true;
  show('Sending your message…');
  try {
    const response = await fetch(form.action, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(25000),
      headers: {'Content-Type': 'application/json', Accept: 'application/json'},
      body: JSON.stringify(data)
    });
    const result = await response.json();
    const message = typeof result?.message === 'string' ? result.message.trim() : '';
    if (response.status === 200 && result?.ok === true && message) {
      form.reset();
      show(message, false, true);
    } else {
      show(!response.ok && result?.ok === false && message ? message : uncertain, true, true);
    }
  } catch {
    show(uncertain, true, true);
  } finally {
    form.inert = false;
    sending = false;
    resetChallenge();
  }
});

init();
