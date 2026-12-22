![AgentReady Web — Open Agentic Web validator and multi-agent GEO studio](src/og-cover.jpg)

# AgentReady Web

[Launch the studio](https://waa68411-star.github.io/agentready-web/) · [Public manifest](https://waa68411-star.github.io/agentready-web/agent-manifest.json) · [Network JSON](https://waa68411-star.github.io/agentready-web/agentready.network.json) · [CI and deployment](https://github.com/waa68411-star/agentready-web/actions/workflows/pages.yml)

Find out why a browser agent cannot load your website, or why a crawler may miss its content. Inspect findings locally, copy a patch, or download a working two-agent site and run the same official checker against it.

## Try it in one minute

1. Open the studio. It reads its own published files on every visit. Select **Broken site**, filter **Needs work**, and expand N6, N8 and N11 to inspect a broken entry point, missing tool and overly broad private-data permission.
2. Choose **Storefront** for a working network with weaker discovery. Alternatively paste resolved JSON or HTML. For a complete offline bundle use the shape below, with one graph per manifest network name.
3. Set the site base in **Patch generator** and apply it. Copy a file or download **ZIP** for the generated HOCON, network, read action, official runtime, bridge, discovery metadata and a working page. Review the public page text, schema and policies before merging. The **Bundle JSON** holds the editable files without the engine. **Report** exports the findings.
4. Optionally open **Model settings**, select a tool-capable streaming model, then ask “What should I fix first?” The coordinator can consult all three specialists. The graph shows AgentReady's own agents. Select a node to see its role.

```json
{
  "manifest": {
    "networks": [{"name":"shop","front_man":"guide","hocon":"./shop.network.json"}]
  },
  "graphs": {"shop":{"tools":[]}},
  "links": {"version":1,"networks":{"shop":{}}},
  "html": "<main><h1>My shop</h1></main>",
  "files": {"robots.txt":"User-agent: *\nAllow: /","llms.txt":null,"llms-full.txt":null}
}
```

This deliberately incomplete example should surface failures. Omit unavailable evidence or supply null for missing files.

## What is checked

The [MVP 0.3 specification](https://github.com/cognizant-ai-labs/agentic-web/blob/a54a1e499ad0f8166752795cb13210b87b4eb0e9/docs/worldwide_agentic_web_mvp_spec.md) and [official checker](https://github.com/cognizant-ai-labs/agentic-web/tree/a54a1e499ad0f8166752795cb13210b87b4eb0e9/conformance) are the source of truth. The build uses the pinned upstream network builder and copies the full runtime unchanged. For local checks it adapts import paths in the upstream manifest, graph, action catalog, criteria and credential-pattern modules, with the loopback predicate extracted from PublicFetch. File collection and evidence grading run in the browser. Only the separate Stage 1 command tests the actual page and provider traffic.

- URL mode accepts a public site folder, index file or agent-manifest.json. Browser reads require CORS, have a 1.5 MB per-file cap and a 7.5 second timeout, and reject redirects. Use the final public URL. Approve the listed reads for one audit and approve other definition origins separately. No proxy, cookies or model key are used for audits.
- The worker treats pasted content as data. It never executes a target's scripts. Resource checks use the project folder for llms files, with an origin fallback, and the origin root for robots.txt. A GitHub Pages project cannot set the parent domain's robots policy. A subfolder robots.txt is a deployment sample.
- G checks are heuristics for crawler directives, Markdown guides, heading levels, metadata, a manifest link and typed JSON-LD. They cannot predict search placement. X checks cover extra implementation signals. A score is the percentage of passes among passes, failures and warnings. Reviews and information are excluded. Missing evidence marks a partial result. Live approval and router behavior require a separate browser check.
- Instant mode performs deterministic checks. Live inference uses the official Engine and direct OpenAI, Anthropic, Gemini or custom OpenAI-compatible HTTPS routes. Provider access, streaming, CORS and model availability depend on the visitor's account. Edit the default model if necessary. The key lives in page memory and clears on reload or **Forget key**. Model requests send chat and requested findings to the chosen router. Keep credentials and sensitive material out of inputs. No telemetry or remote scripts are installed.

## Call from another agent site

Use the exact logical network URL `https://waa68411-star.github.io/agentready-web/agentready` in a caller's tools and allow the origin `https://waa68411-star.github.io`. The runtime splits the final component from the folder and fetches the manifest. A direct GET of the logical name is unnecessary. Inspect [links.json](https://waa68411-star.github.io/agentready-web/links.json), [discovery metadata](https://waa68411-star.github.io/agentready-web/.well-known/nsdeploy.json) or the [browser engine](https://waa68411-star.github.io/agentready-web/runtime/engine.js).

| Agent | Read-only capability |
| --- | --- |
| coordinator | website_audit_summary returns scores and issue IDs |
| spec_validator | website_spec_findings checks network artifacts |
| geo_auditor | website_discovery_findings inspects AI discovery |
| patch_generator | website_starter_files lists and reads scaffold files |

Each website action has a registered JSON input schema. The action bridge gives other origins only public self-checks, starter files and analysis of data they supply. It cannot access the visitor's private report or key. The top graph declares a closed outbound peer policy, empty links, no hosted MCP facade and no writes. The caller selects its own model and controls consent. The runtime limits messages to 24 agent calls, 4 remote calls, one per peer, and a 90-second model budget. The graph allows 8 steps per invocation. No hosted A2A service is advertised.

## Build and verify

Use Node 22+ and Chrome. Keep the reference checkout next to this repository, or set `AGENTIC_WEB_REF` to its location. On a fresh checkout run the following commands.

```sh
git clone https://github.com/cognizant-ai-labs/agentic-web ../agentic-web-ref
git -C ../agentic-web-ref checkout a54a1e499ad0f8166752795cb13210b87b4eb0e9
npm ci
npm run build
npm test
npm run serve -- --port 4781
```

In another terminal run the browser and cross-origin tests. All model responses in these tests are intercepted locally. The generated ZIP is also extracted and checked in CI.

```sh
npm run smoke
node ../agentic-web-ref/skills/agentify-website/scripts/check_partner.mjs http://127.0.0.1:4781/agentready
node ../agentic-web-ref/conformance/check_site.mjs http://127.0.0.1:4781/ --local-site --scripted-only
npm run verify
node ../agentic-web-ref/conformance/check_site.mjs https://waa68411-star.github.io/agentready-web/ --scripted-only
```

The official scripted run skips the optional paid model request. See the upstream guide for an independent provider check. Never put provider credentials in source files. To deploy a fork, update canonical, social and documentation links and choose GitHub Actions as the Pages source. The workflow includes hidden discovery files and serves the verified dist folder.

## Reuse

The application is [MIT licensed](LICENSE). Cognizant's checker modules, generated bridge and nsDeploy runtime retain upstream Apache-2.0 licensing. The build includes license files and third-party notices for parse5, entities, fflate and locally served fonts.

For larger audits, see the [MIT GEO CLI](https://github.com/waa68411-star/llms-txt-geo-lint) and [Apify Actors](https://apify.com/baie). These are optional external links. The studio makes no automatic calls to those services.
