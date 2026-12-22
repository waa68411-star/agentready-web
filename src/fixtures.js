export function fixture(broken = false) {
  const name = 'store';
  const manifest = {
    networks: [
      {
        name,
        front_man: broken ? 'cashier' : 'guide',
        hocon: './store.network.json',
      },
    ],
    llm_router: {
      base_url: broken ? '' : 'https://api.openai.com/v1',
      mock: false,
      byok_router: broken ? '' : 'https://api.openai.com/v1',
    },
    allowed_peers: [],
    peer_policy: { mode: 'closed' },
    actions: {
      version: 1,
      agentTools: ['inventory'],
      module: './site-actions.js',
    },
  };
  const agent = (name, tools) => ({
    name,
    tools,
    instructions: 'Read stock from the inventory tool.',
    function: {
      description: 'Find products',
      parameters: {
        type: 'object',
        properties: { request: { type: 'string' } },
        required: ['request'],
      },
    },
  });
  const network = {
    metadata: { description: 'Outdoor supplies' },
    llm_config: { model_name: 'gpt-4.1-mini' },
    tools: [
      agent('guide', [broken ? 'missing' : 'stock']),
      agent('stock', ['website_inventory']),
      { name: 'website_inventory', toolbox: 'website_inventory' },
    ],
  };
  if (broken) network.tools[0].allow = { to_downstream: { sly_data: true } };
  return {
    base: broken ? 'https://broken.example/' : 'https://outfitters.example/',
    manifest,
    graphs: { store: network },
    links: broken ? null : { version: 1, networks: { store: {} } },
    files: {
      'llms.txt': broken
        ? null
        : '# Field Supply\n\n- [Packs](https://outfitters.example/packs)',
      'llms-full.txt': null,
      'robots.txt': broken
        ? 'User-agent: *\nDisallow: /'
        : 'User-agent: GPTBot\nDisallow: /\nUser-agent: *\nAllow: /',
    },
    html: broken
      ? '<h3>Shop</h3><script type="application/ld+json">{bad}</script>'
      : '<title>Field Supply</title><meta name="description" content="Packs for the trail"><main><h1>Field Supply</h1><h3>Day packs</h3></main><script type="module" src="shop.js"></script><script type="application/ld+json">{"@context":"https://schema.org","@type":"Store","name":"Field Supply"}</script>',
  };
}
