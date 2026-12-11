# MoltMentions documentation

Source of https://docs.moltmentions.dev. A static HTML site: no build step, no framework.

## Layout

| Path | What it holds |
|---|---|
| `index.html` | Overview |
| `get-started/` | Quickstart, authentication, billing and balance |
| `concepts/` | Concepts: API capabilities, ChatGPT Ads |
| `api/` | API reference, one page per group of routes |
| `mcp/` | MCP server: introduction, setup, use cases, prompts, tools, changelog |
| `script.js` | Sidebar, search box, theme toggle. The page tree is `DOCS_TREE` at the top |
| `styles.css`, `mcp/mcp.css` | Brand tokens and components |
| `scripts/build-search-index.js` | Builds `search-index.json` (generated in CI, not committed) |
| `infra/s3-cors.json` | CORS rules applied to the bucket on deploy |
| `report-template/` | The report page Claude clones to build a MoltMentions report (`moltmentions-report-template.html` for the AI Visibility Report and `moltmentions-recommendations-template.html` for the Recommended Actions Report, each one self-contained file). Not part of the site: it is excluded from the S3 sync, the clean URLs and the search index. Must match the copy in thrivestack-mcp (`prompts/report-template/`) |
| `artifacts/` | Plain files AI assistants read by link, published at their path inside `artifacts/` (`artifacts/setup/llms.txt` is https://docs.moltmentions.dev/setup/llms.txt). `setup/llms.txt` sets up MoltMentions from an assistant: keep it in step with `complete_onboarding` in thrivestack-mcp |

## Local preview

```bash
npx serve -l 8080 .
```

Open http://localhost:8080. Links have no `.html` ("/api/reference", "/api/"), so use a server that maps them, such as `npx serve` above. `python3 -m http.server` and VS Code Live Server only serve files that exist and show "Cannot GET". A new page needs an entry in `SECTIONS` in `script.js`.

## Artifacts

A file in `artifacts/` is published at its path inside the folder, with an explicit content type and a 5-minute cache: `artifacts/setup/llms.txt` is `/setup/llms.txt`. The deploy step handles `.txt`, `.md` and `.json`; add a type there before adding another kind of file. The main sync skips `artifacts/`, so the files are not also served under `/artifacts/`. Locally, `npx serve` shows them under `/artifacts/...`.

## Clean URLs

Pages are linked without `.html`, and a folder's index page is the folder (`api/index.html` is `/api/`). In the repo the files keep their names. On deploy, the workflow also stores each page under its clean key, with a `text/html` type, so the clean URL works on S3 and CloudFront without an edge rule. Write links as `reference#op-runs-start` or `../get-started/billing`, never with `.html`. Canonical and `og:url` tags use the clean form.

## Deploy

Same pipeline as docs.thrivestack.ai. A push to `main` runs `.github/workflows/main.yml`: build the search index, apply the S3 CORS rules, sync to S3 with `--delete`, invalidate CloudFront. Pushing to `main` publishes within seconds.

Repository secrets: `PROD_AWS_ACCESS_KEY_ID`, `PROD_AWS_SECRET_ACCESS_KEY`, `PROD_AWS_S3_BUCKET_NAME`. The CloudFront distribution ID is set in `.github/workflows/main.yml`.

## Facts that must stay true

- MCP URL: `https://mcp.moltmentions.dev/v1/mcp`. API base: `https://api.moltmentions.dev/v1`.
- Do not hard-code prices, except the minimum top-up and the ChatGPT Ads per-prompt price (a decided public fact, stated on the ChatGPT Ads page, the reference and the billing page only). Link to https://moltmentions.dev/pricing.
- The tools page lists the tools the server registers. Update it, and the changelog, with every release.
- Brand rules: see the MoltMentions brand guidelines (no em dashes, "MoltMentions" as one word, "$1" only as "$1 credits to start").
