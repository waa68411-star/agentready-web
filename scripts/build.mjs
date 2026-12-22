import {
  cpSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  readdirSync,
} from 'node:fs';
import { build } from 'esbuild';
import { zipSync } from 'fflate';
import { skill, root, pin } from './reference.mjs';
import { publish } from './network.mjs';

rmSync('dist', { recursive: true, force: true });
cpSync('src', 'dist', { recursive: true });
cpSync(skill + '/runtime', 'dist/runtime', { recursive: true });
mkdirSync('dist/rules');
const upstream = (name) =>
  readFileSync(root + '/conformance/' + name + '.mjs', 'utf8');
// Reuse the actual rule implementations. Only imports change. Node networking is excluded.
for (const name of [
  'manifest_rules',
  'network_rules',
  'secret_scan',
  'action_catalog',
  'criteria',
]) {
  writeFileSync(
    'dist/rules/' + name + '.mjs',
    '// AgentReady browser import paths, upstream ' +
      pin +
      '\n' +
      upstream(name).replaceAll(
        '../skills/agentify-website/runtime/',
        '../runtime/',
      ),
  );
}
const uf = upstream('public_fetch');
writeFileSync(
  'dist/rules/public_fetch.mjs',
  '// AgentReady extract from upstream PublicFetch (Apache-2.0)\nexport class PublicFetch {\n' +
    uf.match(/static LOOPBACK_HOSTS = .*?;/)[0] +
    '\n' +
    uf.match(/static isLoopback\(url\) \{[^}]*\}/)[0] +
    '\n}',
);
cpSync(root + '/LICENSE', 'dist/rules/LICENSE.txt');
cpSync('LICENSE', 'dist/LICENSE.txt');
for (const font of ['inter', 'space-grotesk'])
  cpSync(
    'node_modules/@fontsource-variable/' +
      font +
      '/files/' +
      font +
      '-latin-wght-normal.woff2',
    'dist/' + font + '.woff2',
  );
writeFileSync(
  'dist/notices.txt',
  [
    'fflate',
    'parse5',
    'entities',
    '@fontsource-variable/inter',
    '@fontsource-variable/space-grotesk',
  ]
    .map(
      (n) => n + '\n' + readFileSync('node_modules/' + n + '/LICENSE', 'utf8'),
    )
    .join('\n\n'),
);
await build({
  stdin: {
    contents:
      'export { parse } from "parse5";export {strToU8,zipSync,unzipSync} from "fflate"',
    resolveDir: process.cwd(),
  },
  bundle: true,
  format: 'esm',
  outfile: 'dist/vendor.js',
  minify: true,
});
publish('dist');
publish('dist/starter', true);
const files = (dir) =>
  Object.fromEntries(
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => {
        const path = f.parentPath + '/' + f.name;
        return [path.slice(dir.length + 1), readFileSync(path)];
      }),
  );
writeFileSync(
  'dist/starter.json',
  JSON.stringify(
    Object.fromEntries(
      Object.entries(files('dist/starter')).map(([k, v]) => [k, v.toString()]),
    ),
  ),
);
rmSync('dist/starter', { recursive: true });
writeFileSync(
  'dist/engine.zip',
  zipSync(
    Object.fromEntries(
      Object.entries(files('dist/runtime')).map(([k, v]) => [
        'runtime/' + k,
        v,
      ]),
    ),
  ),
);
writeFileSync('dist/.nojekyll', '');
