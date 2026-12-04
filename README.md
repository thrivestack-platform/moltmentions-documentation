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
| `styles.css`, `mcp/mcp.css` | Brand tokens and components |
| `scripts/build-search-index.js` | Builds `search-index.json` (generated in CI, not committed) |
| `infra/s3-cors.json` | CORS rules applied to the bucket on deploy |

## Local preview

```bash
python3 -m http.server 8080
```

Open http://localhost:8080. A new page needs an entry in `DOCS_TREE` in `script.js`.

## Deploy

Same pipeline as docs.thrivestack.ai. A push to `main` runs `.github/workflows/main.yml`: build the search index, apply the S3 CORS rules, sync to S3 with `--delete`, invalidate CloudFront. Pushing to `main` publishes within seconds.

Repository secrets: `PROD_AWS_ACCESS_KEY_ID`, `PROD_AWS_SECRET_ACCESS_KEY`, `PROD_AWS_S3_BUCKET_NAME`. The CloudFront distribution ID is set in `.github/workflows/main.yml`.

## Facts that must stay true

- MCP URL: `https://api.app.thrivestack.ai/moltmentions/mcp`. API base: `https://api.thrivestack.ai/v1`.
- Do not hard-code prices, except the minimum top-up. Link to https://www.moltmentions.com/pricing.
- The tools page lists the tools the server registers. Update it, and the changelog, with every release.
- Brand rules: see the MoltMentions brand guidelines (no em dashes, "MoltMentions" as one word, "$1" only as "$1 credits to start").
