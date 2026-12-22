import { createServer } from 'node:http';
import { parseExternalAgent } from '../dist/runtime/kernel.js';
import { safeName } from '../dist/runtime/runner.js';
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { unzipSync } from 'fflate';

const base = process.argv[2] || 'http://127.0.0.1:4781/';
const browser = await chromium.launch({ channel: 'chrome' });
const errors = [];
const standIn = crypto.randomUUID();
mkdirSync('checks', { recursive: true });
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
};
const reply = async (route, tool, content = 'Completed successfully') => {
  const delta = tool
    ? {
        tool_calls: [
          {
            index: 0,
            id: crypto.randomUUID(),
            type: 'function',
            function: {
              name: tool,
              arguments: JSON.stringify(
                tool.startsWith('website_')
                  ? {}
                  : { request: 'Please inspect this site.' },
              ),
            },
          },
        ],
      }
    : { content };
  await route.fulfill({
    headers,
    contentType: 'text/event-stream',
    body:
      'data: ' +
      JSON.stringify({
        model: 'test',
        choices: [{ delta, finish_reason: tool ? 'tool_calls' : 'stop' }],
      }) +
      '\n\ndata: [DONE]\n\n',
  });
};
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 1020 } });
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (req) => {
    if (req.headers().authorization && !req.url().endsWith('/chat/completions'))
      errors.push('Unexpected authorization header');
  });
  p.setDefaultTimeout(14000);
  await p.goto(base);
  await p.locator('#rows details').first().waitFor();
  for (const width of [1440, 390, 320, 900]) {
    await p.setViewportSize({ width, height: width === 1440 ? 1020 : 1000 });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await p.evaluate(() => document.fonts.ready);
    if ([1440, 390].includes(width)) {
      await p.waitForTimeout(600);
      await p.screenshot({ path: 'checks/' + width + '.png' });
    }
  }
  console.log(
    'Live report',
    await p.locator('#summary').innerText(),
    await p.locator('#specNum').innerText(),
  );
  await p.setViewportSize({ width: 1400, height: 940 });
  await p.click('[data-agent=geo_auditor]');
  assert.match(await p.innerText('#detail'), /crawler/);
  await p.click('[data-preset=store]');
  await p.waitForFunction(() =>
    document.querySelector('#targetName').textContent.startsWith('Storefront'),
  );
  assert.equal(await p.innerText('#specNum'), '100%');
  await p.click('[data-preset=broken]');
  await p.locator('#rows summary[aria-label^="fail N11"]').waitFor();
  await p.click('[data-filter=issues]');
  await p.click('#rows details:first-child summary');
  await p.waitForTimeout(600);
  await p.locator('.lower').scrollIntoViewIfNeeded();
  await p.screenshot({ path: 'checks/findings.png' });
  await p.click('#pasteMode');
  await p.fill('#source', '<h1>Paste example</h1><main>Body</main>');
  await p.click('#run');
  await p.waitForFunction(
    () => document.querySelector('#specNum').textContent === 'N/A',
  );
  await p.fill('#source', '{');
  await p.click('#run');
  await p.locator('#error').waitFor();
  assert.match(await p.innerText('#error'), /Invalid JSON/);
  await p.click('[data-preset=self]');
  await p.waitForFunction(() =>
    document.querySelector('#targetName').textContent.startsWith('Live'),
  );
  await p.selectOption('#file', 'links.json');
  assert.equal(JSON.parse(await p.innerText('#code')).version, 1);
  for (const id of ['zip', 'json', 'export']) {
    const download = p.waitForEvent('download');
    await p.click('#' + id);
    const bytes = readFileSync(await (await download).path());
    if (id === 'zip') {
      const files = unzipSync(bytes);
      for (const name of [
        'index.html',
        'runtime/engine.js',
        'bridge/bridge-actions.js',
        '.well-known/nsdeploy.json',
        'site_guide.network.json',
      ])
        assert.ok(files[name], name);
      writeFileSync('checks/starter.zip', bytes);
    } else
      assert.ok(JSON.parse(bytes)[id === 'json' ? 'links.json' : 'checks']);
  }
  console.log(
    'Responsive layout, graph, fixtures, paste and all downloads passed.',
  );
  let script = [],
    calls = [];
  await p.route('**/chat/completions', async (route) => {
    const req = route.request(),
      body = req.postDataJSON();
    if (
      req.headers().authorization !== 'Bearer ' + standIn ||
      JSON.stringify(body).includes(standIn)
    )
      errors.push('Provider routing');
    calls.push({ url: req.url(), body });
    const step = script.shift();
    if (step && !body.tools?.some((t) => t.function.name === step))
      errors.push('Missing tool ' + step);
    await reply(route, step);
  });
  for (const [provider, host] of [
    'api.openai.com',
    'api.anthropic.com',
    'generativelanguage.googleapis.com',
    'router.example',
  ].entries()) {
    script =
      provider === 0
        ? [
            'spec_validator',
            'website_spec_findings',
            null,
            'geo_auditor',
            'website_discovery_findings',
            null,
            'patch_generator',
            'website_starter_files',
            null,
            null,
          ]
        : [null];
    calls = [];
    await p.click('#settings');
    await p.selectOption('#provider', { index: provider });
    if (provider === 3) {
      await p.fill('#router', 'https://router.example/v1');
      await p.fill('#modelName', 'test');
    }
    await p.fill('#key', standIn);
    await p.click('[data-agent-check=key-save]');
    await p.fill('#question', 'Review my site');
    await p.press('#question', 'Enter');
    await p
      .locator('#conversation .answer, #conversation .fail')
      .first()
      .waitFor();
    assert.match(await p.innerText('#conversation'), /Completed successfully/);
    assert.equal(script.length, 0);
    assert.ok(calls.every((r) => new URL(r.url).host === host));
    if (provider === 0) {
      assert.equal(calls.length, 10);
      for (const n of [2, 5, 8])
        assert.match(calls[n].body.messages.at(-1).content, /succeeded/);
    }
    assert.equal(
      await p.evaluate(
        (s) =>
          JSON.stringify([
            localStorage,
            sessionStorage,
            document.cookie,
            document.body.innerText,
          ]).includes(s),
        standIn,
      ),
      false,
    );
  }
  console.log(
    'Four provider routes and all three specialist tool loops passed using intercepted SSE.',
  );
  await p.click('#settings');
  await p.click('#forget');
  await p.fill('#question', 'Test');
  await p.press('#question', 'Enter');
  await p.locator('#profile').waitFor();
  await p.close();
  // An independent caller origin running the unmodified official runtime.
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end('<main>Test caller</main>');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  server.unref();
  const caller = 'http://127.0.0.1:' + server.address().port,
    peer = new URL(base).origin;
  const page = await browser.newPage();
  const peerRequests = [],
    modelRequests = [];
  page.on('console', (m) => {
    if (m.type() === 'error') console.warn(m.text().slice(0, 250));
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (req) => {
    if (new URL(req.url()).origin === peer) {
      peerRequests.push(req.url());
      if (req.headers().authorization || req.url().includes(standIn))
        errors.push('Private data reached peer');
    }
  });
  await page.route(caller + '/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.continue();
    if (path.startsWith('/runtime/'))
      return route.fulfill({
        contentType: 'text/javascript',
        path: 'dist' + path,
      });
    if (path === '/agent-manifest.json')
      return route.fulfill({
        json: {
          networks: [
            { name: 'caller', front_man: 'caller', hocon: 'caller.json' },
          ],
          llm_router: {
            base_url: 'https://router.example/v1',
            byok_router: 'https://router.example/v1',
          },
          allowed_peers: [peer],
        },
      });
    if (path === '/caller.json')
      return route.fulfill({
        json: {
          llm_config: { model_name: 'test' },
          tools: [
            {
              name: 'caller',
              instructions: 'Ask AgentReady.',
              function: { description: 'Run the public site' },
              tools: [base + 'agentready'],
            },
          ],
        },
      });
    return route.fulfill({ json: {} });
  });
  await page.route('https://router.example/**', (route) => {
    const data = route.request().postDataJSON();
    modelRequests.push(data);
    if (
      JSON.stringify(data).includes(standIn) ||
      JSON.stringify(data).includes('private-cart')
    )
      errors.push('Credential or private context in prompt');
    return reply(route, script.shift());
  });
  await page.goto(caller);
  const peerTool = safeName(
    parseExternalAgent(base + 'agentready', caller).agentName,
  );
  for (const decision of ['decline', 'allow']) {
    script =
      decision === 'allow'
        ? [peerTool, 'website_audit_summary', null, null]
        : [peerTool, null];
    const result = await page.evaluate(
      async ({ decision, standIn }) => {
        const { Engine } = await import('/runtime/engine.js');
        const engine = new Engine({
          originUrl: location.origin,
          byokKey: standIn,
        });
        let asked = 0;
        engine.onConsent = async () => {
          asked++;
          return decision;
        };
        const answer = await engine.run('Ask for a public audit.', {
          slyData: { cart: 'private-cart' },
        });
        return { answer, asked };
      },
      { decision, standIn },
    );
    assert.equal(result.asked, 1);
    if (decision === 'decline') assert.equal(peerRequests.length, 0);
    else {
      console.log('Peer requests after approval', peerRequests.length);
      assert.ok(
        peerRequests.some((r) => r.endsWith('bridge/action-bridge.html')),
      );
      assert.ok(
        modelRequests.some((r) =>
          r.messages.some(
            (m) =>
              m.role === 'tool' &&
              m.name === 'website_audit_summary' &&
              m.content.includes('succeeded') &&
              m.content.includes('spec'),
          ),
        ),
        'No successful read across the peer bridge',
      );
    }
    assert.equal(script.length, 0);
  }
  assert.deepEqual(errors, []);
  console.log(
    'Cross-origin decline, allow, exact network, inherited routing, private context and real bridge read passed.',
  );
} finally {
  await browser.close();
}
