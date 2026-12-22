import { parse } from './vendor.js';

// Walk a parse5 tree. No live DOM, requestable images, scripts or custom elements.
export function inspect(html) {
  const stack = [parse(html)],
    tags = [];
  while (stack.length) {
    const node = stack.pop();
    if (node.tagName)
      tags.push({
        tag: node.tagName,
        ...{
          attr: Object.fromEntries(node.attrs.map((a) => [a.name, a.value])),
          text: node.childNodes
            .map((n) => n.value || '')
            .join('')
            .trim(),
        },
      });
    for (let i = (node.childNodes?.length || 0) - 1; i >= 0; i--)
      stack.push(node.childNodes[i]);
  }
  const all = (name) => tags.filter((t) => t.tag === name);
  const headings = tags
    .filter((t) => /^h[1-6]$/.test(t.tag))
    .map((t) => +t.tag[1]);
  const schemas = [];
  let malformed = 0;
  for (const node of all('script').filter(
    (t) => t.attr.type?.toLowerCase() === 'application/ld+json',
  )) {
    try {
      const queue = [JSON.parse(node.text)];
      while (queue.length) {
        const value = queue.pop();
        if (Array.isArray(value)) {
          for (const item of value) queue.push(item);
          continue;
        }
        if (value?.['@graph']) queue.push(value['@graph']);
        if (value?.['@type']) schemas.push(String(value['@type']).slice(0, 80));
      }
    } catch {
      malformed++;
    }
  }
  return {
    title: all('title')[0]?.text || '',
    headings,
    main: all('main').length,
    schemas,
    malformed,
    description: all('meta').find((t) => t.attr.name === 'description')?.attr
      .content,
    discovery: all('link').find((t) =>
      t.attr.rel?.split(/\s+/).includes('agent-manifest'),
    )?.attr.href,
    module: all('script').some(
      (t) => t.attr.type === 'module' && (t.attr.src || t.text),
    ),
  };
}

export function access(text, bot, path = '/') {
  const groups = [];
  let group;
  for (const line of text.split(/\r?\n/)) {
    const match = line
      .split('#')[0]
      .trim()
      .match(/^(user-agent|allow|disallow)\s*:\s*(.*)$/i);
    if (!match) continue;
    const [, field, value] = match;
    if (field.toLowerCase() === 'user-agent') {
      if (!group || group.rules.length)
        groups.push((group = { agents: [], rules: [] }));
      group.agents.push(value.trim().toLowerCase());
    } else if (group)
      group.rules.push({
        pattern: value.trim(),
        allow: field.toLowerCase() === 'allow',
      });
  }
  let chosen = groups.filter((g) => g.agents.includes(bot.toLowerCase()));
  if (!chosen.length) chosen = groups.filter((g) => g.agents.includes('*'));
  let allow = true,
    longest = -1;
  for (const { pattern, allow: yes } of chosen.flatMap((g) => g.rules)) {
    if (!pattern) continue;
    const anchored = pattern.endsWith('$'),
      raw = anchored ? pattern.slice(0, -1) : pattern;
    const parts = raw.split('*');
    if (
      !path.startsWith(parts[0]) ||
      (anchored && !path.endsWith(parts.at(-1)))
    )
      continue;
    let at = 0,
      ok = true;
    for (const [i, p] of parts.entries()) {
      const pos =
        anchored && i === parts.length - 1
          ? path.length - p.length
          : path.indexOf(p, at);
      if (pos < at) {
        ok = false;
        break;
      }
      at = pos + p.length;
    }
    if (parts.length === 1 && anchored && raw !== path) ok = false;
    if (ok && (raw.length > longest || (raw.length === longest && yes))) {
      longest = raw.length;
      allow = yes;
    }
  }
  return allow;
}
export function geo(data, add) {
  if (data.base && !data.html)
    add(
      'G0',
      data.html === null ? 'fail' : 'review',
      'Public HTML',
      'No public HTML could be read at this address. Check the final site folder and CORS.',
    );
  if (typeof data.html === 'string') {
    const {
      title,
      headings,
      main,
      schemas,
      malformed,
      description,
      discovery,
      module,
    } = inspect(data.html);
    const good =
      headings[0] === 1 &&
      headings.filter((n) => n === 1).length === 1 &&
      headings.every((n, i) => !i || n <= headings[i - 1] + 1);
    add(
      'G1',
      good ? 'pass' : 'warn',
      'Heading outline',
      good
        ? 'One H1 and no skipped levels.'
        : 'Start with one H1 and follow it with H2 sections. Found ' +
            (headings.map((n) => 'H' + n).join(', ') || 'no headings') +
            '.',
    );
    add(
      'G2',
      main === 1 && title && description ? 'pass' : 'warn',
      'Semantic page structure',
      'Use one main element, a title and a meta description. Found ' +
        main +
        ' main, ' +
        (title ? 'title' : 'no title') +
        ' and ' +
        (description ? 'description.' : 'no description.'),
    );
    add(
      'G3',
      !malformed && schemas.length ? 'pass' : 'fail',
      'JSON-LD structured data',
      malformed
        ? malformed + ' invalid JSON-LD blocks. Fix the JSON syntax.'
        : schemas.length
          ? 'Detected ' + schemas.join(', ') + '.'
          : 'Add a JSON-LD block with @context and @type for this page.',
    );
    add(
      'G4',
      discovery ? 'pass' : 'warn',
      'Agent discovery link',
      discovery
        ? 'Manifest link points to ' + discovery
        : 'Add a link element with rel="agent-manifest" and href="./agent-manifest.json".',
    );
    add(
      'X1',
      module ? 'pass' : 'review',
      'Browser entry point',
      module
        ? 'A script module is present. Run check_site.mjs for live agent and consent tests.'
        : 'No module script found. Confirm that the browser runs the published network.',
    );
  }
  if (!data.files) return;
  for (const [i, key] of ['llms.txt', 'llms-full.txt'].entries()) {
    const raw = data.files[key];
    const ok =
      typeof raw === 'string' &&
      !/^\s*<(?:!doctype|html)/i.test(raw) &&
      /^# .+/m.test(raw) &&
      (i ? raw.trim().length > 100 : /\]\(https?:\/\//.test(raw));
    add(
      'G' + (5 + i),
      raw === undefined ? 'review' : ok ? 'pass' : 'warn',
      key,
      raw === undefined
        ? 'Could not verify this resource.'
        : ok
          ? 'Found a Markdown guide at ' + (data.locations?.[key] || key) + '.'
          : i
            ? 'Provide expanded, readable page content with an H1.'
            : 'Provide a Markdown H1 and absolute resource links.',
    );
  }
  const text = data.files['robots.txt'];
  const bots = [
    'GPTBot',
    'OAI-SearchBot',
    'ClaudeBot',
    'PerplexityBot',
    'Google-Extended',
  ];
  if (typeof text !== 'string' || !text || !/^\s*user-agent:/im.test(text)) {
    add(
      'G7',
      text === undefined ? 'review' : 'warn',
      'AI crawler policy',
      text === undefined
        ? 'Origin robots.txt was unreachable.'
        : 'No usable origin-level /robots.txt. Check host settings before publishing a crawler policy.',
    );
    return;
  }
  const results = bots.map((b) => [
    b,
    access(text, b, new URL(data.base).pathname),
  ]);
  add(
    'G7',
    results.every(([, yes]) => yes) ? 'pass' : 'warn',
    'AI crawler policy',
    results
      .map(([b, yes]) => b + ' ' + (yes ? 'allowed' : 'blocked'))
      .join(' · ') + '. Keep intentional exclusions.',
  );
}
