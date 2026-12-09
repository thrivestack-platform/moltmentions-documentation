/*
 * API reference explorer. Renders three panes from window.MM_REF (api/reference-data.js, generated from the
 * MoltMentions API Playground data): the endpoint list, the documentation for the open endpoint, and an editable
 * request with cURL, Python and Node.js snippets. The open endpoint lives in the URL hash (#op-runs-start).
 */
(function () {
    'use strict';

    const R = window.MM_REF;
    const navEl = document.getElementById('ref-nav');
    const docEl = document.getElementById('ref-doc');
    const tryEl = document.getElementById('ref-try');
    if (!R || !navEl || !docEl || !tryEl) return;

    const DEFAULT_OP = 'op-runs-start';
    const LANG_KEY = 'docs_lang';
    const KEY_PLACEHOLDER = 'tsk_live_YOUR_KEY';
    /** Every engine is shown with its own logo: the file in assets/logos and the colour it is drawn in. */
    const ENGINE_MARKS = {
        'chatgpt': ['openai', ''],
        'gemini': ['gemini', '#6c8ef5'],
        'meta-ai': ['meta', '#0866ff'],
        'google-ai-overview': ['google', '#4285f4'],
        'google-ai-mode': ['google', '#4285f4'],
        'google-search': ['google', '#4285f4'],
        'google-news': ['google-news', '#4285f4'],
        'bing-ai-mode': ['bing', '#12a7a3'],
        'bing-search': ['bing', '#12a7a3'],
    };
    function engineMark(id) {
        const m = ENGINE_MARKS[id];
        if (!m) return '';
        return `<span class="mark" style="--mark:url('../assets/logos/${m[0]}.svg')${m[1] ? `;--mark-color:${m[1]}` : ''}" aria-hidden="true"></span>`;
    }
    const SCOPE_NOTE = { read: 'Read data. Free.', write: 'Change saved data.', run: 'Start work that can be charged.' };
    // The public error body: {success, error: {code, status_code, message, details, timestamp}}. `code` is UPPER_SNAKE_CASE,
    // `message` says what happened and then what to do, and the request id is the X-Request-Id header, not a body field.
    const ERRORS = {
        400: { title: 'Invalid request', description: 'Malformed or invalid input. `details` lists each wrong field as `{field, message}`; a missing required field is reported once the key is verified.', type: 'invalid_request_error', code: 'INVALID_REQUEST', message: 'The request is not valid. Correct the request as described in `details` and send it again.' },
        401: { title: 'Unauthorized', description: 'No key, or a key that is unknown, expired or revoked.', type: 'authentication_error', code: 'INVALID_API_KEY', message: 'The key sent with this request was not recognised. Check that you copied the whole key and that it is for this environment.' },
        402: { title: 'Payment required', description: '`INSUFFICIENT_CREDIT` (top up), `SPEND_LIMIT_REACHED`, `ACCOUNT_SUSPENDED` or `PAYMENT_METHOD_REQUIRED`. Nothing was charged.', type: 'billing_error', code: 'INSUFFICIENT_CREDIT', message: 'This account has no credit left (this call costs $0.012000), so it was not made and you were not charged. Top up in your dashboard, then retry.' },
        403: { title: 'Forbidden', description: 'The key may not use this route or brand (`FORBIDDEN`).', type: 'authorization_error', code: 'FORBIDDEN', message: 'This request is not allowed for this key or brand. Check that you are using the right key for the right brand.' },
        429: { title: 'Rate limited', description: 'Too many requests. Wait the `Retry-After` seconds (also `details.retry_after_sec`).', type: 'rate_limit_error', code: 'RATE_LIMITED', message: 'Too many requests for this key. Wait for the number of seconds in the Retry-After header, send fewer requests per second, then retry.', retryAfterSec: 1 },
        503: { title: 'Unavailable', description: 'A dependency is down, so nothing was done or charged. Retry after `Retry-After` seconds (also `details.retry_after_sec`).', type: 'api_error', code: 'SERVICE_UNAVAILABLE', message: 'The API could not check your key right now. Retry after the number of seconds in the Retry-After header. Nothing was billed.', retryAfterSec: 1 },
    };
    const EXAMPLE_ERROR_TIME = '2026-12-09T09:30:00.000Z';
    function errorExample(status, e, field) {
        const fieldError = status === 400 && field;
        const details = fieldError
            ? [{ field, message: `${field} is required` }]
            : Object.assign({ type: e.type }, e.retryAfterSec ? { retry_after_sec: e.retryAfterSec } : {});
        return {
            success: false,
            error: {
                code: e.code, status_code: status,
                message: fieldError ? `${field} is required. Add it and send the request again.` : e.message,
                details, timestamp: EXAMPLE_ERROR_TIME,
            },
        };
    }

    const endpoints = R.endpoints;
    const byId = {};
    endpoints.forEach((ep) => { byId[ep.id] = ep; });
    const familyOf = {};
    R.families.forEach((f) => { familyOf[f.id] = f; });

    const order = [];
    R.families.filter((f) => !f.soon).forEach((f) => {
        const seen = [];
        const by = {};
        endpoints.filter((e) => e.family === f.id).forEach((e) => { if (!by[e.resource]) { by[e.resource] = []; seen.push(e.resource); } by[e.resource].push(e); });
        seen.forEach((r) => by[r].forEach((e) => order.push(e)));
    });

    const state = { id: DEFAULT_OP, filter: '', tab: 'curl', status: null, key: KEY_PLACEHOLDER, vals: {}, closed: {}, live: null, showLive: false, busy: false, armed: false, armTimer: 0 };

    /* ---------- Small helpers ---------- */

    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const tick = (s) => esc(s).replace(/`([^`]+)`/g, '<code class="inl">$1</code>');
    const money = (micros) => '$' + (micros / 1e6).toFixed(5).replace(/(\.\d\d\d*?)0+$/, '$1');
    const priceOf = (ep) => (ep.price === 'tiers' ? `${money(R.tiers[3])} to ${money(R.tiers[1])} / answer` : ep.priceText);
    const readStore = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    const writeStore = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage may be blocked */ } };

    function copyText(text, button) {
        const done = () => {
            if (!button) return;
            const label = button.querySelector('span');
            const old = label ? label.textContent : '';
            button.classList.add('is-copied');
            if (label) label.textContent = 'Copied';
            setTimeout(() => { button.classList.remove('is-copied'); if (label) label.textContent = old; }, 1400);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(done, done);
            return;
        }
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch (e) { /* ignore */ }
        ta.remove();
        done();
    }

    /* ---------- Highlighting (same token classes as the rest of the site) ---------- */

    const STR = String.raw`"(?:[^"\\\n]|\\.)*"`;
    const SQ = String.raw`'(?:[^'\\\n]|\\.)*'`;
    const NUM = String.raw`-?\b\d+(?:\.\d+)?\b`;
    const RULES = {
        json: [['key', STR + String.raw`(?=\s*:)`], ['str', STR], ['lit', String.raw`\b(?:true|false|null)\b`], ['num', NUM]],
        shell: [['cmd', String.raw`^curl\b`], ['str', SQ], ['url', String.raw`https?://[^\s'"\\]+`], ['flag', String.raw`\B-{1,2}[A-Za-z][\w-]*`]],
        python: [['kw', String.raw`\b(?:import|print|as|from)\b`], ['str', STR], ['lit', String.raw`\b(?:True|False|None)\b`], ['num', NUM]],
        js: [['kw', String.raw`\b(?:const|await|async|new|return)\b`], ['str', STR], ['lit', String.raw`\b(?:true|false|null|undefined)\b`], ['num', NUM]],
    };
    const compiled = {};

    function highlight(text, kind) {
        const rules = RULES[kind];
        if (!rules) return esc(text);
        if (!compiled[kind]) compiled[kind] = new RegExp(rules.map((r) => `(${r[1]})`).join('|'), 'gm');
        const re = compiled[kind];
        re.lastIndex = 0;
        let out = '';
        let last = 0;
        let m;
        while ((m = re.exec(text)) !== null) {
            if (m[0] === '') { re.lastIndex += 1; continue; }
            const which = m.slice(1).findIndex((g) => g !== undefined);
            out += esc(text.slice(last, m.index)) + `<span class="tok-${rules[which][0]}">${esc(m[0])}</span>`;
            last = m.index + m[0].length;
        }
        return out + esc(text.slice(last));
    }

    function codeBlock(label, text, kind, withHead) {
        const head = withHead === false ? '' : `<div class="mcp-code-head"><span class="mcp-code-lang">${esc(label)}</span><button type="button" class="mcp-btn" data-copy><i class="fa-regular fa-copy"></i> <span>Copy</span></button></div>`;
        return `<div class="mcp-code">${head}<pre><code>${highlight(text, kind)}</code></pre></div>`;
    }

    /* ---------- Request building (mirrors the Playground's request builder) ---------- */

    const splitCsv = (v) => (v || '').split(',').filter(Boolean);
    const splitLines = (v) => (v || '').split('\n').map((l) => l.trim()).filter(Boolean);

    function valuesFor(ep) {
        if (!state.vals[ep.id]) state.vals[ep.id] = Object.assign({}, ep.values);
        return state.vals[ep.id];
    }

    function bodyValue(p, v) {
        if (p.ptype === 'engines') return splitCsv(v);
        if (p.ptype === 'list' || p.ptype === 'multi') return splitLines(v);
        if (p.ptype === 'number') return Number(v);
        return v;
    }

    function buildRequest(ep, values) {
        let path = ep.path;
        const query = [];
        const named = {};
        let extra = {};
        ep.params.forEach((p) => {
            const v = values[p.name] || '';
            if (!v.trim()) return;
            if (p.in === 'path') path = path.replace(`{${p.name}}`, encodeURIComponent(v));
            else if (p.in === 'query') query.push(`${p.name}=${encodeURIComponent(v)}`);
            else if (p.ptype === 'json') {
                try { const parsed = JSON.parse(v); if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) extra = parsed; } catch (e) { /* shown as a field error */ }
            } else {
                const value = bodyValue(p, v);
                if (Array.isArray(value) && value.length === 0) return;
                named[p.name] = value;
            }
        });
        const target = path + (query.length ? `?${query.join('&')}` : '');
        return { url: R.base + target, body: ep.method === 'GET' ? undefined : Object.assign({}, extra, named) };
    }

    function pyLiteral(value) {
        if (value === null || value === undefined) return 'None';
        if (value === true) return 'True';
        if (value === false) return 'False';
        if (typeof value === 'number') return String(value);
        if (typeof value === 'string') return JSON.stringify(value);
        if (Array.isArray(value)) return `[${value.map(pyLiteral).join(', ')}]`;
        return `{${Object.keys(value).map((k) => `${JSON.stringify(k)}: ${pyLiteral(value[k])}`).join(', ')}}`;
    }

    function buildSnippets(ep, values) {
        const { url, body } = buildRequest(ep, values);
        const hasBody = !!body && Object.keys(body).length > 0;
        const json = hasBody ? JSON.stringify(body) : '';
        const headers = [['Authorization', `Bearer ${state.key || KEY_PLACEHOLDER}`]];
        if (ep.idem === 'required') headers.push(['Idempotency-Key', '<uuid>']);
        if (hasBody) headers.push(['Content-Type', 'application/json']);
        const curl = [
            `curl -X ${ep.method} '${url}'`,
            ...headers.map(([k, v]) => `  -H '${k}: ${v}'`),
            ...(hasBody ? [`  -d '${json.replace(/'/g, "'\\''")}'`] : []),
        ].join(' \\\n');
        const python = [
            'import requests',
            '',
            `r = requests.${ep.method.toLowerCase()}(`,
            `    "${url}",`,
            `    headers={${headers.filter(([k]) => k !== 'Content-Type').map(([k, v]) => `"${k}": "${v}"`).join(', ')}},`,
            ...(hasBody ? [`    json=${pyLiteral(body)},`] : []),
            ')',
            'print(r.status_code, r.headers.get("X-Usage-Cost"), r.json())',
        ].join('\n');
        const node = [
            `const r = await fetch("${url}", {`,
            `  method: "${ep.method}",`,
            `  headers: { ${headers.map(([k, v]) => `"${k}": "${v}"`).join(', ')} },`,
            ...(hasBody ? [`  body: JSON.stringify(${json}),`] : []),
            '});',
            'console.log(r.status, r.headers.get("X-Usage-Cost"), await r.json());',
        ].join('\n');
        return { curl, python, node };
    }

    /** The same call as the snippets, ready for fetch. A fresh Idempotency-Key is made for every send. */
    function liveRequest(ep, values) {
        const { url, body } = buildRequest(ep, values);
        const hasBody = !!body && Object.keys(body).length > 0;
        const headers = { Authorization: `Bearer ${state.key}` };
        if (ep.idem) headers['Idempotency-Key'] = window.crypto && crypto.randomUUID ? crypto.randomUUID() : `docs-${Date.now()}`;
        if (hasBody) headers['Content-Type'] = 'application/json';
        return { url, init: { method: ep.method, headers, body: hasBody ? JSON.stringify(body) : undefined } };
    }

    function limit(p, re) {
        const found = (p.constraints || []).map((c) => c.match(re)).find(Boolean);
        return found ? Number(found[1]) : undefined;
    }

    function fieldError(p, raw) {
        const v = (raw || '').trim();
        if (!v) return p.required ? (p.ptype === 'engines' ? 'Pick at least one engine' : 'Required') : '';
        if (p.ptype === 'number') {
            const n = Number(v);
            if (Number.isNaN(n)) return 'Must be a number';
            const min = limit(p, /^min (\d+)/);
            const max = limit(p, /^max (\d+)$/);
            if (min !== undefined && n < min) return `At least ${min}`;
            if (max !== undefined && n > max) return `At most ${max}`;
        }
        if (/uuid/.test(p.type || '') && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) return 'Must be a UUID';
        if (p.ptype === 'json') {
            try { const parsed = JSON.parse(v); if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return 'Must be a JSON object'; } catch (e) { return 'Not valid JSON'; }
        }
        return '';
    }

    /* ---------- Responses ---------- */

    function responsesFor(ep) {
        const ok = ep.ok;
        const required = (ep.params.find((p) => p.required) || {}).name || null;
        const statuses = [400, 401, 403].concat(ep.price === 'free' ? [] : [402], [429, 503]).sort((a, b) => a - b);
        const errors = statuses.map((status) => {
            const e = ERRORS[status];
            return {
                status, title: e.title, description: e.description,
                example: errorExample(status, e, required),
            };
        });
        return [{ status: ok.status, title: ok.title, description: ok.description, example: ok.example }].concat(errors);
    }

    /* ---------- Left: endpoint list ---------- */

    function matches(ep, q) {
        if (!q) return true;
        return [ep.label, ep.title, ep.path, ep.route, ep.tool, ep.resource, ep.description].join(' ').toLowerCase().includes(q);
    }

    function treeHtml() {
        const q = state.filter.trim().toLowerCase();
        let shown = 0;
        const html = R.families.map((fam) => {
            const list = endpoints.filter((ep) => ep.family === fam.id && matches(ep, q));
            if (fam.soon) return q ? '' : `<section class="ref-fam is-soon" style="--c:${fam.color}"><div class="ref-fam__head"><i class="dot"></i>${esc(fam.name)}<span class="ref-soon">Soon</span></div></section>`;
            if (!list.length) return '';
            shown += list.length;
            const activeHere = list.some((ep) => ep.id === state.id);
            const closed = !q && !activeHere && !!state.closed[fam.id];
            let resource = null;
            const items = list.map((ep) => {
                const head = ep.resource !== resource ? `<p class="ref-res">${esc(ep.resource)}</p>` : '';
                resource = ep.resource;
                return `${head}<a class="ref-item${ep.id === state.id ? ' is-on' : ''}" href="#${ep.id}"${ep.id === state.id ? ' aria-current="page"' : ''}><span class="t">${esc(ep.label)}</span><span class="m ${ep.method.toLowerCase()}">${ep.method}</span></a>`;
            }).join('');
            return `<section class="ref-fam${closed ? ' is-closed' : ''}" data-fam="${fam.id}" style="--c:${fam.color}"><button type="button" class="ref-fam__head" aria-expanded="${!closed}"><i class="dot"></i><span class="nm">${esc(fam.name)}</span><span class="n">${list.length}</span><i class="fa-solid fa-chevron-down chev"></i></button><div class="ref-fam__body">${items}</div></section>`;
        }).join('');
        return (q ? '' : basicsHtml()) + html + (q && !shown ? '<p class="ref-none">No endpoint matches that.</p>' : '');
    }

    const BASICS = [['envelope', 'Response shape'], ['pagination', 'Pagination'], ['jobs', 'Jobs'], ['idempotency', 'Idempotency'], ['errors', 'Errors']];

    function basicsHtml() {
        return `<section class="ref-fam ref-basics"><p class="ref-res first">Basics</p>${BASICS.map(([id, label]) => `<a class="ref-item" href="./#${id}"><span class="t">${label}</span><i class="fa-solid fa-arrow-right arr" aria-hidden="true"></i></a>`).join('')}</section>`;
    }

    function renderTree() {
        const tree = navEl.querySelector('#ref-tree');
        if (tree) tree.innerHTML = treeHtml();
    }

    function renderNav() {
        navEl.innerHTML = `<div class="ref-nav__top">
            <label class="ref-find"><i class="fa-solid fa-magnifying-glass"></i><input type="search" id="ref-filter" placeholder="Filter ${endpoints.length} endpoints" aria-label="Filter endpoints" autocomplete="off"></label>
        </div><div class="ref-tree" id="ref-tree"></div>`;
        renderTree();
        navEl.querySelector('#ref-filter').addEventListener('input', (e) => { state.filter = e.target.value; renderTree(); });
        navEl.addEventListener('click', (e) => {
            const head = e.target.closest('button.ref-fam__head');
            if (!head) return;
            const fam = head.closest('.ref-fam');
            const closed = !fam.classList.contains('is-closed');
            fam.classList.toggle('is-closed', closed);
            head.setAttribute('aria-expanded', String(!closed));
            state.closed[fam.dataset.fam] = closed;
        });
    }

    /* ---------- Middle: documentation ---------- */

    function paramRow(p) {
        const chips = [];
        if (p.ptype === 'engines') R.engines.forEach((e) => chips.push(`<span class="ref-chip">${esc(e.id)}</span>`));
        else if (p.options) p.options.filter(Boolean).forEach((o) => chips.push(`<span class="ref-chip">${esc(o)}</span>`));
        (p.constraints || []).forEach((c) => chips.push(`<span class="ref-chip c">${esc(c)}</span>`));
        return `<div class="ref-row"><div class="ref-row__name"><code>${esc(p.name)}</code><div class="ref-row__meta"><span>${esc(p.type || p.ptype)}</span><span class="${p.required ? 'req' : 'opt'}">${p.required ? 'required' : 'optional'}</span></div></div><div class="ref-row__body"><p>${tick(p.description || '')}</p>${chips.length ? `<div class="ref-chips">${chips.join('')}</div>` : ''}</div></div>`;
    }

    function headerRows(ep) {
        const rows = [`<div class="ref-row"><div class="ref-row__name"><code>Authorization</code><div class="ref-row__meta"><span>string</span><span class="req">required</span></div></div><div class="ref-row__body"><p>${tick(`Bearer <key>. The key needs the \`${ep.scope}\` scope: ${SCOPE_NOTE[ep.scope]}`)}</p></div></div>`];
        if (ep.idem) {
            const need = ep.idem === 'required';
            rows.push(`<div class="ref-row"><div class="ref-row__name"><code>Idempotency-Key</code><div class="ref-row__meta"><span>string</span><span class="${need ? 'req' : 'opt'}">${ep.idem}</span></div></div><div class="ref-row__body"><p>${need ? 'A unique value per call, such as a UUID. Repeat it to retry safely: the same key never charges twice.' : 'Send a unique value to make retries safe. The same key never charges twice.'}</p></div></div>`);
        }
        return rows.join('');
    }

    function pricingHtml(ep) {
        if (ep.price === 'free') return '';
        let body = `<p>${esc(priceOf(ep))}. The response carries the cost in <code class="inl">meta.cost</code>, and <code class="inl">POST /v1/wallet/quote</code> prices a call before you send it.</p>`;
        if (ep.price === 'tiers') {
            const rows = [1, 2, 3].map((t) => `<div class="ref-tier"><span>${R.engines.filter((e) => e.tier === t).map((e) => esc(e.label)).join(', ')}</span><span>${money(R.tiers[t])} / answer</span></div>`).join('');
            body = `<p>A run is billed per answer, by engine. It is charged when accepted, and answers that are not delivered are refunded when the run ends.</p><div class="ref-tiers">${rows}</div>`;
        }
        return `<section class="ref-sec" id="ref-s-pricing"><h2>Pricing</h2>${body}</section>`;
    }

    function paramSections(ep) {
        return [['path', 'Path parameters'], ['query', 'Query parameters'], ['body', 'Body parameters']].map(([where, title]) => {
            const list = ep.params.filter((p) => p.in === where);
            return list.length ? `<section class="ref-sec" id="ref-s-${where}"><h2>${title}<small>${list.length}</small></h2>${list.map(paramRow).join('')}</section>` : '';
        }).join('');
    }

    const statusClass = (s) => (s < 300 ? 's2' : s < 500 ? 's4' : 's5');

    function responsesHtml(ep) {
        const list = responsesFor(ep);
        const rows = list.map((r) => `<div class="ref-row"><div class="ref-row__name"><span class="ref-sc ${statusClass(r.status)}"><i></i>${r.status}</span><div class="ref-row__meta"><span>${esc(r.title)}</span></div></div><div class="ref-row__body"><p>${tick(r.description)}</p></div></div>`).join('');
        return `<section class="ref-sec" id="ref-s-responses"><h2>Responses<small>${list.length}</small></h2><p>The sample body for each status sits beside the request, so you can compare them with the call.</p>${rows}</section>`;
    }

    function pagerHtml(ep) {
        const i = order.indexOf(ep);
        const card = (e, dir) => (e ? `<a class="ref-pg ${dir}" href="#${e.id}"><small>${dir === 'prev' ? 'Previous' : 'Next'}</small><b>${esc(e.title)}</b><span><i class="http-m ${e.method.toLowerCase()}">${e.method}</i>${esc(e.path)}</span></a>` : '<span></span>');
        return `<nav class="ref-pager" aria-label="More endpoints">${card(order[i - 1], 'prev')}${card(order[i + 1], 'next')}</nav>`;
    }

    function jumpHtml(ep) {
        const firstParams = ['path', 'query', 'body'].find((w) => ep.params.some((p) => p.in === w));
        const items = [ep.price === 'free' ? null : ['ref-s-pricing', 'Pricing'], ['ref-s-headers', 'Headers'], firstParams ? [`ref-s-${firstParams}`, 'Parameters'] : null, ['ref-s-responses', 'Responses']].filter(Boolean);
        return `<nav class="ref-jump" aria-label="On this endpoint">${items.map(([id, label]) => `<button type="button" data-jump="${id}">${label}</button>`).join('')}</nav>`;
    }

    function mobileSelect() {
        const groups = R.families.filter((f) => !f.soon).map((f) => `<optgroup label="${esc(f.name)}">${endpoints.filter((e) => e.family === f.id).map((e) => `<option value="${e.id}"${e.id === state.id ? ' selected' : ''}>${esc(e.method)} ${esc(e.label)}</option>`).join('')}</optgroup>`).join('');
        return `<div class="ref-mobile"><select class="ref-select" aria-label="Choose an endpoint">${groups}</select></div>`;
    }

    function renderDoc() {
        const ep = byId[state.id];
        const fam = familyOf[ep.family];
        // Only what a customer needs before calling: what it costs, and whether the answer arrives later.
        const tags = [
            `<span class="ref-tag${ep.price === 'free' ? '' : ' is-paid'}">${esc(priceOf(ep))}</span>`,
            ep.job ? '<span class="ref-tag is-job">Runs in the background</span>' : '',
        ].join('');
        const path = esc(ep.path).replace(/\{(\w+)\}/g, '<span class="p">{$1}</span>');
        docEl.innerHTML = `${mobileSelect()}<article>
            <header class="ref-head" style="--c:${fam.color}">
                <nav class="ref-crumb" aria-label="Breadcrumb" style="--c:${fam.color}"><i class="dot"></i><span>${esc(fam.name)}</span><span class="sep">/</span><span>${esc(ep.resource)}</span><span class="sep">/</span><span class="here">${esc(ep.title)}</span></nav>
                <h1 class="ref-title">${esc(ep.title)}</h1>
                <p class="ref-lede">${tick(ep.description)}</p>
                <div class="ref-bar"><span class="http-m ${ep.method.toLowerCase()}">${ep.method}</span><code>${path}</code><button type="button" class="ref-copy" data-copy-text="${esc(`${ep.method} ${R.base}${ep.path}`)}"><i class="fa-regular fa-copy"></i><span>Copy</span></button>${tryButton(ep)}</div>
                <div class="ref-tags">${tags}</div>
            </header>
            ${jumpHtml(ep)}
            ${pricingHtml(ep)}
            <section class="ref-sec" id="ref-s-headers"><h2>Headers<small>${ep.idem ? 2 : 1}</small></h2>${headerRows(ep)}</section>
            ${paramSections(ep)}
            ${responsesHtml(ep)}
            ${pagerHtml(ep)}
        </article>`;
        document.title = `${ep.title} | MoltMentions Docs`;
    }

    /* ---------- Right: try it ---------- */

    function fieldHtml(p, values) {
        const id = `f-${p.name}`;
        const v = values[p.name] || '';
        const full = ['engines', 'list', 'multi', 'textarea', 'json'].indexOf(p.ptype) >= 0;
        const label = `<label class="try-label" for="${id}">${esc(p.label || p.name)}${p.required ? '<span class="req">*</span>' : ''}<span class="hint">${p.in}</span></label>`;
        let control;
        if (p.ptype === 'engines') {
            const on = splitCsv(v);
            control = `<div class="try-engines" id="${id}" data-engines="${esc(p.name)}">${R.engines.map((e) => `<button type="button" class="try-eng" data-engine="${e.id}" aria-pressed="${on.indexOf(e.id) >= 0}">${engineMark(e.id)}${esc(e.label)}</button>`).join('')}</div>`;
        } else if (p.ptype === 'select') {
            control = `<select class="try-sel" id="${id}" data-field="${esc(p.name)}">${(p.options || []).map((o) => `<option value="${esc(o)}"${o === v ? ' selected' : ''}>${o ? esc(o) : 'Any'}</option>`).join('')}</select>`;
        } else if (full) {
            control = `<textarea class="try-ta" id="${id}" data-field="${esc(p.name)}" rows="${p.ptype === 'json' ? 4 : 3}" spellcheck="false" placeholder="${esc(p.placeholder || (p.ptype === 'json' ? '{ }' : 'One per line'))}">${esc(v)}</textarea>`;
        } else {
            control = `<input class="try-in" id="${id}" data-field="${esc(p.name)}" type="text" spellcheck="false" autocomplete="off" value="${esc(v)}" placeholder="${esc(p.placeholder || '')}"${p.ptype === 'number' ? ' inputmode="numeric"' : ''}>`;
        }
        return `<div class="try-field${full ? ' is-full' : ''}" data-param="${esc(p.name)}">${label}${control}<p class="try-err" hidden></p></div>`;
    }

    const costText = (ep) => (ep.price === 'free' ? '' : ep.price === 'tiers' ? `from ${money(R.tiers[3])} / answer` : ep.priceText);

    function tryLabel(ep) {
        if (state.busy) return 'Sending';
        if (state.armed) return `Confirm, charged ${costText(ep)}`;
        return 'Try it';
    }

    /** The Try it button sits beside the endpoint, as in other API docs; the panel on the right keeps the cost and the fields. */
    function tryButton(ep) {
        const label = state.armed ? 'Confirm and send' : tryLabel(ep);
        const title = state.armed ? `This call is charged ${costText(ep)}. Press again to send it.` : 'Send this request with your API key';
        return `<button type="button" class="ref-trybtn${state.armed ? ' is-armed' : ''}" data-try data-try-main title="${esc(title)}"${state.busy ? ' disabled' : ''}><i class="fa-solid fa-play" aria-hidden="true"></i><span>${esc(label)}</span></button>`;
    }

    function priceBar(ep) {
        const note = ep.price === 'free' ? `Free<b>${esc(ep.scope)}</b>` : `Charged<b>${esc(costText(ep))}</b>`;
        const hint = state.armed ? `<span class="try-armed">Press Try it again to send. This call is charged.</span>` : '';
        return `<div class="try-bar"><span class="try-title">Request</span><span class="try-price">${note}</span>${hint}</div>`;
    }

    function renderBar() {
        const ep = byId[state.id];
        const bar = tryEl.querySelector('.try-bar');
        if (bar) bar.outerHTML = priceBar(ep);
        const main = docEl.querySelector('[data-try-main]');
        if (main) main.outerHTML = tryButton(ep);
    }

    function renderOut() {
        const out = document.getElementById('try-out');
        if (!out) return;
        const ep = byId[state.id];
        const sn = buildSnippets(ep, valuesFor(ep));
        const langs = [['curl', 'cURL', 'shell', sn.curl], ['python', 'Python', 'python', sn.python], ['node', 'Node.js', 'js', sn.node]];
        const cur = langs.find((l) => l[0] === state.tab) || langs[0];
        const tabs = langs.map((l) => `<button type="button" role="tab" class="code-tab" data-tab="${l[0]}" aria-selected="${l[0] === cur[0]}">${l[1]}</button>`).join('');
        const list = responsesFor(ep);
        if (!list.some((r) => r.status === state.status)) state.status = list[0].status;
        const live = state.live;
        const showLive = !!live && state.showLive;
        const resp = list.find((r) => r.status === state.status);
        const liveTab = live ? `<button type="button" role="tab" class="rs-tab live ${live.error ? 's5' : statusClass(live.status)}" data-rstatus="live" aria-selected="${showLive}"><i></i>Live</button>` : '';
        const rtabs = liveTab + list.map((r) => `<button type="button" role="tab" class="rs-tab ${statusClass(r.status)}" data-rstatus="${r.status}" aria-selected="${!showLive && r.status === state.status}"><i></i>${r.status}</button>`).join('');
        const copy = '<button type="button" class="mcp-btn" data-copy><i class="fa-regular fa-copy"></i> <span>Copy</span></button>';
        let heading = esc(resp.title);
        let code = highlight(JSON.stringify(resp.example, null, 2), 'json');
        let note = `${tick(resp.description)} This is a sample. Press Try it to send the request with your key.`;
        if (showLive && live.error) {
            heading = 'No answer';
            code = esc('The request did not reach the API.');
            note = 'The browser could not reach the API from this page (offline, or the request was blocked). Run the cURL above in a terminal instead.';
        } else if (showLive) {
            heading = `${live.status} in ${live.ms} ms${live.cost ? `, cost ${esc(live.cost)}` : ''}`;
            code = highlight(live.text, 'json');
            note = 'The live answer from the API, sent with your key.';
        }
        out.innerHTML = `<div class="mcp-code"><div class="mcp-code-head"><div class="code-tabs" role="tablist" aria-label="Language">${tabs}</div>${copy}</div><pre><code>${highlight(cur[3], cur[2])}</code></pre></div><p class="try-note">Edit the fields above and the request updates. Swap in a key from your API keys page.</p>`;
        const resOut = document.getElementById('resp-out');
        if (resOut) resOut.innerHTML = `<div class="try-bar"><span class="try-title">Response</span><span class="try-price">${heading}</span></div><div class="mcp-code"><div class="mcp-code-head"><div class="rs-tabs" role="tablist" aria-label="Status">${rtabs}</div>${copy}</div><pre><code>${code}</code></pre></div><p class="try-note">${note}</p>`;
        tryEl.querySelectorAll('.rs-tabs, .code-tabs').forEach((el) => el.classList.toggle('is-scroll', el.scrollWidth > el.clientWidth + 1));
    }

    /** Marks every invalid field and returns how many there are. */
    function showErrors() {
        const ep = byId[state.id];
        const values = valuesFor(ep);
        let bad = 0;
        ep.params.forEach((p) => {
            const field = tryEl.querySelector(`[data-param="${p.name}"]`);
            if (!field) return;
            const msg = fieldError(p, values[p.name]);
            const el = field.querySelector('.try-err');
            el.textContent = msg;
            el.hidden = !msg;
            if (msg) bad += 1;
        });
        return bad;
    }

    function keyError(msg) {
        const el = tryEl.querySelector('#key-err');
        if (!el) return;
        el.textContent = msg;
        el.hidden = !msg;
    }

    const hasRealKey = () => !!state.key && state.key !== KEY_PLACEHOLDER && !/YOUR_KEY/.test(state.key);

    /** Try it: checks the form, asks once more before a paid call, then sends the request. */
    async function sendTry() {
        const ep = byId[state.id];
        if (state.busy) return;
        const bad = showErrors();
        keyError(hasRealKey() ? '' : 'Add your API key to send');
        if (bad || !hasRealKey()) {
            tryEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            return;
        }
        window.clearTimeout(state.armTimer);
        if (ep.price !== 'free' && !state.armed) {
            state.armed = true;
            state.armTimer = window.setTimeout(() => { state.armed = false; renderBar(); }, 6000);
            renderBar();
            return;
        }
        state.armed = false;
        state.busy = true;
        renderBar();
        const id = ep.id;
        const started = performance.now();
        let result;
        try {
            const { url, init } = liveRequest(ep, valuesFor(ep));
            const res = await fetch(url, init);
            const raw = await res.text();
            let text = raw;
            try { text = JSON.stringify(JSON.parse(raw), null, 2); } catch (e) { /* not JSON: show it as it came */ }
            result = { status: res.status, ms: Math.round(performance.now() - started), cost: res.headers.get('X-Usage-Cost'), text };
        } catch (err) {
            result = { error: true };
        }
        state.busy = false;
        if (state.id !== id) return;
        state.live = result;
        state.showLive = true;
        renderBar();
        renderOut();
    }

    function renderTry() {
        const ep = byId[state.id];
        const values = valuesFor(ep);
        const keyField = `<div class="try-field"><label class="try-label" for="f-key">API key<span class="req">*</span><span class="hint">header</span></label><input class="try-in" id="f-key" data-key type="text" spellcheck="false" autocomplete="off" value="${esc(state.key)}"><p class="try-err" id="key-err" hidden></p></div>`;
        tryEl.innerHTML = `<section class="try-card" aria-label="Request">${priceBar(ep)}<div class="try-form">${keyField}${ep.params.map((p) => fieldHtml(p, values)).join('')}</div><div class="try-out" id="try-out"></div></section><section class="try-card" aria-label="Response"><div class="try-out" id="resp-out"></div></section>`;
        renderOut();
        showErrors();
    }

    /* ---------- Events ---------- */

    function bind() {
        docEl.addEventListener('click', (e) => {
            const jump = e.target.closest('[data-jump]');
            if (jump) {
                const target = document.getElementById(jump.dataset.jump);
                if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                return;
            }
            const copy = e.target.closest('[data-copy]');
            if (copy) copyText(copy.closest('.mcp-code').querySelector('code').textContent, copy);
            const bar = e.target.closest('[data-copy-text]');
            if (bar) copyText(bar.dataset.copyText, bar);
            if (e.target.closest('[data-try]')) sendTry();
        });
        docEl.addEventListener('change', (e) => {
            if (e.target.matches('.ref-select')) location.hash = e.target.value;
        });

        tryEl.addEventListener('input', (e) => {
            const ep = byId[state.id];
            if (e.target.matches('[data-key]')) state.key = e.target.value;
            else if (e.target.matches('[data-field]')) valuesFor(ep)[e.target.dataset.field] = e.target.value;
            else return;
            if (state.armed) { state.armed = false; window.clearTimeout(state.armTimer); renderBar(); }
            keyError('');
            renderOut();
            showErrors();
        });
        tryEl.addEventListener('click', (e) => {
            const ep = byId[state.id];
            const eng = e.target.closest('[data-engine]');
            if (eng) {
                const wrap = eng.closest('[data-engines]');
                const values = valuesFor(ep);
                const list = splitCsv(values[wrap.dataset.engines]);
                const at = list.indexOf(eng.dataset.engine);
                if (at >= 0) list.splice(at, 1); else list.push(eng.dataset.engine);
                values[wrap.dataset.engines] = R.engines.map((x) => x.id).filter((id) => list.indexOf(id) >= 0).join(',');
                eng.setAttribute('aria-pressed', String(at < 0));
                renderOut();
                showErrors();
                return;
            }
            const tab = e.target.closest('[data-tab]');
            if (tab) {
                state.tab = tab.dataset.tab;
                writeStore(LANG_KEY, state.tab);
                renderOut();
                return;
            }
            const go = e.target.closest('[data-try]');
            if (go) {
                sendTry();
                return;
            }
            const rs = e.target.closest('[data-rstatus]');
            if (rs) {
                if (rs.dataset.rstatus === 'live') state.showLive = true;
                else { state.status = Number(rs.dataset.rstatus); state.showLive = false; }
                renderOut();
                return;
            }
            const copy = e.target.closest('[data-copy]');
            if (copy) copyText(copy.closest('.mcp-code').querySelector('code').textContent, copy);
        });
    }

    /* ---------- Routing ---------- */

    function route() {
        let id = '';
        try { id = decodeURIComponent((location.hash || '').slice(1)); } catch (e) { id = ''; }
        const next = byId[id] ? id : DEFAULT_OP;
        if (next !== state.id) window.scrollTo(0, 0);
        state.id = next;
        state.status = null;
        state.live = null;
        state.showLive = false;
        state.armed = false;
        window.clearTimeout(state.armTimer);
        renderTree();
        renderDoc();
        renderTry();
    }

    const saved = readStore(LANG_KEY);
    if (saved === 'python' || saved === 'node' || saved === 'curl') state.tab = saved;
    renderNav();
    bind();
    window.addEventListener('hashchange', route);
    route();
})();
