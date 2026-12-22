export function mount(actions, bridge = false) {
  actions.register({
    name: 'page_summary',
    description: 'Read the published title and description.',
    effect: 'read',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    ...(bridge ? { availability: 'bridge', callerOrigins: ['*'] } : {}),
    async execute() {
      const response = await fetch(new URL('index.html', import.meta.url), {
        credentials: 'omit',
        redirect: 'error',
      });
      if (!response.ok) return { ok: false, reason: 'Page unavailable.' };
      const page = new DOMParser().parseFromString(
        await response.text(),
        'text/html',
      );
      return {
        ok: true,
        title: page.title,
        description:
          page.querySelector('meta[name=description]')?.content || '',
      };
    },
  });
}
export function registerActions(actions) {
  mount(actions);
}
