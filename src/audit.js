import { ManifestRules } from './rules/manifest_rules.mjs';
import { NetworkRules } from './rules/network_rules.mjs';
import { Criteria } from './rules/criteria.mjs';
import { SecretScan } from './rules/secret_scan.mjs';
import { parseHocon } from './runtime/hocon.js';
import { geo } from './geo.js';

const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const order = ['info', 'pass', 'review', 'warn', 'fail'];
export const stringify = (v) => JSON.stringify(v, null, 2);
export function paste(text) {
  const source = text.trim();
  if (!source || source.length > 1500000)
    throw Error('Paste between 1 and 1,500,000 characters.');
  if (source.startsWith('<')) return { html: source };
  let doc;
  try {
    doc = JSON.parse(source);
  } catch {
    throw Error('Invalid JSON. Paste a manifest, a resolved network, or HTML.');
  }
  if (!object(doc)) throw Error('Expected a JSON object.');
  if (Object.hasOwn(doc, 'manifest'))
    return doc.files || doc.graphs || doc.links || doc.html
      ? {
          manifest: doc.manifest,
          graphs: doc.graphs,
          links: doc.links,
          html: doc.html,
          files: doc.files,
        }
      : { manifest: doc.manifest };
  if (Object.hasOwn(doc, 'tools')) return { graph: doc };
  return { manifest: doc };
}
export function score(rows) {
  const checked = rows.filter((r) =>
    ['pass', 'warn', 'fail'].includes(r.status),
  );
  return checked.length
    ? Math.round(
        (100 * checked.filter((r) => r.status === 'pass').length) /
          checked.length,
      )
    : null;
}
function parse(raw, hocon = false) {
  if (object(raw)) return raw;
  if (typeof raw !== 'string') return null;
  try {
    const value = hocon ? parseHocon(raw) : JSON.parse(raw);
    return object(value) ? value : null;
  } catch {
    return null;
  }
}
export function audit(data) {
  const rows = new Map();
  const add = (code, status, title, message, section = '') => {
    const current = rows.get(code) ?? {
      code,
      title,
      section,
      status: 'info',
      messages: [],
      group: code[0] === 'G' ? 'geo' : 'spec',
    };
    if (order.indexOf(status) > order.indexOf(current.status))
      current.status = status;
    if (current.messages.length < 12)
      current.messages.push(
        SecretScan.maskText(String(message).slice(0, 1000)),
      );
    rows.set(code, current);
  };
  const report = {
    add(id, status, message) {
      const { code, title, spec } = Criteria.find(id);
      add(code, status, title, message, spec);
    },
  };
  const base = data.base || 'https://example.org/';
  let entries = [],
    manifest = parse(data.manifest),
    links = parse(data.links);
  if (data.base) {
    report.add(
      'site.https',
      base.startsWith('https:') ? 'pass' : 'warn',
      'Site base ' + base,
    );
    report.add(
      'site.url',
      manifest ? 'pass' : data.manifest === undefined ? 'review' : 'fail',
      manifest
        ? 'Found the manifest in the site folder.'
        : 'Manifest could not be read at this base.',
    );
  }
  if ('manifest' in data) {
    report.add(
      'manifest.read',
      manifest ? 'pass' : data.manifest === undefined ? 'review' : 'fail',
      manifest
        ? 'Parsed a manifest object.'
        : data.manifest === undefined
          ? 'Request blocked, timed out or exceeded the size limit.'
          : 'Publish a valid agent-manifest.json object at the site base.',
    );
    if (manifest) {
      entries = ManifestRules.networks(manifest, report);
      if (manifest.networks?.length > 20)
        report.add(
          'manifest.networks',
          'fail',
          'The official checker allows at most 20 networks.',
        );
      ManifestRules.router(manifest, report);
      ManifestRules.peerPolicy(manifest, report);
      if (data.cors)
        report.add(
          'manifest.cors',
          data.cors,
          'Manifest access from this browser. Verify all caller origins with check_site.mjs.',
        );
      if (
        manifest.peer_policy?.mode === 'open' ||
        manifest.allowed_peers?.length ||
        manifest.coded_tools
      )
        add(
          'X2',
          'review',
          'Consent boundary',
          'Verify pre-contact approval, origin controls, caller-owned routing and isolation in a running browser.',
        );
      else if (
        manifest.peer_policy?.mode === 'closed' &&
        Array.isArray(manifest.allowed_peers)
      )
        add(
          'X2',
          'pass',
          'Consent boundary',
          'Closed peer policy with no declared remote origins. Inspect any link bindings separately.',
        );
    }
  }
  if ('links' in data)
    report.add(
      'links.read',
      data.links === undefined
        ? 'review'
        : links && links.version === 1 && object(links.networks)
          ? 'pass'
          : 'warn',
      links && links.version === 1 && object(links.networks)
        ? 'Version 1 network link map.'
        : 'Check links.json and its networks map. The reference runtime ignores unavailable maps.',
    );
  if ('manifest' in data || data.graph) {
    const found = SecretScan.scan(
      JSON.stringify([data.manifest, data.links, data.graphs, data.graph]),
    );
    report.add(
      'files.secrets',
      found.length ? 'fail' : 'pass',
      found.length
        ? 'Possible provider credential in public data. Remove and rotate it.'
        : 'No recognized key patterns in supplied agent files.',
    );
  }
  if (data.graph)
    entries = [{ name: 'standalone', front_man: data.graph.tools?.[0]?.name }];
  for (const entry of entries.slice(0, 20)) {
    const raw = data.graph || data.graphs?.[entry.name];
    const label = entries.length > 1 ? entry.name + ': ' : '';
    if (raw == null) {
      report.add(
        'network.read',
        raw === null ? 'fail' : 'review',
        label +
          (raw === null
            ? 'The declared definition is missing.'
            : 'No network evidence. Supply graphs keyed by network name or audit a readable URL.'),
      );
      continue;
    }
    if (!data.graph)
      report.add(
        'network.read',
        'pass',
        label + 'Definition supplied for ' + entry.hocon,
      );
    if (data.networkCors?.[entry.name])
      report.add(
        'network.cors',
        data.networkCors[entry.name],
        label + 'Definition access from this browser.',
      );
    const config = parse(raw, true);
    report.add(
      'network.parse',
      config ? 'pass' : 'fail',
      label +
        (config
          ? 'Parsed declarative definition.'
          : 'Expected a resolved JSON or HOCON object.'),
    );
    if (!config) continue;
    const rules = new NetworkRules(
      config,
      entry,
      {
        base: base.replace(/\/$/, ''),
        manifest: manifest || {},
        links: links?.networks?.[entry.name] || {},
      },
      report,
      label,
    );
    try {
      rules.check();
    } catch {
      add(
        'X3',
        'fail',
        'Runtime contract',
        'Unsupported structure. Inspect agent tools, schemas and references.',
      );
    }
    if (data.graph) rows.delete('N6');
    if (Array.isArray(config.tools)) {
      const invalid = config.tools.filter(
        (t) =>
          !t?.class &&
          !t?.toolbox &&
          (!t?.instructions ||
            t?.function?.parameters?.type !== 'object' ||
            !Array.isArray(t.tools)),
      );
      add(
        'X4',
        invalid.length ? 'warn' : 'pass',
        'Callable agent schemas',
        invalid.length
          ? 'Declare instructions, an object input schema and tools for each agent.'
          : 'Each model agent declares instructions, object parameters and a tools list.',
      );
    }
  }
  geo({ ...data, base }, add);
  const checks = [...rows.values()].sort(
    (a, b) => order.indexOf(b.status) - order.indexOf(a.status),
  );
  const spec = checks.filter((r) => r.group === 'spec'),
    discovery = checks.filter((r) => r.group === 'geo');
  return {
    checks,
    spec: score(spec),
    geo: score(discovery),
    total: score(checks),
    partial:
      !!data.graph || !data.base || checks.some((r) => r.status === 'review'),
    count: checks.filter((r) => r.status === 'pass').length,
  };
}
