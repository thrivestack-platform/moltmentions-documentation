#!/usr/bin/env node
/** Writes sitemap.xml from every .html page. Run from the repo root: node scripts/build-sitemap.js */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SITE = "https://docs.moltmentions.dev";
const SKIP = new Set([".git", ".github", "node_modules", "scripts", "infra"]);

function walk(dir, out = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (SKIP.has(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, out);
        else if (entry.name.endsWith(".html")) out.push(path.relative(ROOT, full).split(path.sep).join("/"));
    }
    return out;
}

const urls = walk(ROOT)
    .sort()
    .map((p) => (p === "index.html" ? `${SITE}/` : `${SITE}/${p}`));
const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${u}</loc></url>`)
    .join("\n")}\n</urlset>\n`;
fs.writeFileSync(path.join(ROOT, "sitemap.xml"), xml, "utf8");
console.log(`Wrote sitemap.xml (${urls.length} urls)`);
