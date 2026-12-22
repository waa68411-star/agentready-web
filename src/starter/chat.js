import { Engine } from './runtime/engine.js';
const send = window.fetch.bind(window);
window.fetch = (resource, init = {}) =>
  send(resource, { ...init, credentials: 'omit', redirect: 'error' });
let engine;
const output = document.querySelector('output');
document.querySelector('#settings').onsubmit = (event) => {
  event.preventDefault();
  const field = event.target.elements[0];
  engine = new Engine({
    originUrl: new URL('.', location.href).href,
    byokKey: field.value.trim(),
  });
  field.value = '';
  output.textContent = 'Ready';
};
document.querySelector('#chat').onsubmit = async (event) => {
  event.preventDefault();
  if (!engine) {
    output.textContent = 'Set an OpenAI API key first.';
    return;
  }
  const field = event.target.elements[0];
  if (field.disabled || field.value.includes(engine.byokKey)) return;
  field.disabled = true;
  try {
    output.textContent = await engine.run(field.value);
  } catch {
    output.textContent =
      'Could not run. Check your key, network and deployment.';
    engine = null;
  } finally {
    field.disabled = false;
  }
};
