import test from 'node:test';
import assert from 'node:assert/strict';
import { audit, paste, score } from '../dist/audit.js';
import { fixture } from '../dist/fixtures.js';
import { inspect, access } from '../dist/geo.js';
import { endpoint, directory, collect, read } from '../dist/load.js';

const get = (data, code) =>
  audit(data).checks.find((r) => r.code === code)?.status;
for (const [name, code, change, status = 'fail'] of [
  ['bad JSON', 'M1', (d) => (d.manifest = '{')],
  ['missing name', 'M3', (d) => delete d.manifest.networks[0].name],
  [
    'duplicate name',
    'M3',
    (d) => d.manifest.networks.push(d.manifest.networks[0]),
  ],
  ['empty networks', 'M3', (d) => (d.manifest.networks = [])],
  ['missing router', 'M4', (d) => delete d.manifest.llm_router, 'review'],
  [
    'missing policy',
    'M5',
    (d) => {
      delete d.manifest.allowed_peers;
      delete d.manifest.peer_policy;
    },
    'review',
  ],
  ['missing links', 'L1', (d) => delete d.links.version, 'warn'],
  ['absent file', 'N1', (d) => (d.graphs.store = null)],
  ['unknown file', 'N1', (d) => delete d.graphs.store, 'review'],
  ['invalid HOCON', 'N3', (d) => (d.graphs.store = '{')],
  [
    'substitution',
    'N4',
    (d) => (d.graphs.store.metadata.description = '$' + '{MODEL}'),
  ],
  ['duplicate agent', 'N5', (d) => (d.graphs.store.tools[1].name = 'guide')],
  [
    'absent front agent',
    'N6',
    (d) => (d.manifest.networks[0].front_man = 'missing'),
  ],
  [
    'missing instructions',
    'N7',
    (d) => d.graphs.store.tools.forEach((t) => delete t.instructions),
  ],
  ['unknown tool', 'N8', (d) => (d.graphs.store.tools[0].tools = ['unknown'])],
  [
    'unrestricted context',
    'N11',
    (d) => (d.graphs.store.tools[0].allow = { sly_data: true }),
  ],
  [
    'upstream wildcard',
    'N11',
    (d) =>
      (d.graphs.store.tools[1].allow = { to_upstream: { sly_data: ['*'] } }),
  ],
  [
    'missing schema',
    'X4',
    (d) => delete d.graphs.store.tools[0].function.parameters,
    'warn',
  ],
  [
    'malformed structured data',
    'G3',
    (d) => (d.html = '<script type="application/ld+json">{</script>'),
  ],
  ['no H1', 'G1', (d) => (d.html = '<h2>Section</h2>'), 'warn'],
  ['missing robots', 'G7', (d) => (d.files['robots.txt'] = null), 'warn'],
  ['CORS unknown', 'G7', (d) => delete d.files['robots.txt'], 'review'],
])
  test(name, () => {
    const data = fixture();
    change(data);
    assert.equal(get(data, code), status);
  });
test('store and broken examples exercise different rules', () => {
  const a = audit(fixture()),
    b = audit(fixture(true));
  assert.equal(a.spec, 100);
  assert.ok(a.geo < 100);
  assert.ok(a.total > b.total);
  assert.deepEqual(
    b.checks.filter((r) => r.status === 'fail').map((r) => r.code),
    ['N6', 'N8', 'N11', 'G3'],
  );
});
test('scoring excludes unavailable checks', () => {
  assert.equal(score([]), null);
  assert.equal(
    score(['pass', 'info', 'warn', 'review'].map((status) => ({ status }))),
    50,
  );
});
test('pasted HTML has no network score', () =>
  assert.equal(audit(paste('<h1>Test</h1>')).geo, 25));
test('an isolated manifest has no graph verdict', () => {
  const doc = paste(JSON.stringify(fixture().manifest));
  assert.equal(get(doc, 'N1'), 'review');
  assert.equal(get(doc, 'N6'), undefined);
  assert.equal(audit(doc).geo, null);
});
test('standalone graph never asserts the manifest front agent', () => {
  const d = paste(JSON.stringify(fixture().graphs.store));
  assert.equal(get(d, 'N5'), 'pass');
  assert.equal(get(d, 'N6'), undefined);
});
test('rejects unstructured or oversize pastes', () => {
  for (const input of ['bad', '', '[]', 'x'.repeat(1500001)])
    assert.throws(() => paste(input));
});
test('typed JSON-LD graph, language attributes and semantic outline', () => {
  const info = inspect(
    '<main><h1>Title</h1><h2 lang="en">News</h2></main><script type="application/ld+json">{"@graph":[{"@type":"WebSite"}]}</script>',
  );
  assert.deepEqual(info.schemas, ['WebSite']);
  assert.deepEqual(info.headings, [1, 2]);
});
test('robots specificity, groups, blank directives, comments and wildcard', () => {
  const rules =
    'User-agent: *\nDisallow: /\nUser-agent: GPTBot\nUser-agent: ClaudeBot\nDisallow: /archive/*/old$\nAllow: /archive/latest/old # note\nDisallow:\n';
  assert.equal(access(rules, 'GPTBot', '/archive/1/old'), false);
  assert.equal(access(rules, 'GPTBot', '/archive/1/old/notes'), true);
  assert.equal(access(rules, 'claudebot', '/archive/latest/old'), true);
  assert.equal(access(rules, 'Other'), false);
});
test('site base respects project subpaths', () => {
  for (const p of [
    'demo',
    'demo/',
    'demo/index.html',
    'demo/agent-manifest.json',
  ])
    assert.equal(
      directory('https://example.org/' + p).href,
      'https://example.org/demo/',
    );
});
test('exclude private URL components and invalid schemes', () => {
  for (const v of [
    'http://example.org',
    'https://person@example.org',
    'https://example.org/?a=1',
    'https://example.org/#id',
    'file:///page',
  ])
    assert.throws(() => endpoint(v));
});
test('denying the external audit makes zero requests', async (t) => {
  const f = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('unexpected');
  });
  await assert.rejects(
    collect('https://example.org/', () => false, 'https://caller.example'),
    /cancelled/,
  );
  assert.equal(f.mock.callCount(), 0);
});
test('public definition on another origin requires a second decision', async (t) => {
  const d = fixture(),
    requests = [],
    prompts = [];
  d.manifest.networks[0].hocon = 'https://cdn.example/graph.json';
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push(String(url));
    assert.equal(init.credentials, 'omit');
    assert.equal(init.redirect, 'error');
    return Response.json(
      String(url).endsWith('agent-manifest.json') ? d.manifest : {},
    );
  });
  const result = await collect(
    d.base,
    (message) => {
      prompts.push(message);
      return prompts.length === 1;
    },
    'https://caller.example',
  );
  assert.equal(prompts.length, 2);
  assert.equal(
    requests.some((r) => r.includes('cdn.example')),
    false,
  );
  assert.equal(get(result, 'N1'), 'review');
});
test('oversized bodies are dropped', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('x'.repeat(1500001)),
  );
  assert.equal((await read('https://example.org/')).body, undefined);
});
