import { readdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const base =
  process.argv[2] || 'https://waa68411-star.github.io/agentready-web/';
const paths = [
  '',
  ...readdirSync('dist', { recursive: true }).filter((path) =>
    /\.(json|js|mjs|html|jpg|css|woff2|zip)$|^(llms(-full)?|robots)\.txt$/.test(
      path,
    ),
  ),
];
async function verify(path) {
  const url = new URL(path, base);
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { Origin: 'https://caller.example' },
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
      });
      assert.equal(res.status, 200, path);
      const type = res.headers.get('content-type')?.split(';')[0];
      const bytes = Buffer.from(await res.arrayBuffer());
      const ext = path ? path.split('.').at(-1) : 'html';
      if (ext === 'json') {
        JSON.parse(bytes);
        assert.equal(type, 'application/json', path);
      }
      if (['js', 'mjs'].includes(ext))
        assert.match(type, /^(application|text)\/javascript$/, path);
      if (ext === 'html') assert.equal(type, 'text/html');
      if (ext === 'jpg') assert.equal(type, 'image/jpeg');
      if (
        [
          'agent-manifest.json',
          'links.json',
          'agentready.network.json',
          'agent-mcp.json',
          '.well-known/nsdeploy.json',
          '.well-known/nsdeploy-agent.json',
        ].includes(path)
      )
        assert.equal(res.headers.get('access-control-allow-origin'), '*', path);
      if (
        !bytes.equals(readFileSync('dist/' + (path || 'index.html'))) &&
        !['engine.zip', 'vendor.js', 'starter.json'].includes(path)
      )
        throw Error('Different bytes at ' + url.href);
      console.log(res.status, type, url.href);
      return;
    } catch (error) {
      if (attempt === 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1100));
    }
  }
}
for (let i = 0; i < paths.length; i += 6)
  await Promise.all(paths.slice(i, i + 6).map(verify));
console.log('Verified', paths.length, 'public resources.');
