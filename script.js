/*
 * MoltMentions docs shell.
 *
 * Every page loads this script. It builds the top bar, the section sidebar, the footer and the search
 * palette from the data below, then upgrades the content: endpoint layout, code tabs, syntax colour,
 * heading links and the scrollspy. To add a page, add it to SECTIONS (hrefs are relative to the site root).
 */
(function () {
    'use strict';

    const SCRIPT_SRC = (document.currentScript && document.currentScript.src) || window.location.href;
    const BASE = new URL('./', SCRIPT_SRC).href;
    const SIGNUP_URL = 'https://app.thrivestack.ai/auth/moltmentions/sign-up';
    const API_HOST = 'https://api.moltmentions.dev';
    const LANG_KEY = 'docs_lang';
    const PRICING_URL = 'https://moltmentions.dev/pricing';
    const KEYS_URL = 'https://app.thrivestack.ai/analyze/moltmentions/keys';
    const SUPPORT_URL = 'mailto:support@moltmentions.dev';
    const STATUS_URL = 'https://status.moltmentions.dev/';

    const SECTIONS = [
        {
            key: 'guides', label: 'Guides', home: 'get-started/quickstart', prefix: ['get-started/', 'concepts/'],
            pages: [
                { group: 'Get started' },
                ['Overview', ''],
                ['Quickstart', 'get-started/quickstart'],
                ['Authentication', 'get-started/authentication'],
                ['Billing and balance', 'get-started/billing'],
                { group: 'Concepts' },
                ['API capabilities', 'concepts/capabilities'],
                ['ChatGPT Ads', 'concepts/chatgpt-ads'],
            ],
        },
        {
            key: 'api', label: 'API reference', home: 'api/reference', prefix: 'api/',
            pages: [
                { group: 'Reference' },
                ['Overview', 'api/'],
                ['Endpoints', 'api/reference'],
                ['Error codes', 'api/errors'],
            ],
        },
        {
            key: 'mcp', label: 'MCP', home: 'mcp/introduction', prefix: 'mcp/',
            pages: [
                { group: 'Connect' },
                ['Introduction', 'mcp/introduction'],
                ['Setup', 'mcp/setup'],
                ['Directories', 'mcp/directories'],
                { group: 'Use it' },
                ['Use Cases', 'mcp/use-cases'],
                ['Prompts', 'mcp/prompts'],
                { group: 'Reference' },
                ['Tools', 'mcp/tools'],
            ],
        },
        // Its own tab after MCP. No left nav: it is one long page, and its "On this page" list is on the right.
        { key: 'changelog', label: 'Changelog', home: 'mcp/changelog', prefix: 'mcp/changelog', pages: [] },
    ];

    const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const abs = (href) => new URL(href, BASE).href;
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform || '');
    const SEARCH_KEY = isMac ? '⌘K' : 'Ctrl K';

    function store(key, value) {
        try {
            if (value === undefined) return window.localStorage.getItem(key);
            window.localStorage.setItem(key, value);
        } catch (_) { /* storage blocked: the page still works, it just forgets */ }
        return null;
    }

    /* ---------- Where am I ---------- */

    function currentRelPath() {
        const basePath = new URL(BASE).pathname;
        // Pages are served without .html, and a folder's index page is the folder ("/api/"), so both forms
        // (and a direct file visit while previewing) reduce to the same clean path.
        const path = window.location.pathname.replace(/index\.html$/, '').replace(/\.html$/, '');
        return path.startsWith(basePath) ? path.slice(basePath.length) : path.replace(/^\//, '');
    }

    function sectionFor(rel) {
        // The longest matching prefix wins, so mcp/changelog is the Changelog tab and not part of mcp/.
        let found = null;
        let best = 0;
        SECTIONS.forEach((s) => [].concat(s.prefix).forEach((p) => {
            if (rel.startsWith(p) && p.length > best) { found = s; best = p.length; }
        }));
        if (found) return found.key;
        return rel === '' ? 'home' : 'other';
    }

    const wordmark = () => '<span class="docs-logo">Molt<span class="docs-logo__accent">Mentions</span></span>';

    /* ---------- Top bar, sidebar, footer ---------- */

    function mountTopBar(sectionKey, hasSidebar) {
        const nav = document.querySelector('.top-nav');
        if (!nav) return;
        const tabs = [{ key: 'home', label: 'Overview', home: '' }].concat(SECTIONS).map((s) => {
            const on = s.key === sectionKey;
            return `<a class="nav-tab${on ? ' is-active' : ''}" href="${esc(abs(s.home))}"${on ? ' aria-current="true"' : ''}>${esc(s.label)}</a>`;
        }).join('');
        nav.innerHTML = `<div class="nav-inner">
            ${hasSidebar ? '<button type="button" class="icon-btn mobile-menu-btn" aria-label="Open navigation"><i class="fa-solid fa-bars" aria-hidden="true"></i></button>' : ''}
            <a class="nav-brand" href="${esc(abs(''))}" aria-label="MoltMentions docs home">${wordmark()}<span class="nav-brand__docs">docs</span></a>
            <nav class="nav-tabs" aria-label="Sections">${tabs}</nav>
            <button type="button" class="nav-search" data-open-search aria-label="Search documentation"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><span>Search</span><kbd>${SEARCH_KEY}</kbd></button>
            <div class="nav-actions">
                <a class="nav-link" href="${PRICING_URL}" target="_blank" rel="noopener noreferrer">Pricing</a>
                <a class="nav-link" href="${SUPPORT_URL}">Support</a>
                <a class="nav-link" href="${STATUS_URL}" target="_blank" rel="noopener noreferrer">Status</a>
                <button type="button" id="theme-toggle" class="icon-btn" aria-label="Toggle theme"></button>
                <a class="btn-primary" href="${SIGNUP_URL}" target="_blank" rel="noopener noreferrer">Get API key</a>
            </div>
        </div>`;
    }

    /* ---------- Live status (Better Stack public page) ---------- */

    const STATUS_VIEWS = {
        operational: 'All services are online',
        degraded: 'Some services are degraded',
        downtime: 'Service disruption',
        maintenance: 'Scheduled maintenance',
        unknown: 'Status'
    };
    const STATUS_POLL_MS = 60000;
    const STATUS_TIMEOUT_MS = 5000;

    /** One lookup of the status page's /index.json. Never throws: any failure is "unknown", so the row is a plain grey link, never a false green or red. */
    async function fetchStatusState() {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), STATUS_TIMEOUT_MS);
        try {
            const res = await fetch(`${STATUS_URL}index.json`, { signal: controller.signal, credentials: 'omit', cache: 'no-store' });
            if (!res.ok) return 'unknown';
            const state = ((await res.json()) || {}).data?.attributes?.aggregate_state;
            return typeof state === 'string' && Object.prototype.hasOwnProperty.call(STATUS_VIEWS, state) ? state : 'unknown';
        } catch (e) {
            return 'unknown';
        } finally {
            clearTimeout(timer);
        }
    }

    function mountStatus(row) {
        if (!row) return;
        const label = row.querySelector('.docs-status__label');
        const refresh = async () => {
            const state = await fetchStatusState();
            row.dataset.state = state;
            label.textContent = STATUS_VIEWS[state];
        };
        refresh();
        setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, STATUS_POLL_MS);
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });
    }

    /** Links for the in-page headings shown under the current sidebar entry. */
    function subLinks(sectionKey) {
        let items = [];
        if (sectionKey === 'api') {
            items = Array.from(document.querySelectorAll('h3[id^="op-"]')).map((h) => {
                const method = h.querySelector('.http-m');
                const path = h.querySelector('code');
                return { id: h.id, label: method && path ? `${method.textContent.trim()} ${path.textContent.trim()}` : h.textContent.trim() };
            });
        }
        if (!items.length) {
            items = Array.from(document.querySelectorAll('.content-section[id] > h2')).map((h) => ({
                id: h.parentElement.id,
                label: h.textContent.replace(/#\s*$/, '').trim(),
            }));
        }
        if (items.length < 2) return '';
        return `<ul class="docs-nav__sub">${items.map((i) => `<li><a href="#${esc(i.id)}">${esc(i.label)}</a></li>`).join('')}</ul>`;
    }

    function mountSidebar(sectionKey, rel) {
        const sidebar = document.getElementById('sidebar');
        if (!sidebar || sidebar.dataset.docsNav === '1') return Boolean(sidebar);
        const section = SECTIONS.find((s) => s.key === sectionKey) || SECTIONS[0];
        const activePath = new URL(rel, BASE).pathname;

        const chips = SECTIONS.map((s) => `<a href="${esc(abs(s.home))}"${s.key === section.key ? ' class="is-active"' : ''}>${esc(s.label)}</a>`).join('');
        const tree = section.pages.map((entry) => {
            if (entry.group) return `<div class="docs-nav__title">${esc(entry.group)}</div>`;
            const url = new URL(entry[1], BASE);
            const active = url.pathname === activePath;
            const link = `<a class="docs-nav__link${active ? ' is-active' : ''}" href="${esc(url.href)}"${active ? ' aria-current="page"' : ''}>${esc(entry[0])}</a>`;
            return active ? link + subLinks(sectionKey) : link;
        }).join('');

        sidebar.innerHTML = `<nav class="docs-nav" aria-label="Documentation">
            <div class="docs-nav__sections">${chips}</div>
            <div class="docs-nav__quick">
                <a href="${KEYS_URL}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-key lead" aria-hidden="true"></i><span>API keys</span><i class="fa-solid fa-arrow-up-right-from-square ext" aria-hidden="true"></i></a>
                <a href="${PRICING_URL}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-tag lead" aria-hidden="true"></i><span>Pricing</span><i class="fa-solid fa-arrow-up-right-from-square ext" aria-hidden="true"></i></a>
            </div>
            <div class="docs-nav__tree">${tree}</div>
            <a class="docs-status" data-state="unknown" href="${STATUS_URL}" target="_blank" rel="noopener noreferrer"><span class="docs-status__dot" aria-hidden="true"></span><span class="docs-status__label" aria-live="polite">Status</span><i class="fa-solid fa-arrow-up-right-from-square docs-status__ext" aria-hidden="true"></i></a>
            <div class="docs-nav__cta"><p>$1 credits to start. No monthly fee.</p><a class="btn-primary" href="${SIGNUP_URL}" target="_blank" rel="noopener noreferrer">Get API key</a></div>
        </nav>`;
        sidebar.dataset.docsNav = '1';
        mountStatus(sidebar.querySelector('.docs-status'));

        const active = sidebar.querySelector('.docs-nav__link.is-active');
        if (active) sidebar.scrollTop = Math.max(0, active.offsetTop - sidebar.clientHeight / 3);
        return true;
    }

    function mountFooter() {
        if (document.querySelector('.site-footer')) return;
        const col = (title, rows) => `<div><h3>${esc(title)}</h3><ul>${rows.map(([t, h]) => `<li><a href="${esc(abs(h))}">${esc(t)}</a></li>`).join('')}</ul></div>`;
        const footer = document.createElement('footer');
        footer.className = 'site-footer';
        footer.innerHTML = `<div class="site-footer__in">
            <div class="site-footer__brand">${wordmark()}<p>The AI search API from ThriveStack. See what ChatGPT, Gemini and other AI engines say about a brand.</p></div>
            ${col('Guides', [['Quickstart', 'get-started/quickstart'], ['Authentication', 'get-started/authentication'], ['Billing and balance', 'get-started/billing']])}
            ${col('API reference', [['Overview', 'api/'], ['Endpoints', 'api/reference'], ['API capabilities', 'concepts/capabilities']])}
            ${col('MCP', [['Setup', 'mcp/setup'], ['Prompts', 'mcp/prompts'], ['Tools', 'mcp/tools']])}
            ${col('Changelog', [['What changed', 'mcp/changelog']])}
        </div>
        <div class="site-footer__legal"><span>&copy; ${new Date().getFullYear()} ThriveStack. MoltMentions is from ThriveStack.</span><a href="${SIGNUP_URL}" target="_blank" rel="noopener noreferrer">Get API key</a></div>`;
        document.body.appendChild(footer);
    }

    /* ---------- Theme and mobile drawer ---------- */

    function bindTheme() {
        const root = document.documentElement;
        if (!root.getAttribute('data-theme')) root.setAttribute('data-theme', store('theme') || 'dark');
        const button = document.getElementById('theme-toggle');
        if (!button) return;
        // Drawn outlines rather than a font glyph, so the sun and moon read cleanly at this size. The icon shows the theme you switch to.
        const svg = (inner) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" id="theme-icon">${inner}</svg>`;
        const SUN = svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>');
        const MOON = svg('<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>');
        const paint = (theme) => {
            button.innerHTML = theme === 'dark' ? SUN : MOON;
            button.setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
        };
        paint(root.getAttribute('data-theme'));
        button.addEventListener('click', () => {
            const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
            root.setAttribute('data-theme', next);
            store('theme', next);
            paint(next);
        });
    }

    function bindDrawer() {
        const button = document.querySelector('.mobile-menu-btn');
        if (!button) return;
        const scrim = document.createElement('div');
        scrim.className = 'docs-nav-scrim';
        scrim.hidden = true;
        document.body.appendChild(scrim);
        button.setAttribute('aria-controls', 'sidebar');

        const setOpen = (open) => {
            document.body.classList.toggle('docs-nav-open', open);
            scrim.hidden = !open;
            button.setAttribute('aria-expanded', String(open));
            button.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
        };
        setOpen(false);
        button.addEventListener('click', () => setOpen(!document.body.classList.contains('docs-nav-open')));
        scrim.addEventListener('click', () => setOpen(false));
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
        window.matchMedia('(min-width: 901px)').addEventListener('change', (e) => { if (e.matches) setOpen(false); });
        document.getElementById('sidebar').addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
    }

    /* ---------- Content upgrades ---------- */

    function wrapTables() {
        document.querySelectorAll('table.params-table').forEach((table) => {
            if (table.parentElement.classList.contains('table-wrap')) return;
            const wrap = document.createElement('div');
            wrap.className = 'table-wrap';
            table.parentNode.insertBefore(wrap, table);
            wrap.appendChild(table);
        });
    }

    function addAnchors() {
        const targets = document.querySelectorAll('.content-section > h2, h3[id]');
        targets.forEach((heading) => {
            const id = heading.id || (heading.tagName === 'H2' && heading.parentElement.id) || '';
            if (!id || heading.querySelector('.anchor-link')) return;
            const link = document.createElement('a');
            link.className = 'anchor-link';
            link.href = `#${id}`;
            link.textContent = '#';
            link.setAttribute('aria-label', `Link to ${heading.textContent.trim()}`);
            heading.appendChild(link);
        });
    }

    const sampleValue = (name) => {
        if (name === 'brand_domain') return 'acme.com';
        if (/idempotency/i.test(name)) return 'my-key-001';
        return 'VALUE';
    };

    const sampleForType = (name, type) => {
        const t = (type || '').toLowerCase();
        if (t.includes('array')) return ['...'];
        if (t.includes('object')) return {};
        if (t.includes('int') || t.includes('number')) return 0;
        if (t.includes('bool')) return false;
        return name === 'brand_domain' ? 'acme.com' : '...';
    };

    /** A request sample built from the endpoint's own parameter tables, used only when the page has none. */
    function buildRequestBlock(heading, textEl) {
        const methodEl = heading.querySelector('.http-m');
        const pathEl = heading.querySelector('code');
        if (!methodEl || !pathEl) return null;
        const method = methodEl.textContent.trim().toUpperCase();
        const path = pathEl.textContent.trim().replace(/\{(\w+)\}/g, (_, n) => n.toUpperCase());

        const params = [];
        const body = [];
        textEl.querySelectorAll('table.params-table').forEach((table) => {
            const first = (table.querySelector('thead th') || {}).textContent || '';
            const isBody = first.trim().toLowerCase() === 'field';
            table.querySelectorAll('tbody tr').forEach((row) => {
                const cells = Array.from(row.children).map((c) => c.textContent.trim());
                if (!/^yes/i.test(cells[2] || '')) return;
                if (isBody) body.push({ name: cells[0], type: cells[1] });
                else params.push({ name: cells[0], where: (cells[1] || '').toLowerCase() });
            });
        });

        const query = params.filter((p) => p.where === 'query').map((p) => `${p.name}=${sampleValue(p.name)}`);
        const url = API_HOST + path + (query.length ? `?${query.join('&')}` : '');
        const parts = [`curl${method === 'GET' ? '' : ` -X ${method}`} ${query.length ? `'${url}'` : url}`, `-H 'Authorization: Bearer tsk_live_YOUR_KEY'`];
        params.filter((p) => p.where === 'header').forEach((p) => parts.push(`-H '${p.name}: ${sampleValue(p.name)}'`));
        if (body.length) {
            const json = {};
            body.forEach((f) => { json[f.name] = sampleForType(f.name, f.type); });
            parts.push(`-H 'Content-Type: application/json'`, `-d '${JSON.stringify(json)}'`);
        }

        const box = document.createElement('div');
        box.className = 'mcp-code';
        box.innerHTML = '<div class="mcp-code-head"><span class="mcp-code-lang">Request</span><button type="button" class="mcp-btn"><i class="fa-regular fa-copy"></i> Copy</button></div><pre><code></code></pre>';
        box.querySelector('code').textContent = parts.join(' \\\n  ');
        return box;
    }

    /** Text on the left, request and response samples pinned on the right, one pair per endpoint. */
    function wrapEndpoints() {
        document.querySelectorAll('.content-section').forEach((section) => {
            const starts = Array.from(section.children).filter((el) => el.matches('h3[id^="op-"]'));
            starts.forEach((heading) => {
                const group = [heading];
                for (let n = heading.nextElementSibling; n && n.tagName !== 'H3'; n = n.nextElementSibling) group.push(n);

                const wrap = document.createElement('div');
                wrap.className = 'endpoint';
                const text = document.createElement('div');
                text.className = 'endpoint__text';
                const code = document.createElement('div');
                code.className = 'endpoint__code';
                const stick = document.createElement('div');
                stick.className = 'endpoint__code-stick';

                section.insertBefore(wrap, heading);
                group.forEach((el) => (el.classList.contains('mcp-code') ? stick : text).appendChild(el));
                if (!stick.children.length) {
                    const generated = buildRequestBlock(heading, text);
                    if (generated) stick.appendChild(generated);
                }
                code.appendChild(stick);
                wrap.appendChild(text);
                if (stick.children.length) wrap.appendChild(code);
                else wrap.style.gridTemplateColumns = 'minmax(0, 1fr)';
            });
        });
    }

    /* ---------- Code: highlight, and cURL to Python and Node ---------- */

    const STR_DQ = String.raw`"(?:[^"\\]|\\.)*"`;
    const STR_SQ = String.raw`'(?:[^'\\]|\\.)*'`;
    const NUM = String.raw`\b\d+(?:\.\d+)?\b`;
    const RULES = {
        shell: [
            ['cmt', String.raw`^[ \t]*#[^\n]*`],
            ['str', String.raw`'[^']*'|` + STR_DQ],
            ['url', String.raw`https?://[^\s'"\\]+`],
            ['flag', String.raw`(?<=\s)--?[A-Za-z][\w-]*`],
            ['cmd', String.raw`\b(?:curl|claude|npx)\b`],
        ],
        json: [
            ['key', STR_DQ + String.raw`(?=\s*:)`],
            ['str', STR_DQ],
            ['num', String.raw`-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b`],
            ['lit', String.raw`\b(?:true|false|null)\b`],
        ],
        python: [
            ['cmt', String.raw`#[^\n]*`],
            ['str', `${STR_DQ}|${STR_SQ}`],
            ['kw', String.raw`\b(?:import|from|as|print)\b`],
            ['lit', String.raw`\b(?:True|False|None)\b`],
            ['num', NUM],
        ],
        js: [
            ['cmt', String.raw`//[^\n]*`],
            ['str', `${STR_DQ}|${STR_SQ}|` + '`[^`]*`'],
            ['kw', String.raw`\b(?:const|await|async|new|return)\b`],
            ['lit', String.raw`\b(?:true|false|null|undefined)\b`],
            ['num', NUM],
        ],
    };
    const RULE_REGEX = {};

    function highlight(text, kind) {
        const rules = RULES[kind];
        if (!rules) return esc(text);
        if (!RULE_REGEX[kind]) RULE_REGEX[kind] = new RegExp(rules.map((r) => `(${r[1]})`).join('|'), 'gm');
        const regex = RULE_REGEX[kind];
        regex.lastIndex = 0;
        let out = '';
        let last = 0;
        let match;
        while ((match = regex.exec(text)) !== null) {
            if (match[0] === '') { regex.lastIndex += 1; continue; }
            const which = match.slice(1).findIndex((g) => g !== undefined);
            out += esc(text.slice(last, match.index)) + `<span class="tok-${rules[which][0]}">${esc(match[0])}</span>`;
            last = match.index + match[0].length;
        }
        return out + esc(text.slice(last));
    }

    function detectKind(text) {
        const start = text.trimStart();
        if (/^(curl|claude|npx)\b/.test(start)) return 'shell';
        if (/^[{[]/.test(start)) return 'json';
        return null;
    }

    function shellSplit(src) {
        const tokens = [];
        let cur = '';
        let has = false;
        for (let i = 0; i < src.length; i++) {
            const c = src[i];
            if (c === "'") {
                const end = src.indexOf("'", i + 1);
                if (end < 0) return null;
                cur += src.slice(i + 1, end); has = true; i = end;
            } else if (c === '"') {
                let j = i + 1;
                for (; j < src.length && src[j] !== '"'; j++) cur += src[j] === '\\' ? src[++j] : src[j];
                if (j >= src.length) return null;
                has = true; i = j;
            } else if (c === '\\') {
                cur += src[++i] || ''; has = true;
            } else if (/\s/.test(c)) {
                if (has) { tokens.push(cur); cur = ''; has = false; }
            } else { cur += c; has = true; }
        }
        if (has) tokens.push(cur);
        return tokens;
    }

    function parseCurl(raw) {
        const src = raw.replace(/\\\n/g, ' ').trim();
        if ((src.match(/(^|\n)\s*curl\b/g) || []).length !== 1) return null;
        const tokens = shellSplit(src);
        if (!tokens || tokens[0] !== 'curl') return null;
        let method = null;
        let url = null;
        let body = null;
        const headers = [];
        for (let i = 1; i < tokens.length; i++) {
            const t = tokens[i];
            if (t === '-X' || t === '--request') method = tokens[++i];
            else if (t === '-H' || t === '--header') {
                const h = tokens[++i] || '';
                const at = h.indexOf(':');
                if (at < 0) return null;
                headers.push([h.slice(0, at).trim(), h.slice(at + 1).trim()]);
            } else if (['-d', '--data', '--data-raw', '--data-binary'].includes(t)) body = tokens[++i];
            else if (/^https?:\/\//.test(t)) url = t;
            else if (['-s', '-S', '-sS', '-L'].includes(t)) continue;
            else return null;
        }
        if (!url) return null;
        return { method: (method || (body !== null ? 'POST' : 'GET')).toUpperCase(), url, headers, body };
    }

    function pyLit(value, level) {
        if (value === null) return 'None';
        if (value === true) return 'True';
        if (value === false) return 'False';
        if (typeof value === 'number') return String(value);
        if (typeof value === 'string') return JSON.stringify(value);
        const pad = '    '.repeat(level + 1);
        const end = '    '.repeat(level);
        if (Array.isArray(value)) {
            if (!value.length) return '[]';
            const inline = `[${value.map((x) => pyLit(x, level + 1)).join(', ')}]`;
            if (inline.length <= 60 && !inline.includes('\n')) return inline;
            return `[\n${value.map((x) => pad + pyLit(x, level + 1)).join(',\n')},\n${end}]`;
        }
        const entries = Object.entries(value);
        if (!entries.length) return '{}';
        return `{\n${entries.map(([k, v]) => `${pad}${JSON.stringify(k)}: ${pyLit(v, level + 1)}`).join(',\n')},\n${end}}`;
    }

    function parseJson(text) {
        try { return { ok: true, value: JSON.parse(text) }; } catch (_) { return { ok: false }; }
    }

    function toPython(c) {
        const args = [JSON.stringify(c.url)];
        if (c.headers.length) args.push(`headers=${pyLit(Object.fromEntries(c.headers), 1)}`);
        if (c.body !== null) {
            const parsed = parseJson(c.body);
            args.push(parsed.ok ? `json=${pyLit(parsed.value, 1)}` : `data=${JSON.stringify(c.body)}`);
        }
        return ['import requests', '', `resp = requests.${c.method.toLowerCase()}(`, ...args.map((a) => `    ${a},`), ')', 'print(resp.json())'].join('\n');
    }

    function toNode(c) {
        const indent = (text, n) => text.replace(/\n/g, `\n${' '.repeat(n)}`);
        const opts = [];
        if (c.method !== 'GET') opts.push(`method: ${JSON.stringify(c.method)}`);
        if (c.headers.length) opts.push(`headers: ${indent(JSON.stringify(Object.fromEntries(c.headers), null, 2), 2)}`);
        if (c.body !== null) {
            const parsed = parseJson(c.body);
            opts.push(`body: ${parsed.ok ? `JSON.stringify(${indent(JSON.stringify(parsed.value, null, 2), 2)})` : JSON.stringify(c.body)}`);
        }
        const call = opts.length ? `fetch(${JSON.stringify(c.url)}, {\n${opts.map((o) => `  ${o}`).join(',\n')},\n})` : `fetch(${JSON.stringify(c.url)})`;
        return `const res = await ${call};\nconsole.log(await res.json());`;
    }

    function enhanceCode(box) {
        const code = box.querySelector('pre code');
        if (!code || box.dataset.enhanced) return;
        box.dataset.enhanced = '1';
        const raw = code.textContent.replace(/\n$/, '');
        const kind = detectKind(raw);
        if (!kind) return;

        const curl = kind === 'shell' ? parseCurl(raw) : null;
        const variants = { curl: { text: raw, kind } };
        if (curl) {
            variants.python = { text: toPython(curl), kind: 'python' };
            variants.node = { text: toNode(curl), kind: 'js' };
        }
        const labels = { curl: 'cURL', python: 'Python', node: 'Node.js' };
        const paint = (lang) => { code.innerHTML = highlight(variants[lang].text, variants[lang].kind); };

        const names = Object.keys(variants);
        const head = box.querySelector('.mcp-code-head');
        const langLabel = head && head.querySelector('.mcp-code-lang');
        if (names.length < 2 || !head || !langLabel) { paint('curl'); return; }

        const tabs = document.createElement('div');
        tabs.className = 'code-tabs';
        tabs.setAttribute('role', 'tablist');
        tabs.setAttribute('aria-label', 'Language');
        tabs.innerHTML = names.map((n) => `<button type="button" class="code-tab" role="tab" data-lang="${n}" aria-selected="false">${labels[n]}</button>`).join('');
        langLabel.replaceWith(tabs);

        const select = (lang) => {
            const chosen = variants[lang] ? lang : 'curl';
            paint(chosen);
            tabs.querySelectorAll('.code-tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.lang === chosen)));
        };
        box._selectLang = select;
        tabs.addEventListener('click', (e) => {
            const tab = e.target.closest('.code-tab');
            if (!tab) return;
            store(LANG_KEY, tab.dataset.lang);
            document.querySelectorAll('.mcp-code').forEach((b) => { if (b._selectLang) b._selectLang(tab.dataset.lang); });
        });
        select(store(LANG_KEY) || 'curl');
    }

    /* ---------- Scrollspy ---------- */

    function spy(links) {
        const items = links.map((link) => {
            let id = (link.getAttribute('href') || '').split('#')[1] || '';
            try { id = decodeURIComponent(id); } catch (_) { /* keep the raw id */ }
            return { link, el: id ? document.getElementById(id) : null };
        }).filter((item) => item.el);
        if (!items.length) return;

        const offset = 120;
        let active = null;
        let pending = false;

        const update = () => {
            pending = false;
            const tops = items.map((item) => item.el.getBoundingClientRect().top);
            let current = 0;
            for (let i = 0; i < items.length; i++) {
                if (tops[i] <= offset && (tops[current] > offset || tops[i] >= tops[current])) current = i;
            }
            if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
                for (let i = items.length - 1; i >= 0; i--) {
                    if (tops[i] < window.innerHeight) { current = i; break; }
                }
            }
            const next = items[current].link;
            if (next === active) return;
            active = next;
            items.forEach((item) => item.link.classList.toggle('active', item.link === next));

            const box = next.closest('.left-sidebar, .right-sidebar');
            if (box && box.scrollHeight > box.clientHeight) {
                const l = next.getBoundingClientRect();
                const b = box.getBoundingClientRect();
                if (l.top < b.top || l.bottom > b.bottom) box.scrollTop += (l.top - b.top) - box.clientHeight / 2;
            }
        };
        const request = () => { if (!pending) { pending = true; window.setTimeout(update, 40); } };
        window.addEventListener('scroll', request, { passive: true });
        window.addEventListener('resize', request);
        window.addEventListener('load', request);
        update();
    }

    /* ---------- Search palette ---------- */

    const palette = { root: null, input: null, list: null, index: null, results: [], selected: 0, opener: null };

    function fallbackEntries() {
        const rows = [];
        SECTIONS.forEach((s) => s.pages.forEach((p) => {
            if (!p.group) rows.push({ title: p[0], url: p[1], section: s.label, desc: '', kw: '' });
        }));
        return rows;
    }

    async function loadIndex() {
        if (palette.index) return palette.index;
        try {
            const res = await fetch(abs('search-index.json'));
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            palette.index = (data.entries || [])
                .filter((e) => !e.deprecated && e.url !== '404.html')
                .map((e) => ({ title: e.title, url: e.url, section: e.section || 'Documentation', desc: e.description || '', kw: (e.keywords || []).join(' ') }));
        } catch (_) {
            palette.index = fallbackEntries();
        }
        return palette.index;
    }

    function score(entry, tokens) {
        const t = entry.title.toLowerCase();
        const d = entry.desc.toLowerCase();
        const rest = `${entry.kw} ${entry.url}`.toLowerCase();
        let total = 0;
        for (const tok of tokens) {
            let m = 0;
            if (t.startsWith(tok)) m = 8;
            else if (t.includes(tok)) m = 6;
            else if (d.includes(tok)) m = 4;
            else if (rest.includes(tok)) m = 2;
            if (!m) return 0;
            total += m;
        }
        return total;
    }

    function markTokens(text, tokens) {
        let html = esc(text);
        tokens.forEach((tok) => {
            const safe = esc(tok).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            if (safe) html = html.replace(new RegExp(`(${safe})(?![^<]*>)`, 'ig'), '<mark>$1</mark>');
        });
        return html;
    }

    function renderResults() {
        const query = palette.input.value.trim();
        const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
        let hits;
        if (tokens.length) {
            hits = palette.index.map((e) => ({ e, s: score(e, tokens) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 14).map((x) => x.e);
        } else {
            hits = palette.index.filter((e) => !e.url.includes('#')).slice(0, 12);
        }

        const groups = new Map();
        hits.forEach((e) => { if (!groups.has(e.section)) groups.set(e.section, []); groups.get(e.section).push(e); });
        palette.results = [];
        let html = '';
        groups.forEach((items, name) => {
            html += `<div class="pal__group" role="presentation">${esc(name)}</div>`;
            items.forEach((e) => {
                const i = palette.results.length;
                palette.results.push(e);
                const anchored = e.url.includes('#') && e.desc;
                const primary = anchored ? e.desc : e.title;
                const secondary = anchored ? e.title : e.desc;
                const desc = secondary && secondary !== primary ? `<span class="pal__item-desc">${markTokens(secondary, tokens)}</span>` : '';
                html += `<a class="pal__item" role="option" id="pal-opt-${i}" href="${esc(abs(e.url))}" data-i="${i}" aria-selected="false"><span class="pal__item-title">${markTokens(primary, tokens)}</span>${desc}</a>`;
            });
        });
        palette.list.innerHTML = html || `<div class="pal__empty">No results for &ldquo;${esc(query)}&rdquo;. Try a name like runs, wallet or setup.</div>`;
        palette.selected = 0;
        paintSelection();
    }

    function paintSelection() {
        palette.list.querySelectorAll('.pal__item').forEach((el) => el.setAttribute('aria-selected', String(Number(el.dataset.i) === palette.selected)));
        const el = document.getElementById(`pal-opt-${palette.selected}`);
        if (el) {
            el.scrollIntoView({ block: 'nearest' });
            palette.input.setAttribute('aria-activedescendant', el.id);
        } else {
            palette.input.removeAttribute('aria-activedescendant');
        }
    }

    function buildPalette() {
        const root = document.createElement('div');
        root.className = 'pal';
        root.innerHTML = `<div class="pal__scrim" data-close></div>
            <div class="pal__panel" role="dialog" aria-modal="true" aria-label="Search documentation">
                <div class="pal__input"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="text" placeholder="Search the docs" aria-label="Search the docs" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="pal-list"><kbd>Esc</kbd></div>
                <div class="pal__list" id="pal-list" role="listbox" aria-label="Results"></div>
                <div class="pal__foot"><span><kbd>&uarr;</kbd><kbd>&darr;</kbd> to move</span><span><kbd>&crarr;</kbd> to open</span><span><kbd>Esc</kbd> to close</span></div>
            </div>`;
        document.body.appendChild(root);
        palette.root = root;
        palette.input = root.querySelector('input');
        palette.list = root.querySelector('.pal__list');

        root.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closePalette(); });
        palette.input.addEventListener('input', renderResults);
        palette.list.addEventListener('mousemove', (e) => {
            const item = e.target.closest('.pal__item');
            if (item && Number(item.dataset.i) !== palette.selected) { palette.selected = Number(item.dataset.i); paintSelection(); }
        });
        palette.input.addEventListener('keydown', (e) => {
            const count = palette.results.length;
            if (e.key === 'ArrowDown' && count) { e.preventDefault(); palette.selected = (palette.selected + 1) % count; paintSelection(); }
            else if (e.key === 'ArrowUp' && count) { e.preventDefault(); palette.selected = (palette.selected - 1 + count) % count; paintSelection(); }
            else if (e.key === 'Enter' && palette.results[palette.selected]) { e.preventDefault(); window.location.href = abs(palette.results[palette.selected].url); }
            else if (e.key === 'Escape') { e.preventDefault(); closePalette(); }
            else if (e.key === 'Tab') e.preventDefault();
        });
    }

    async function openPalette() {
        if (!palette.root) buildPalette();
        palette.root.classList.add('is-open');
        document.body.classList.add('pal-open');
        palette.input.focus();
        await loadIndex();
        renderResults();
    }

    function closePalette() {
        if (!palette.root) return;
        palette.root.classList.remove('is-open');
        document.body.classList.remove('pal-open');
        if (palette.opener && palette.opener.focus) palette.opener.focus();
    }

    function bindPalette() {
        document.addEventListener('click', (e) => {
            const opener = e.target.closest('[data-open-search]');
            if (opener) { palette.opener = opener; openPalette(); }
        });
        document.addEventListener('keydown', (e) => {
            const open = palette.root && palette.root.classList.contains('is-open');
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                if (open) closePalette(); else { palette.opener = document.activeElement; openPalette(); }
                return;
            }
            const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '') || (document.activeElement && document.activeElement.isContentEditable);
            if (e.key === '/' && !open && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
                e.preventDefault();
                palette.opener = document.activeElement;
                openPalette();
            }
        });
    }

    /* ---------- Small behaviours ---------- */

    function bindFeedback() {
        document.querySelectorAll('.content-footer').forEach((footer) => {
            const text = footer.querySelector('p');
            const buttons = footer.querySelectorAll('.btn-icon');
            if (!text || buttons.length < 2) return;
            const answer = (helpful) => {
                text.textContent = helpful ? 'Thanks for your feedback.' : 'Thanks. We will use this to improve the page.';
                buttons.forEach((b) => { b.disabled = true; });
            };
            buttons[0].addEventListener('click', () => answer(true));
            buttons[1].addEventListener('click', () => answer(false));
        });
    }

    function addSkipLink() {
        const main = document.querySelector('main');
        if (!main) return;
        if (!main.id) main.id = 'main';
        main.setAttribute('tabindex', '-1');
        const link = document.createElement('a');
        link.className = 'skip-link';
        link.href = `#${main.id}`;
        link.textContent = 'Skip to content';
        document.body.insertBefore(link, document.body.firstChild);
    }

    /* ---------- Setup card tabs (home) ---------- */

    function bindSetupTabs() {
        document.querySelectorAll('[data-sc-tabs]').forEach((root) => {
            const tabs = Array.from(root.querySelectorAll('[role="tab"]'));
            const panels = tabs.map((t) => document.getElementById(t.getAttribute('aria-controls')));
            const select = (index, focus) => {
                tabs.forEach((t, i) => {
                    t.setAttribute('aria-selected', String(i === index));
                    t.tabIndex = i === index ? 0 : -1;
                    if (panels[i]) panels[i].hidden = i !== index;
                });
                if (focus) tabs[index].focus();
            };
            tabs.forEach((t, i) => {
                t.addEventListener('click', () => select(i));
                t.addEventListener('keydown', (e) => {
                    const n = tabs.length;
                    const next = { ArrowRight: (i + 1) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
                    if (next !== undefined) { e.preventDefault(); select(next, true); }
                });
            });
            select(0);
        });
    }

    /* ---------- Start ---------- */

    document.addEventListener('DOMContentLoaded', () => {
        const rel = currentRelPath();
        const sectionKey = sectionFor(rel);
        document.body.dataset.docs = sectionKey === 'other' ? 'guides' : sectionKey;

        wrapEndpoints();
        wrapTables();
        addAnchors();
        const hasSidebar = mountSidebar(sectionKey, rel);
        mountTopBar(sectionKey, hasSidebar);
        mountFooter();
        addSkipLink();
        bindTheme();
        bindDrawer();
        document.querySelectorAll('.mcp-code').forEach(enhanceCode);
        spy(Array.from(document.querySelectorAll('.toc-link')));
        spy(Array.from(document.querySelectorAll('.docs-nav__sub a')));
        bindPalette();
        bindFeedback();
        bindSetupTabs();
    });
}());
