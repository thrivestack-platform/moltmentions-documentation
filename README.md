# MoltMentions documentation

Source of https://docs.moltmentions.dev. A static HTML site: no build step, no framework.

## Layout

| Path | What it holds |
|---|---|
| `index.html` | Overview |
| `get-started/` | Quickstart, authentication, billing and balance |
| `api/` | API reference, one page per group of routes |
| `mcp/` | MCP server: introduction, setup, use cases, prompts, tools, changelog |
| `script.js` | Sidebar, search box, theme toggle. The page tree is `DOCS_TREE` at the top |
| `styles.css`, `mcp/mcp.css`, `mcp/extra.css` | Brand tokens and components |
| `scripts/` | `check-links.js`, `build-search-index.js`, `build-sitemap.js` |
| `infra/s3-cors.json` | CORS rules applied to the bucket on deploy |

## Local preview

```bash
python3 -m http.server 8080
```

Open http://localhost:8080. The sitemap and search index are generated in CI, so they are not committed.

## Before you push

```bash
node scripts/check-links.js
```

It checks every local link and `#anchor`. A new page needs an entry in `DOCS_TREE` in `script.js`.

## Deploy

A push to `main` runs `.github/workflows/main.yml`: check links, build the search index and sitemap, sync to S3 with `--delete`, invalidate CloudFront. Pushing to `main` publishes within seconds. Pull requests run `.github/workflows/check.yml`.

Repository secrets: `PROD_AWS_ACCESS_KEY_ID`, `PROD_AWS_SECRET_ACCESS_KEY`, `PROD_AWS_S3_BUCKET_NAME`, `PROD_CLOUDFRONT_DISTRIBUTION_ID`.

## Facts that must stay true

- MCP URL: `https://mcp.moltmentions.dev/moltmentions/mcp`. API base: `https://api.thrivestack.ai/v1`.
- Do not hard-code prices. Link to https://www.moltmentions.com/pricing.
- The tools page lists the tools the server registers. Update it, and the changelog, with every release.
- Brand rules: see the MoltMentions brand guidelines (no em dashes, "MoltMentions" as one word, "$1" only as "$1 credits to start").
