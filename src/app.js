import { collect, directory } from './load.js';
import { check } from './check.js';
import { state } from './site-actions.js';
import { patches, archive, priority } from './patches.js';
import { fixture } from './fixtures.js';
import { icon } from './icons.js';
import { reset, chatting } from './chat.js';

const $ = (id) => document.getElementById(id);
const all = (selector) => [...document.querySelectorAll(selector)];
const base = new URL('.', location.href);
const template = fetch(new URL('starter.json', base)).then((r) => r.json());
const title = {
  self: 'Live · AgentReady',
  store: 'Storefront fixture',
  broken: 'Broken fixture',
  paste: 'Pasted source',
};
let filter = 'all',
  timer,
  generation = 0;
function toast(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => ($('toast').hidden = true), 3200);
}
function active(key, value) {
  all('[data-' + key + ']').forEach((b) =>
    b.setAttribute('aria-pressed', String(b.dataset[key] === value)),
  );
}
function mode(isPaste) {
  $('urlMode').setAttribute('aria-pressed', String(!isPaste));
  $('pasteMode').setAttribute('aria-pressed', String(isPaste));
  $('url').hidden = isPaste;
  $('url').required = !isPaste;
  $('source').hidden = $('hint').hidden = !isPaste;
  $('source').required = isPaste;
}
$('pasteMode').onclick = () => {
  mode(true);
  $('source').focus();
};
$('urlMode').onclick = () => {
  mode(false);
  $('url').select();
};
function el(tag, text = '', cls = '') {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}
const details = {
  coordinator: 'Routes questions to the specialists and summarizes findings.',
  spec_validator: 'Checks graph structure, tools, routing and privacy rules.',
  geo_auditor: 'Reads discovery files, page semantics and crawler policy.',
  patch_generator: 'Builds a portable site with a read-only page action.',
};
for (const button of all('[data-agent]'))
  button.onclick = () => {
    const id = button.dataset.agent;
    active('agent', id);
    $('detail').replaceChildren(icon('info'), details[id]);
  };
all('[data-agent]')[0].click();
function findings() {
  active('filter', filter);
  $('rows').replaceChildren();
  if (!state.report) return;
  const selected = state.report.checks.filter(
    (r) =>
      filter === 'all' ||
      filter === r.group ||
      (filter === 'issues' && !['pass', 'info'].includes(r.status)),
  );
  for (const r of selected) {
    const row = el('details'),
      summary = el('summary');
    const mark = icon(r.status);
    mark.className = r.status;
    summary.setAttribute('aria-label', r.status + ' ' + r.code + ' ' + r.title);
    summary.append(mark, el('span', r.code, 'checkId'), r.title);
    row.append(
      summary,
      el('p', r.status.toUpperCase() + '  ' + r.section),
      ...r.messages.map((msg) => el('p', msg)),
    );
    $('rows').append(row);
  }
  if (!selected.length)
    $('rows').append(el('p', 'No matching findings for this input.'));
  $('rows').scrollTop = 0;
}
for (const button of all('[data-filter]'))
  button.onclick = () => {
    filter = button.dataset.filter;
    findings();
  };
function report(data, name) {
  $('targetName').textContent = name;
  $('total').textContent = data.total ?? '–';
  $('arc').setAttribute('stroke-dasharray', (data.total ?? 0) + ' 100');
  $('arc').setAttribute(
    'class',
    data.total < 55 ? 'poor' : data.total < 85 ? 'fair' : '',
  );
  for (const key of ['spec', 'geo']) {
    $(key).value = data[key] ?? 0;
    $(key + 'Num').textContent = data[key] === null ? 'N/A' : data[key] + '%';
  }
  $('summary').replaceChildren();
  for (const [kind, label] of Object.entries({
    pass: 'passed',
    warn: 'warnings',
    fail: 'failed',
    review: 'review',
  })) {
    const n = data.checks.filter((r) => r.status === kind).length;
    if (n || kind === 'pass') {
      const item = el('span', '', kind);
      item.append(
        icon(kind),
        n + ' ' + (kind === 'warn' && n === 1 ? 'warning' : label),
      );
      $('summary').append(item);
    }
  }
  if (data.partial) $('summary').append(el('span', 'Partial'));
  filter = 'all';
  findings();
  $('file').replaceChildren(
    ...[...new Set([...priority, ...Object.keys(state.files)])].map(
      (name) => new Option(name, name),
    ),
  );
  $('file').onchange();
}
async function run(id) {
  if (chatting()) {
    toast('Finish the agent turn before switching audits.');
    return;
  }
  const request = ++generation;
  $('error').hidden = true;
  $('run').disabled = true;
  $('run').textContent = 'Checking…';
  try {
    let input;
    if (id === 'self') {
      mode(false);
      $('url').value = base.href;
      input = await collect(base.href);
    } else if (id === 'store' || id === 'broken') {
      mode(false);
      input = fixture(id === 'broken');
      $('url').value = input.base;
    } else if (id === 'paste') input = $('source').value;
    else input = await collect($('url').value, (msg) => confirm(msg));
    const result = await check(input);
    const files = patches(await template, input.base || 'https://example.org/');
    if (request !== generation) return;
    reset();
    state.report = result;
    state.files = files;
    $('destination').value = input.base || 'https://example.org/';
    active('preset', id);
    report(result, title[id] || directory(input.base).hostname);
  } catch (e) {
    if (request === generation) {
      $('error').textContent =
        e.message + (state.report ? ' Previous report retained.' : '');
      $('error').hidden = false;
    }
  } finally {
    if (request === generation) {
      $('run').disabled = false;
      $('run').replaceChildren('Run audit', icon('arrow'));
    }
  }
}
$('target').onsubmit = (e) => {
  e.preventDefault();
  const preset = all('[data-preset][aria-pressed=true]')[0]?.dataset.preset;
  run(
    !$('source').hidden
      ? 'paste'
      : preset &&
          preset !== 'self' &&
          $('url').value === fixture(preset === 'broken').base
        ? preset
        : $('url').value === base.href
          ? 'self'
          : 'url',
  );
};
for (const b of all('[data-preset]')) b.onclick = () => run(b.dataset.preset);
$('retarget').onsubmit = async (e) => {
  e.preventDefault();
  try {
    const site = directory($('destination').value).href;
    state.files = patches(await template, site);
    $('destination').value = site;
    $('file').onchange();
    toast('Starter site updated locally');
  } catch (error) {
    toast(error.message);
  }
};
$('file').onchange = () => {
  $('code').textContent = state.files[$('file').value];
  $('code').scrollTop = 0;
  $('code').scrollLeft = 0;
};
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('code').textContent);
    toast('Copied ' + $('file').value);
  } catch {
    const range = document.createRange();
    range.selectNodeContents($('code'));
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    toast('Text selected. Use your copy shortcut.');
  }
};
function download(name, value, type = 'application/json') {
  const a = el('a');
  a.download = name;
  a.href = URL.createObjectURL(
    new Blob(
      [type === 'application/json' ? JSON.stringify(value, null, 2) : value],
      { type },
    ),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
$('json').onclick = () => state.files && download('starter.json', state.files);
$('export').onclick = () =>
  state.report &&
  download('agentready-report.json', {
    target: $('targetName').textContent,
    ...state.report,
  });
$('zip').onclick = async () => {
  if (!state.files) return;
  $('zip').disabled = true;
  try {
    download('site-guide.zip', await archive(state.files), 'application/zip');
  } catch (e) {
    toast(e.message);
  } finally {
    $('zip').disabled = false;
  }
};
run('self');
