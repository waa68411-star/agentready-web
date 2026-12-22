import { skill } from './reference.mjs';
process.argv.splice(2, 0, 'dist');
await import(skill + '/scripts/serve_site.mjs');
