import { resolveUrl } from './runtime/remote.js';

export function endpoint(value) {
  const url = new URL(value);
  if (
    url.protocol !== 'https:' &&
    !(
      url.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    )
  )
    throw Error('Use HTTPS or a loopback development URL.');
  if (url.username || url.password || url.search || url.hash)
    throw Error('Use a public URL without credentials, query or fragment.');
  return url;
}
export function directory(value) {
  const url = endpoint(value);
  if (/\/(?:agent-manifest\.json|[^/]+\.html?)$/i.test(url.pathname))
    return new URL('.', url);
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url;
}
export async function read(url) {
  try {
    const response = await fetch(url, {
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: AbortSignal.timeout(7500),
    });
    if (!response.ok)
      return { body: [404, 410].includes(response.status) ? null : undefined };
    const reader = response.body.getReader(),
      decoder = new TextDecoder();
    let body = '',
      size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if ((size += value.length) > 1500000) {
        await reader.cancel();
        return {};
      }
      body += decoder.decode(value, { stream: true });
    }
    const cors =
      response.type === 'cors' ||
      response.headers.get('Access-Control-Allow-Origin') === '*'
        ? 'pass'
        : 'review';
    return { body: body + decoder.decode(), cors };
  } catch {
    return {};
  }
}
export async function collect(
  value,
  approve = () => false,
  origin = location.origin,
) {
  const base = directory(value);
  if (
    base.origin !== origin &&
    !approve(
      'Allow a one-time audit of ' +
        base.origin +
        '? This permits public page, manifest, network, links, robots and llms file reads from this origin for this audit. No credentials or redirects.',
    )
  )
    throw Error('Audit cancelled before external contact.');
  const paths = [
    '',
    'agent-manifest.json',
    'links.json',
    '/robots.txt',
    'llms.txt',
    'llms-full.txt',
  ];
  const [page, m, l, robots, brief, full] = await Promise.all(
    paths.map((p) => read(new URL(p, base))),
  );
  if ([page, m, l, brief, full].every((x) => x.body === undefined))
    throw Error(
      'Site unreachable. Check the final HTTPS address, redirects and CORS, or paste the source instead.',
    );
  const data = {
    base: base.href,
    manifest: m.body,
    links: l.body,
    html: page.body,
    graphs: Object.create(null),
    networkCors: Object.create(null),
    cors: m.cors,
    files: { 'robots.txt': robots.body },
    locations: {},
  };
  for (const [key, local] of [
    ['llms.txt', brief],
    ['llms-full.txt', full],
  ]) {
    let file = local,
      folder = base;
    if (!file.body && base.pathname !== '/') {
      folder = new URL('/', base);
      file = await read(new URL(key, folder));
    }
    data.files[key] = file.body;
    data.locations[key] = folder.pathname + key;
  }
  let entries;
  try {
    entries = JSON.parse(m.body)?.networks;
  } catch {}
  if (Array.isArray(entries)) {
    const jobs = [];
    for (const entry of entries.slice(0, 20)) {
      if (typeof entry?.hocon !== 'string' || typeof entry?.name !== 'string')
        continue;
      let url;
      try {
        url = endpoint(resolveUrl(base.href, entry.hocon));
      } catch {
        data.graphs[entry.name] = null;
        continue;
      }
      if (
        url.origin !== base.origin &&
        !approve(
          'Allow a single public GET of this external network definition? ' +
            url.href,
        )
      )
        continue;
      jobs.push(async () => {
        const result = await read(url);
        data.graphs[entry.name] = result.body;
        data.networkCors[entry.name] = result.cors;
      });
    }
    for (let i = 0; i < jobs.length; i += 4)
      await Promise.all(jobs.slice(i, i + 4).map((job) => job()));
  }
  return data;
}
