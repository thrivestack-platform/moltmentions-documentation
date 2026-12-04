#!/usr/bin/env node
/**
 * Checks every local href/src in the .html files: the target file must exist, and a #fragment
 * must match an id in it. External links are not fetched. Run from the repo root.
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SKIP = new Set([".git", ".github", "node_modules", "scripts", "infra"]);

function walk(dir, out = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (SKIP.has(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, out);
        else if (entry.name.endsWith(".html")) out.push(full);
    }
    return out;
}

const pages = walk(ROOT);
const idCache = new Map();
function idsOf(file) {
    if (!idCache.has(file)) {
        const html = fs.readFileSync(file, "utf8");
        idCache.set(file, new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1])));
    }
    return idCache.get(file);
}

const errors = [];
for (const page of pages) {
    const html = fs.readFileSync(page, "utf8");
    for (const m of html.matchAll(/\b(?:href|src)="([^"]*)"/g)) {
        const raw = m[1];
        if (!raw || /^(https?:|mailto:|tel:|data:|javascript:|\/\/)/.test(raw)) continue;
        const [target, fragment] = raw.split("#");
        const file = target ? path.resolve(path.dirname(page), target) : page;
        let resolved = file;
        if (fs.existsSync(file) && fs.statSync(file).isDirectory()) resolved = path.join(file, "index.html");
        if (!fs.existsSync(resolved)) {
            errors.push(`${path.relative(ROOT, page)}: missing file for "${raw}"`);
            continue;
        }
        if (fragment && resolved.endsWith(".html") && !idsOf(resolved).has(fragment)) {
            errors.push(`${path.relative(ROOT, page)}: no id "${fragment}" in ${path.relative(ROOT, resolved)}`);
        }
    }
}
if (errors.length) {
    console.error(errors.join("\n"));
    console.error(`\n${errors.length} broken link(s) in ${pages.length} pages`);
    process.exit(1);
}
console.log(`Checked ${pages.length} pages, no broken local links`);
