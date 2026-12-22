import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

export const pin = 'a54a1e499ad0f8166752795cb13210b87b4eb0e9';
export const root = path.resolve(
  process.env.AGENTIC_WEB_REF || '../agentic-web-ref',
);
export const skill = root + '/skills/agentify-website';
if (
  !existsSync(skill) ||
  execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], {
    encoding: 'utf8',
  }).trim() !== pin
)
  throw new Error(
    'Point AGENTIC_WEB_REF at a clean cognizant-ai-labs/agentic-web checkout of ' +
      pin +
      ' (see README).',
  );
