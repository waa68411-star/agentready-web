import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  AgentNetwork,
  validateNetwork,
  filterSlyData,
} from '../dist/runtime/kernel.js';
import {
  Engine,
  manifestAllowsPeer,
  selectPeerRouter,
} from '../dist/runtime/engine.js';
import { RemoteRegistry } from '../dist/runtime/remote.js';
import {
  consumeRemoteBudget,
  consumeAgentBudget,
} from '../dist/runtime/runner.js';
import { SecretScan } from '../dist/rules/secret_scan.mjs';
import { ActionRegistry } from '../dist/runtime/actions.js';
import { mount, state } from '../dist/site-actions.js';
import { patches, priority } from '../dist/patches.js';
import { unzipSync } from 'fflate';
import { fixture } from '../dist/fixtures.js';
import { audit } from '../dist/audit.js';
import { skill } from '../scripts/reference.mjs';

const text = (path) => readFileSync('dist/' + path, 'utf8');
const json = (path) => JSON.parse(text(path));
const manifest = json('agent-manifest.json'),
  config = json('agentready.network.json');
const base = 'https://example.org/project/';
const files = patches(json('starter.json'), base);
test('exposes one graph with four model agents and four distinct website reads', () => {
  const network = new AgentNetwork(config, 'agentready');
  assert.deepEqual(validateNetwork(network).errors, []);
  assert.equal(network.findFrontMan(), manifest.networks[0].front_man);
  const agents = config.tools.filter((t) => !t.toolbox);
  assert.equal(agents.length, 4);
  assert.equal(new Set(agents.map((t) => t.name)).size, 4);
  assert.deepEqual(
    agents[0].tools.filter((t) => !t.startsWith('website_')),
    agents.slice(1).map((t) => t.name),
  );
  assert.deepEqual(
    config.tools
      .filter((t) => t.toolbox)
      .map((t) => t.name)
      .sort(),
    manifest.actions.agentTools.map((n) => 'website_' + n).sort(),
  );
});
test('discovery, bridge and static MCP status are generated consistently', () => {
  assert.deepEqual(json('.well-known/nsdeploy.json'), manifest.linking);
  assert.deepEqual(json('.well-known/nsdeploy-agent.json'), manifest.agent_mcp);
  assert.deepEqual(json('agent-mcp.json'), manifest.agent_mcp);
  assert.equal(manifest.agent_mcp.available, false);
  assert.equal(
    json('bridge/agent-manifest.json').actions.module,
    './bridge-actions.js',
  );
  assert.deepEqual(json('links.json').networks.agentready, {});
});
test('vendor engine matches the pinned source byte for byte', () => {
  for (const f of readdirSync(skill + '/runtime', {
    recursive: true,
    withFileTypes: true,
  }).filter((f) => f.isFile())) {
    const path = f.parentPath + '/' + f.name;
    assert.deepEqual(
      readFileSync('dist/' + path.slice(skill.length + 1)),
      readFileSync(path),
    );
  }
});
test('public agent assets and authored JS contain no recognized secrets', () => {
  for (const file of readdirSync('dist', { recursive: true }).filter((name) =>
    /\.(html|js|json|hocon|mjs)$/.test(name),
  ))
    assert.equal(SecretScan.scan(text(file)).length, 0, file);
});
test('invalid references fail before inference', () => {
  const bad = structuredClone(config);
  bad.tools[0].tools.push('missing');
  assert.ok(validateNetwork(new AgentNetwork(bad, 'test')).errors.length);
});
test('peer does not choose inference or receive private context', () => {
  const caller = { baseUrl: 'https://caller.example/v1', mock: false };
  assert.equal(selectPeerRouter(caller).baseUrl, caller.baseUrl);
  assert.deepEqual(filterSlyData({ cart: 1 }), {});
  assert.deepEqual(filterSlyData({ cart: 1, id: 2 }, ['cart']), { cart: 1 });
});
test('unknown peers denied by top policy', () =>
  assert.equal(
    manifestAllowsPeer('https://peer.example/net', manifest),
    false,
  ));
test('exact network match has no fallback', async (t) => {
  const engine = new Engine({ originUrl: base });
  engine.top = { base };
  t.mock.method(globalThis, 'fetch', async () => Response.json(manifest));
  await assert.rejects(
    engine.resolveRemote('https://peer.example/sub/other', [], null, {
      allowed_peers: ['https://peer.example'],
    }),
    /No published network named/,
  );
});
test('reject cycles and excessive composition depth', () => {
  const reg = new RemoteRegistry({ maxDepth: 2 });
  assert.throws(
    () => reg.checkCycle([RemoteRegistry.keyOf(base, 'net')], base, 'net'),
    /cycle/,
  );
  assert.throws(() => reg.checkCycle(['a', 'b'], base, 'net'), /depth/);
});
test('enforce call counts and elapsed limits', () => {
  const ctx = {
    deadline: 10,
    peerCalls: new Map(),
    remoteCalls: 0,
    maxRemoteCalls: 2,
    maxCallsPerPeer: 1,
    agentCalls: 0,
    maxAgentCalls: 1,
  };
  assert.equal(consumeRemoteBudget(ctx, 'a', 1), null);
  assert.match(consumeRemoteBudget(ctx, 'a', 1), /already/);
  assert.equal(consumeAgentBudget(ctx, 1), null);
  assert.match(consumeAgentBudget(ctx, 2), /limit/);
  assert.match(consumeAgentBudget(ctx, 11), /deadline/);
});
test('local and bridge catalogs consist only of scoped reads', () => {
  for (const bridge of [true, false]) {
    const registry = new ActionRegistry(),
      scope = { base, network: 'agentready' };
    mount({ register: (action) => registry.register(scope, action) }, bridge);
    const list = registry.catalog(scope);
    assert.equal(list.length, 4);
    assert.ok(
      list.every(
        (a) =>
          a.effect === 'read' &&
          a.availability === (bridge ? 'bridge' : 'local-only'),
      ),
    );
  }
});
test('local reads summarize the active report and refuse unknown files', async () => {
  state.report = audit(fixture(true));
  state.files = files;
  const actions = {};
  mount({ register: (a) => (actions[a.name] = a.execute) });
  assert.ok((await actions.audit_summary({})).issues.includes('N11'));
  assert.ok(
    (await actions.spec_findings({})).findings.some((r) => r.code === 'N8'),
  );
  assert.ok(
    (await actions.discovery_findings({})).findings.every((r) =>
      r.code.startsWith('G'),
    ),
  );
  assert.equal(
    (await actions.starter_files({ file: 'constructor' })).ok,
    false,
  );
  assert.equal(
    (await actions.starter_files({ file: 'links.json' })).body,
    files['links.json'],
  );
});
test('portable starter compiles and contains correct resources', () => {
  for (const path of priority) assert.ok(files[path], path);
  const m = JSON.parse(files['agent-manifest.json']),
    doc = JSON.parse(files[m.networks[0].hocon.slice(2)]);
  assert.deepEqual(
    validateNetwork(new AgentNetwork(doc, 'site_guide')).errors,
    [],
  );
  assert.equal(JSON.parse(files['structured-data.json']).url, base);
  assert.match(files['llms.txt'], /project\/agent-manifest.json/);
  assert.ok(!files['index.html'].includes('SITE_'));
  assert.ok(unzipSync(readFileSync('dist/engine.zip'))['runtime/engine.js']);
});
