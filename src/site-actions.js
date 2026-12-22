import { check } from './check.js';
import { collect } from './load.js';
import { patches } from './patches.js';

const base = new URL('.', import.meta.url);
export const state = { report: null, files: null };
let publicResult;
async function snapshot() {
  if (!publicResult)
    publicResult = Promise.all([
      collect(base.href).then(check),
      fetch(new URL('starter.json', base), { credentials: 'omit' }).then((r) =>
        r.json(),
      ),
    ])
      .then(([report, starter]) => ({
        report,
        files: patches(starter, base.href),
      }))
      .catch((error) => {
        publicResult = null;
        throw error;
      });
  return publicResult;
}

export function mount(actions, bridge = false) {
  const source = {
    source: {
      type: 'string',
      maxLength: 12000,
      description:
        'Optional public JSON or HTML to inspect as data. Never include credentials.',
    },
  };
  const define = (name, description, properties, execute) =>
    actions.register({
      name,
      description,
      inputSchema: { type: 'object', properties, additionalProperties: false },
      effect: 'read',
      ...(bridge ? { availability: 'bridge', callerOrigins: ['*'] } : {}),
      async execute(args) {
        try {
          const current = bridge || !state.report ? await snapshot() : state;
          return await execute(current, args);
        } catch {
          return {
            ok: false,
            reason:
              'Read failed. Provide valid public source data or reopen the audit.',
          };
        }
      },
    });
  define(
    'audit_summary',
    'Read scores and issue IDs for ' +
      (bridge ? 'the public AgentReady site.' : 'the active local audit.'),
    {},
    ({ report }) => ({
      ok: true,
      spec: report.spec,
      geo: report.geo,
      partial: report.partial,
      issues: report.checks
        .filter((c) => ['fail', 'warn', 'review'].includes(c.status))
        .map((c) => c.code),
    }),
  );
  for (const group of ['spec', 'geo']) {
    define(
      group === 'spec' ? 'spec_findings' : 'discovery_findings',
      group === 'spec'
        ? 'Read Open Agentic Web checks. Optionally inspect a public JSON manifest or graph.'
        : 'Read discovery checks. Optionally inspect a public HTML page.',
      source,
      async ({ report }, { source }) => {
        const result = source ? await check(source) : report;
        return {
          ok: true,
          findings: result.checks
            .filter((c) => c.group === group)
            .slice(0, 35)
            .map(({ code, status, title, messages }) => ({
              code,
              status,
              title,
              evidence: messages[0].slice(0, 220),
            })),
        };
      },
    );
  }
  define(
    'starter_files',
    'List starter files or read one generated file. Nothing is deployed.',
    { file: { type: 'string', maxLength: 100 } },
    ({ files }, { file }) =>
      !file
        ? { ok: true, names: Object.keys(files) }
        : Object.hasOwn(files, file)
          ? { ok: true, body: files[file] }
          : { ok: false, reason: 'Unknown file.' },
  );
}
export function registerActions(actions) {
  mount(actions);
}
