import { zipSync, unzipSync, strToU8 } from './vendor.js';
import { directory } from './load.js';

export const priority = [
  'agent-manifest.json',
  'site_guide.network.json',
  'links.json',
  'llms.txt',
  'llms-full.txt',
  'structured-data.json',
  'index.html',
  'site-actions.js',
];
export function patches(starter, site) {
  const base = directory(site),
    url = base.href,
    name = base.hostname;
  const files = { ...starter };
  const schema = JSON.stringify(
    { '@context': 'https://schema.org', '@type': 'WebSite', name, url },
    null,
    2,
  ).replaceAll('<', '\\u003c');
  files['structured-data.json'] = schema;
  files['llms.txt'] = `# ${name}

> Public website and browser-based assistant.

- [Home](${url})
- [Agent networks](${url}agent-manifest.json)
- [Site guide](${url}site_guide.network.json)
`;
  files['llms-full.txt'] =
    files['llms.txt'] +
    '\n## Site guide\n\nThe coordinator delegates page questions to the reader. The reader can retrieve the public page title and description. No writes are available.\n';
  files['index.html'] = files['index.html']
    .replaceAll('SITE_HOST', name)
    .replace('SITE_SCHEMA', () => schema);
  files['README.txt'] = `Starter for ${url}
Review the title, description and public page summary before use. Replace the sample content with verified facts. Merge discovery links and JSON-LD into your own head. Keep existing robots policies at the origin root. Host the ZIP contents together over HTTPS with CORS * on the public JSON files. Include hidden .well-known files. Allow framing of bridge/. Never publish credentials. Use the OpenAI chat with your own key in a browser that supports fetch streaming. Check with Cognizant's conformance/check_site.mjs after deployment. The complete ZIP includes the official browser runtime. The runtime and generated bridge are Apache-2.0, see runtime/LICENSE.txt.`;
  return files;
}
export async function archive(files) {
  const response = await fetch(new URL('engine.zip', import.meta.url), {
    credentials: 'omit',
    redirect: 'error',
  });
  if (!response.ok) throw Error('Runtime download failed. Try again.');
  return zipSync(
    {
      ...unzipSync(new Uint8Array(await response.arrayBuffer())),
      ...Object.fromEntries(
        Object.entries(files).map(([name, body]) => [name, strToU8(body)]),
      ),
    },
    { level: 1 },
  );
}
