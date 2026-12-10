#!/usr/bin/env node
/**
 * Build, validate, and write search-index.json from HTML.
 * Run from repo root: node scripts/build-search-index.js
 *
 * Merges with the existing index to preserve curated keywords and stable ids.
 */

const fs = require("fs");
const path = require("path");

const REPO_ROOT = path.resolve(__dirname, "..");
const INDEX_PATH = path.join(REPO_ROOT, "search-index.json");
const INDEX_VERSION = 2;

const STOPWORDS = new Set([
    "a", "an", "the", "and", "or", "to", "for", "of", "in", "on", "at", "by", "with", "from",
    "is", "are", "was", "be", "it", "its", "this", "that", "your", "you", "we", "our", "how",
    "what", "when", "where", "why", "does", "do", "can", "will", "should", "create", "choose",
    "problem", "details", "example", "documentation", "overview", "step", "go", "moltmentions"
]);

const EXCLUDED_DIRS = new Set([".git", ".github", "node_modules", "report-template"]);

function walkHtmlFiles(dir, files = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (EXCLUDED_DIRS.has(entry.name)) continue;
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            walkHtmlFiles(fullPath, files);
        } else if (entry.name.endsWith(".html")) {
            files.push(fullPath);
        }
    }
    return files;
}

/** The public URL of a page: no .html, and a folder's index page is the folder ("api/"). The home page is "./". */
function toCleanUrl(repoPath) {
    if (repoPath === "404.html") return repoPath;
    if (repoPath === "index.html") return "./";
    if (repoPath.endsWith("/index.html")) return repoPath.slice(0, -"index.html".length);
    return repoPath.replace(/\.html$/, "");
}

/** The file that serves a public URL (the reverse of toCleanUrl). */
function toFilePath(cleanUrl) {
    if (cleanUrl === "./") return "index.html";
    if (cleanUrl.endsWith("/")) return `${cleanUrl}index.html`;
    return cleanUrl.endsWith(".html") ? cleanUrl : `${cleanUrl}.html`;
}

function toRepoPath(absPath) {
    return toCleanUrl(path.relative(REPO_ROOT, absPath).split(path.sep).join("/"));
}

function stripTags(html) {
    return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function firstMatch(content, regex) {
    const match = content.match(regex);
    return match ? match[1].trim() : "";
}

function slugifyIdPart(value) {
    return String(value ?? "")
        .replace(/[^a-zA-Z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 80);
}

function inferSection(pageUrl) {
    const page = pageUrl.split("#")[0];
    if (page === "./" || page.startsWith("get-started/")) return "Get started";
    if (page.startsWith("api/")) return "API";
    if (page === "mcp/changelog") return "Changelog";
    if (page.startsWith("mcp/")) return "MCP";
    return "Documentation";
}

function extractPageMeta(html) {
    const title =
        firstMatch(html, /<h1[^>]*class="doc-page-title"[^>]*>([\s\S]*?)<\/h1>/i) ||
        firstMatch(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i) ||
        firstMatch(html, /<title>([\s\S]*?)<\/title>/i).replace(/\s*[-|].*$/, "").trim();

    const description =
        firstMatch(html, /<p[^>]*class="doc-page-description"[^>]*>([\s\S]*?)<\/p>/i) ||
        firstMatch(html, /<meta[^>]*name="description"[^>]*content="([^"]*)"/i) ||
        title;

    return {
        title: stripTags(title),
        description: stripTags(description)
    };
}

function extractSections(html) {
    const sections = [];
    const regex =
        /<section\b[^>]*\bid=["']([^"']+)["'][^>]*\bclass=["'][^"']*\bcontent-section\b[^"']*["'][^>]*>([\s\S]*?)<\/section>/gi;

    let match;
    while ((match = regex.exec(html)) !== null) {
        const id = match[1];
        const body = match[2];
        const heading =
            firstMatch(body, /<h2[^>]*>([\s\S]*?)<\/h2>/i) ||
            firstMatch(body, /<h1[^>]*>([\s\S]*?)<\/h1>/i) ||
            id;
        sections.push({
            id,
            heading: stripTags(heading)
        });
    }
    return sections;
}

function tokenize(text) {
    return String(text ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, " ")
        .split(/\s+/)
        .filter(Boolean);
}

function expandCompoundKeywords(keywords) {
    const expanded = [...keywords];
    for (const keyword of keywords) {
        if (!keyword.includes("_")) continue;
        for (const part of keyword.split("_")) {
            if (part.length > 1) expanded.push(part);
        }
    }
    return expanded;
}

function buildKeywords(parts) {
    const raw = [];
    for (const part of parts) {
        for (const token of tokenize(part)) {
            if (STOPWORDS.has(token) || token.length < 2) continue;
            raw.push(token);
        }
    }

    const withCompounds = expandCompoundKeywords(raw);
    const unique = [];
    const seen = new Set();
    for (const keyword of withCompounds) {
        if (seen.has(keyword)) continue;
        seen.add(keyword);
        unique.push(keyword);
    }
    return unique.slice(0, 12);
}

function makeId(url, description) {
    const base = url.replace(/\.html/g, "").replace(/[#/]/g, "-");
    return `${slugifyIdPart(base)}-${slugifyIdPart(description)}`.replace(/-+/g, "-");
}

function buildEntriesFromHtml() {
    const htmlFiles = walkHtmlFiles(REPO_ROOT);
    const entries = [];
    const seenUrls = new Set();

    for (const absPath of htmlFiles.sort()) {
        const pageUrl = toRepoPath(absPath);
        const html = fs.readFileSync(absPath, "utf8");
        // Redirect stubs (the old per-bucket API pages) are not worth searching.
        if (/<meta\s+name="robots"\s+content="noindex"/i.test(html)) continue;
        const pageMeta = extractPageMeta(html);
        const sectionLabel = inferSection(pageUrl);

        if (!seenUrls.has(pageUrl)) {
            seenUrls.add(pageUrl);
            entries.push({
                id: makeId(pageUrl, pageMeta.title),
                title: pageMeta.title,
                url: pageUrl,
                section: sectionLabel,
                description: pageMeta.description,
                keywords: buildKeywords([pageUrl, pageMeta.title, pageMeta.description, sectionLabel]),
                deprecated: false
            });
        }

        for (const section of extractSections(html)) {
            const url = `${pageUrl}#${section.id}`;
            if (seenUrls.has(url)) continue;
            seenUrls.add(url);

            const isPageWrapper = section.id === path.basename(pageUrl).replace(/_/g, "-") ||
                section.heading.toLowerCase() === pageMeta.title.toLowerCase();

            entries.push({
                id: makeId(url, section.heading),
                title: pageMeta.title,
                url,
                section: sectionLabel,
                description: isPageWrapper ? pageMeta.description : section.heading,
                keywords: buildKeywords([
                    pageUrl,
                    pageMeta.title,
                    section.heading,
                    section.id,
                    sectionLabel
                ]),
                deprecated: false
            });
        }
    }

    return entries.concat(buildReferenceEntries(seenUrls));
}

/** The API reference renders in the browser, so its endpoints are read from the data file it renders. */
const REFERENCE_PAGE = "api/reference";
const REFERENCE_DATA = path.join(REPO_ROOT, "api", "reference-data.js");

function loadReferenceEndpoints() {
    if (!fs.existsSync(REFERENCE_DATA)) return [];
    const source = fs.readFileSync(REFERENCE_DATA, "utf8");
    const start = source.indexOf("{");
    const end = source.lastIndexOf("}");
    if (start < 0 || end < start) return [];
    return JSON.parse(source.slice(start, end + 1)).endpoints || [];
}

function buildReferenceEntries(seenUrls) {
    return loadReferenceEndpoints()
        .map((ep) => ({
            id: makeId(`${REFERENCE_PAGE}#${ep.id}`, ep.title),
            title: ep.title,
            url: `${REFERENCE_PAGE}#${ep.id}`,
            section: "API",
            description: `${ep.method} ${ep.path}. ${ep.description}`,
            keywords: buildKeywords([ep.route, ep.path, ep.tool, ep.resource, ep.label, ep.title]),
            deprecated: false
        }))
        .filter((entry) => !seenUrls.has(entry.url) && seenUrls.add(entry.url));
}

function anchorExists(pageUrl, hash, html) {
    if (html.includes(`id="${hash}"`) || html.includes(`id='${hash}'`)) return true;
    return pageUrl === REFERENCE_PAGE && loadReferenceEndpoints().some((ep) => ep.id === hash);
}

function loadExistingIndex() {
    if (!fs.existsSync(INDEX_PATH)) {
        return { entries: [] };
    }
    return JSON.parse(fs.readFileSync(INDEX_PATH, "utf8"));
}

function mergeEntries(generated, existingEntries) {
    const existingByUrl = new Map(existingEntries.map((entry) => [entry.url, entry]));
    const generatedUrls = new Set(generated.map((entry) => entry.url));
    const merged = [];

    for (const entry of generated) {
        const previous = existingByUrl.get(entry.url);
        if (previous) {
            merged.push({
                ...entry,
                id: previous.id || entry.id,
                section: previous.section || entry.section,
                keywords:
                    Array.isArray(previous.keywords) && previous.keywords.length > 0
                        ? previous.keywords
                        : entry.keywords,
                deprecated: previous.deprecated === true ? true : false
            });
        } else {
            merged.push(entry);
        }
    }

    for (const previous of existingEntries) {
        if (generatedUrls.has(previous.url)) continue;
        merged.push({
            ...previous,
            deprecated: true
        });
    }

    merged.sort((a, b) => a.url.localeCompare(b.url));
    return merged;
}

function validateIndex(entries) {
    const errors = [];
    const ids = new Set();
    const urls = new Set();

    for (const entry of entries) {
        if (!entry.id) errors.push(`Missing id for url ${entry.url}`);
        if (!entry.title) errors.push(`Missing title for url ${entry.url}`);
        if (!entry.url) errors.push("Entry missing url");
        if (!entry.section) errors.push(`Missing section for url ${entry.url}`);
        if (!entry.description) errors.push(`Missing description for url ${entry.url}`);
        if (!Array.isArray(entry.keywords)) errors.push(`keywords must be an array for ${entry.url}`);
        if (typeof entry.deprecated !== "boolean") errors.push(`deprecated must be boolean for ${entry.url}`);

        if (entry.id) {
            if (ids.has(entry.id)) errors.push(`Duplicate id: ${entry.id}`);
            ids.add(entry.id);
        }
        if (entry.url) {
            if (urls.has(entry.url)) errors.push(`Duplicate url: ${entry.url}`);
            urls.add(entry.url);
        }

        if (Array.isArray(entry.keywords)) {
            const keywordSet = new Set();
            for (const keyword of entry.keywords) {
                if (keywordSet.has(keyword)) {
                    errors.push(`Duplicate keyword "${keyword}" in ${entry.url}`);
                }
                keywordSet.add(keyword);
            }
        }

        const pageUrl = entry.url.split("#")[0];
        const pagePath = path.join(REPO_ROOT, toFilePath(pageUrl));
        if (!entry.deprecated && !fs.existsSync(pagePath)) {
            errors.push(`Missing HTML file for active entry: ${entry.url}`);
        }

        if (!entry.deprecated && entry.url.includes("#")) {
            const hash = entry.url.split("#")[1];
            const html = fs.readFileSync(pagePath, "utf8");
            if (!anchorExists(pageUrl, hash, html)) {
                errors.push(`Missing section anchor #${hash} in ${pageUrl}`);
            }
        }
    }

    return errors;
}

function main() {
    const existing = loadExistingIndex();
    const generated = buildEntriesFromHtml();
    const entries = mergeEntries(generated, existing.entries || []);
    const errors = validateIndex(entries);

    if (errors.length > 0) {
        console.error("search-index validation failed:\n");
        for (const error of errors) {
            console.error(`  - ${error}`);
        }
        process.exit(1);
    }

    const output = {
        version: INDEX_VERSION,
        generatedAt: new Date().toISOString(),
        source: "moltmentions-documentation",
        entries
    };

    fs.writeFileSync(INDEX_PATH, `${JSON.stringify(output, null, 2)}\n`, "utf8");

    const activeCount = entries.filter((entry) => !entry.deprecated).length;
    const deprecatedCount = entries.filter((entry) => entry.deprecated).length;
    console.log(`Wrote ${INDEX_PATH}`);
    console.log(`Entries: ${entries.length} (${activeCount} active, ${deprecatedCount} deprecated)`);
}

main();
