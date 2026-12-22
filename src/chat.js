import { Engine } from './runtime/engine.js';
import { endpoint } from './load.js';
const $ = (id) => document.getElementById(id);
const providers = [
  ['https://api.openai.com/v1', 'gpt-4.1-mini'],
  ['https://api.anthropic.com/v1', 'claude-sonnet-4-6'],
  [
    'https://generativelanguage.googleapis.com/v1beta/openai',
    'models/gemini-3.8-flash',
  ],
  ['', ''],
];
let engine,
  allowed = '',
  stop;
const base = new URL('.', location.href).href;
// Keep the upstream engine untouched. Limit its authenticated calls to the visitor's exact endpoint.
const send = window.fetch.bind(window);
window.fetch = (url, options = {}) => {
  const target = new URL(url, location.href);
  if (new Headers(options.headers).has('Authorization')) {
    if (!allowed || target.href !== allowed || options.method !== 'POST')
      return Promise.reject(Error('Unexpected model destination.'));
    return send(target, {
      ...options,
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.any([options.signal, stop.signal].filter(Boolean)),
    });
  }
  // The upstream mock-router probe is not needed for explicit BYOK endpoints.
  if (
    target.origin !== location.origin &&
    target.pathname === '/agent-manifest.json' &&
    options.referrerPolicy !== 'no-referrer'
  )
    return Promise.reject(Error('Discovery disabled.'));
  return send(target, { ...options, credentials: 'omit', redirect: 'error' });
};
function preset() {
  const index = $('provider').selectedIndex;
  if ($('router').value !== providers[index][0] || index === 3)
    $('key').value = '';
  [$('router').value, $('modelName').value] = providers[index];
  $('router').readOnly = index !== 3;
}
preset();
$('provider').onchange = preset;
$('router').oninput = () => ($('key').value = '');
const dialog = $('dialog');
$('model').onclick = $('settings').onclick = () => dialog.showPopover();
$('close').onclick = () => dialog.hidePopover();
dialog.ontoggle = (event) => {
  if (event.newState === 'open') return;
  $('key').value = '';
  $('problem').textContent = '';
};
export function reset() {
  engine?.resetHistory();
  $('conversation').replaceChildren();
}
function forget() {
  stop?.abort();
  engine = null;
  allowed = '';
  reset();
  $('model').textContent = 'Set up BYOK →';
  $('settings').querySelector('span').textContent = 'Model settings';
}
$('forget').onclick = () => {
  forget();
  preset();
  dialog.hidePopover();
};
$('profile').onsubmit = (event) => {
  event.preventDefault();
  try {
    const url = endpoint($('router').value);
    const model = $('modelName').value.trim(),
      key = $('key').value.trim();
    if (!key || !model || model.includes(key) || url.href.includes(key))
      throw Error('Use separate values for the key, router and model.');
    if (url.protocol !== 'https:')
      throw Error('A live provider must use HTTPS.');
    const router = url.href.replace(/\/+$/, '');
    forget();
    stop = new AbortController();
    allowed = router + '/chat/completions';
    engine = new Engine({
      originUrl: base,
      routerOverride: router,
      byokKey: key,
      modelOverride: model,
    });
    engine.onConsent = async () => 'decline';
    $('model').textContent = url.hostname;
    $('settings').querySelector('span').textContent = 'Model settings';
    dialog.hidePopover();
    $('question').focus();
  } catch (error) {
    $('problem').textContent = error.message;
  }
};
function line(className, text) {
  const el = document.createElement('div');
  el.className = className;
  el.textContent = text;
  $('conversation').append(el);
  el.scrollIntoView({ block: 'nearest' });
  return el;
}
export const chatting = () => $('send').disabled;
$('chat').onsubmit = async (event) => {
  event.preventDefault();
  if (chatting()) return;
  if (!engine) {
    dialog.showPopover();
    return;
  }
  const text = $('question').value.trim(),
    session = engine;
  if (!text) return;
  const secret = session.byokKey;
  if (text.includes(secret)) {
    line('fail', 'Remove the provider key from your question.');
    return;
  }
  $('question').value = '';
  $('send').disabled = true;
  line('you', text);
  const path = line('trace', 'Reading the network…');
  const steps = [];
  const update = ({ detail: e }) => {
    if (e.phase === 'start' && ['tool', 'agent'].includes(e.kind)) {
      steps.push(e.agent || e.tool);
      path.textContent = steps.join(' → ');
    }
  };
  session.trace.addEventListener('event', update);
  try {
    if (!session.top?.network) await session.loadTop();
    const result = await session.runTurn(text);
    if (engine !== session) return;
    const answer =
      result.text ||
      (result.presentation
        ? JSON.stringify(result.presentation, null, 2)
        : 'No answer returned. Try a more specific question.');
    line('answer', answer.replaceAll(secret, '[redacted]'));
  } catch (error) {
    if (engine === session)
      line(
        'fail',
        'Could not complete this turn. ' +
          String(error.message).replaceAll(secret, '[redacted]').slice(0, 300) +
          ' Check provider access, model and CORS.',
      );
  } finally {
    session.trace.removeEventListener('event', update);
    session.trace.events.length = 0;
    session.trace.spans.clear();
    $('send').disabled = false;
  }
};
