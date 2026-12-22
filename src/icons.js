const paths = {
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  up: 'M12 20V4m-6 6 6-6 6 6',
  external: 'M5 19 19 5M6 5h13v13',
  globe:
    'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2c6 6 6 14 0 20-6-6-6-14 0-20Z',
  key: 'M21 8a6 6 0 0 1-8 6l-3 3H7v3H3v-4l7-7a6 6 0 1 1 11-1Zm-5-1h.5',
  lock: 'M6 10h12a2 2 0 0 1 2 2v8H4v-8a2 2 0 0 1 2-2ZM8 10V7a4 4 0 0 1 8 0v3m-4 4v2',
  code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  pulse: 'M2 12h5l3-9 4 18 3-9h5',
  bag: 'M4 7h16l1 14H3L4 7Zm4 2V6a4 4 0 1 1 8 0v3',
  broken: 'M9 15l6-6M8 8 6 6m10 10 2 2M3 12h3m12 0h3M12 3v3m0 12v3',
  nodes:
    'M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Zm-5-2L6 6m8 4 4-4m-8 8-4 4m8-4 4 4M7 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm14 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM7 19a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm14 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  shield: 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6ZM8 12l3 3 5-6',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  copy: 'M8 8h13v13H8zM4 16H3V3h13v1',
  pass: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM7.5 12l3 3 6-6',
  warn: 'M12 3 2 21h20L12 3Zm0 6v5m0 3v.5',
  fail: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM8 8l8 8m0-8-8 8',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v6m0-10v.5',
  github:
    'M9 22v-3.7C5 19.5 5 16 3 15m14 7v-3.7c0-1-.3-1.6-.8-2.1 3-.4 5.8-1.6 5.8-6.6 0-1.4-.5-2.6-1.4-3.5.2-.7.5-1.8-.2-3.6-1.6-.3-3.6 1-4.2 1.3a14 14 0 0 0-7.9 0C7 3 5.6 2.2 4 2.5c-.6 1.6-.5 2.7-.2 3.6-.9.9-1.4 2.1-1.4 3.5 0 5 2.8 6.2 5.8 6.6-.5.5-.8 1.1-.8 2.1',
};
export function icon(name, root = document.createElement('i')) {
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[name] || paths.info}"/></svg>`;
  return root;
}
document
  .querySelectorAll('[data-icon]')
  .forEach((el) => icon(el.dataset.icon, el));
