document.addEventListener('DOMContentLoaded', () => {
    mountDocsShell();

    // Code tab switching (.tab-btn / .tab-pane pattern used in API reference pages)
    document.querySelectorAll('.code-tabs').forEach(function(tabGroup) {
        tabGroup.querySelectorAll('.tab-btn').forEach(function(btn) {
            btn.addEventListener('click', function() {
                var tab = btn.getAttribute('data-tab');
                tabGroup.querySelectorAll('.tab-btn').forEach(function(b) { b.classList.remove('active'); });
                tabGroup.querySelectorAll('.tab-pane').forEach(function(p) { p.classList.remove('active'); });
                btn.classList.add('active');
                tabGroup.querySelector('.tab-pane[data-tab="' + tab + '"]').classList.add('active');
            });
        });
    });

    // Ensure scroll to top on page load unless navigating to a specific hash
    if ('scrollRestoration' in history) {
        history.scrollRestoration = 'manual';
    }
    if (!window.location.hash) {
        window.scrollTo(0, 0);
    }

    // Theme Toggle Logic
    const themeToggleBtn = document.getElementById('theme-toggle');
    const themeIcon = document.getElementById('theme-icon');
    const htmlEl = document.documentElement;

    // Check for saved theme or default to dark
    const savedTheme = localStorage.getItem('theme') || 'dark';
    htmlEl.setAttribute('data-theme', savedTheme);
    updateThemeIcon(savedTheme);

    themeToggleBtn.addEventListener('click', () => {
        const currentTheme = htmlEl.getAttribute('data-theme');
        const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
        
        htmlEl.setAttribute('data-theme', newTheme);
        localStorage.setItem('theme', newTheme);
        updateThemeIcon(newTheme);
    });

    function updateThemeIcon(theme) {
        if (theme === 'dark') {
            themeIcon.classList.remove('fa-moon');
            themeIcon.classList.add('fa-sun');
        } else {
            themeIcon.classList.remove('fa-sun');
            themeIcon.classList.add('fa-moon');
        }
    }

    // Search with live suggestions: scroll to a matching heading
    const searchInput = document.querySelector('.search-bar input');
    if (searchInput) {
        // container for suggestions
        const suggestions = document.createElement('div');
        suggestions.className = 'search-suggestions';
        searchInput.parentElement.appendChild(suggestions);

        const getHeadings = () => {
            const nodes = [];
            document.querySelectorAll('.content-section h2, .content-section h3, .doc-page-body h1, .doc-page-body h2')
                .forEach(h => {
                    const text = h.textContent.trim();
                    if (!text) return;
                    nodes.push({
                        text,
                        element: h
                    });
                });
            return nodes;
        };

        const headings = getHeadings();

        // Lightweight cross-page index
        const docsIndex = docsSearchEntries();

        const clearSuggestions = () => {
            suggestions.innerHTML = '';
            suggestions.style.display = 'none';
        };

        const scrollToElement = (el) => {
            const rect = el.getBoundingClientRect();
            const offsetTop = rect.top + window.scrollY - 80;
            window.scrollTo({ top: offsetTop, behavior: 'smooth' });
        };

        searchInput.addEventListener('input', () => {
            const query = searchInput.value.trim().toLowerCase();
            if (!query) {
                clearSuggestions();
                return;
            }

            const localMatches = headings
                .filter(h => h.text.toLowerCase().includes(query))
                .map(h => ({
                    label: h.text,
                    type: 'section',
                    onSelect: () => scrollToElement(h.element)
                }));

            const path = window.location.pathname.split('/').pop() || 'index.html';

            const globalMatches = docsIndex
                .filter(d =>
                    (d.title.toLowerCase().includes(query) ||
                     d.terms.toLowerCase().includes(query))
                )
                .filter(d => !path.endsWith(d.url.split('#')[0])) // avoid duplicate current page entry
                .map(d => ({
                    label: d.title,
                    type: 'page',
                    onSelect: () => {
                        clearSuggestions();
                        window.location.href = d.url;
                    }
                }));

            const allMatches = [...localMatches, ...globalMatches].slice(0, 7);

            if (!allMatches.length) {
                clearSuggestions();
                return;
            }

            suggestions.innerHTML = '';
            allMatches.forEach(match => {
                const item = document.createElement('button');
                item.type = 'button';
                item.className = 'search-suggestion-item';
                item.textContent = match.label;
                if (match.type === 'page') {
                    item.dataset.type = 'page';
                }
                item.addEventListener('click', match.onSelect);
                suggestions.appendChild(item);
            });
            suggestions.style.display = 'block';
        });

        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                clearSuggestions();
                searchInput.blur();
                return;
            }
            if (e.key === 'Enter') {
                const first = suggestions.querySelector('.search-suggestion-item');
                if (first) {
                    first.click();
                    e.preventDefault();
                }
            }
        });

        document.addEventListener('click', (e) => {
            if (!suggestions.contains(e.target) && e.target !== searchInput) {
                clearSuggestions();
            }
        });
    }

    // ScrollSpy for "On this page": follow whatever element each link points to (a section or a
    // heading inside one), so the highlight moves even when many headings share one section.
    const tocItems = Array.from(document.querySelectorAll('.toc-link')).map(link => {
        let id = (link.getAttribute('href') || '').slice(1);
        try { id = decodeURIComponent(id); } catch (e) { /* keep the raw id */ }
        return { link, el: id ? document.getElementById(id) : null };
    }).filter(item => item.el);

    if (tocItems.length) {
        const TOC_OFFSET = 120; // a heading counts as current once it passes this far below the top
        let tocActive = null;
        let tocTicking = false;

        const updateToc = () => {
            tocTicking = false;
            const tops = tocItems.map(item => item.el.getBoundingClientRect().top);
            let current = 0;
            for (let i = 0; i < tocItems.length; i++) {
                if (tops[i] <= TOC_OFFSET && (tops[current] > TOC_OFFSET || tops[i] >= tops[current])) current = i;
            }
            // Short last sections never reach the offset: at the very bottom, the last visible one wins.
            const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
            if (atBottom) {
                for (let i = tocItems.length - 1; i >= 0; i--) {
                    if (tops[i] < window.innerHeight) { current = i; break; }
                }
            }
            const next = tocItems[current].link;
            if (next === tocActive) return;
            tocActive = next;
            tocItems.forEach(item => item.link.classList.toggle('active', item.link === next));

            // Long lists scroll inside the sidebar; keep the current link in view there.
            const box = next.closest('.sticky-top');
            if (box && box.scrollHeight > box.clientHeight) {
                const linkRect = next.getBoundingClientRect();
                const boxRect = box.getBoundingClientRect();
                if (linkRect.top < boxRect.top || linkRect.bottom > boxRect.bottom) {
                    box.scrollTop += (linkRect.top - boxRect.top) - box.clientHeight / 2;
                }
            }
        };
        // A short timer rather than requestAnimationFrame: frames pause in background tabs.
        const requestToc = () => {
            if (!tocTicking) { tocTicking = true; window.setTimeout(updateToc, 40); }
        };
        window.addEventListener('scroll', requestToc, { passive: true });
        window.addEventListener('resize', requestToc);
        window.addEventListener('load', requestToc);
        updateToc();
    }

    // Smooth scroll for anchors
    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
        anchor.addEventListener('click', function (e) {
            const targetId = this.getAttribute('href');
            if (targetId === '#') return;
            
            const targetElement = document.querySelector(targetId);
            if (targetElement) {
                e.preventDefault();
                const offsetTop = targetElement.getBoundingClientRect().top + window.scrollY - 80;
                window.scrollTo({
                    top: offsetTop,
                    behavior: 'smooth'
                });
            }
        });
    });

    // "Was this page helpful?" feedback (no storage)
    document.querySelectorAll('.content-footer').forEach(footer => {
        const textEl = footer.querySelector('p');
        const buttons = footer.querySelectorAll('.btn-icon');
        if (!textEl || buttons.length < 2) return;

        const [yesBtn, noBtn] = buttons;

        const handleClick = (helpful) => {
            textEl.textContent = helpful
                ? 'Thanks for your feedback!'
                : 'Thanks for your feedback — we’ll use this to improve.';

            [yesBtn, noBtn].forEach(btn => {
                btn.disabled = true;
                btn.classList.add('feedback-submitted');
            });
        };

        yesBtn.addEventListener('click', () => handleClick(true));
        noBtn.addEventListener('click', () => handleClick(false));
    });

    // Sidebar Resizer logic
    const sidebar = document.getElementById('sidebar');
    const resizer = document.getElementById('sidebar-resizer');
    
    // Desktop Sidebar Toggle
    const desktopSidebarToggle = document.getElementById('desktop-sidebar-toggle');
    if (desktopSidebarToggle && sidebar) {
        desktopSidebarToggle.addEventListener('click', () => {
            sidebar.classList.toggle('collapsed');
            if (resizer) {
                resizer.classList.toggle('collapsed');
            }
        });
    }

    if (sidebar && resizer) {
        let isResizing = false;

        resizer.addEventListener('mousedown', (e) => {
            isResizing = true;
            document.body.style.cursor = 'col-resize';
            resizer.classList.add('dragging');
            e.preventDefault();
        });

        document.addEventListener('mousemove', (e) => {
            if (!isResizing) return;
            const containerOffsetLeft = sidebar.parentElement.getBoundingClientRect().left;
            let newWidth = e.clientX - containerOffsetLeft;
            
            if (newWidth < 200) newWidth = 200;
            if (newWidth > 600) newWidth = 600;
            
            sidebar.style.width = newWidth + 'px';
        });

        document.addEventListener('mouseup', () => {
            if (isResizing) {
                isResizing = false;
                document.body.style.cursor = '';
                resizer.classList.remove('dragging');
            }
        });
    }
});

/*
 * Docs navigation: one generated sidebar for every page.
 *
 * Every page loads this script, so the sidebar is built here from DOCS_TREE instead of being copied
 * into each HTML file. To add or move a page, edit the tree below (hrefs are relative to the repo
 * root); the groups, the active-page highlight and the mobile drawer all follow from it.
 */

/** Folder script.js is served from. Every nav href resolves against it, so nested pages need no ../ prefixes. */
const DOCS_BASE_URL = new URL('./', (document.currentScript && document.currentScript.src) || window.location.href).href;

const DOCS_APP_SIGNUP_URL = 'https://app.thrivestack.ai/auth/moltmentions/sign-up';

/** The wordmark: "Molt" in the text colour, "Mentions" in the brand orange (styled in styles.css). */
function docsWordmark(extraClass = '') {
    return `<span class="docs-logo docs-logo--moltmentions${extraClass ? ` ${extraClass}` : ''}">Molt<span class="docs-logo__accent">Mentions</span></span>`;
}

/** The header logo links to the docs home. */
function docsApplyHeaderLogo() {
    const link = document.querySelector('.top-nav .nav-left > a.logo');
    if (!link) return;
    link.setAttribute('href', new URL('index.html', DOCS_BASE_URL).href);
    link.innerHTML = docsWordmark('docs-header-logo');
}

const docsLeaf = (title, href, badge) => ({ title, href, badge });
const docsGroup = (title, children) => ({ title, children });

const DOCS_TREE = [
    docsLeaf('Overview', 'index.html'),
    docsGroup('Get started', [
        docsLeaf('Quickstart', 'get-started/quickstart.html'),
        docsLeaf('Authentication', 'get-started/authentication.html'),
        docsLeaf('Billing and balance', 'get-started/billing.html'),
    ]),
    docsGroup('API reference', [
        docsLeaf('Overview', 'api/index.html'),
        docsLeaf('Brand', 'api/brand.html'),
        docsLeaf('Prompts', 'api/prompts.html'),
        docsLeaf('Runs and answers', 'api/runs.html'),
        docsLeaf('Metrics and sources', 'api/metrics.html'),
        docsLeaf('Recommendations', 'api/recommendations.html'),
        docsLeaf('Audits', 'api/audits.html'),
        docsLeaf('Wallet', 'api/wallet.html'),
    ]),
    docsGroup('MCP', [
        docsLeaf('Introduction', 'mcp/introduction.html'),
        docsLeaf('Setup', 'mcp/setup.html'),
        docsLeaf('Use Cases', 'mcp/use-cases.html'),
        docsLeaf('Prompts', 'mcp/prompts.html'),
        docsLeaf('Tools', 'mcp/tools.html'),
        docsLeaf('Changelog', 'mcp/changelog.html'),
    ]),
];

/** Search entries for the header box: every page in the tree, found by title or by its group. */
function docsSearchEntries() {
    const entries = [];
    const walk = (nodes, group) => nodes.forEach((node) => {
        if (node.children) return walk(node.children, node.title);
        entries.push({ title: group ? `${group}: ${node.title}` : node.title, url: node.href, terms: `${group} ${node.title}`.toLowerCase() });
    });
    walk(DOCS_TREE, '');
    return entries;
}


const DOCS_NAV_STORE_KEY = 'docs_nav_state';

const docsEsc = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const docsSlug = (value) => String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** A directory URL is served by its index.html, so compare paths with that filled in. */
const docsNormalizePath = (path) => (path.endsWith('/') ? `${path}index.html` : path);
const docsLeafPath = (leaf) => new URL(leaf.href, DOCS_BASE_URL).pathname;

function docsHasActive(node, activePath) {
    return node.children ? node.children.some((child) => docsHasActive(child, activePath)) : docsLeafPath(node) === activePath;
}

/** Open/closed choices the reader made by hand, as { groupId: boolean }. The group holding the current page always opens. */
function docsReadNavState() {
    try {
        const saved = JSON.parse(localStorage.getItem(DOCS_NAV_STORE_KEY) || '{}');
        return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
    } catch (_) {
        return {};
    }
}

function docsWriteNavState(saved) {
    try {
        localStorage.setItem(DOCS_NAV_STORE_KEY, JSON.stringify(saved));
    } catch (_) { /* storage unavailable: the nav still works, it just forgets */ }
}

function docsRenderLeaf(leaf, activePath) {
    const url = new URL(leaf.href, DOCS_BASE_URL);
    const active = url.pathname === activePath;
    const badge = leaf.badge ? `<span class="time-badge${leaf.badge === 'Beta' ? ' time-badge--beta' : ''}">${docsEsc(leaf.badge)}</span>` : '';
    return `<a class="docs-nav__link${active ? ' is-active' : ''}" href="${docsEsc(url.href)}"${active ? ' aria-current="page"' : ''}><span>${docsEsc(leaf.title)}</span>${badge}</a>`;
}

function docsRenderNodes(nodes, state, parentId) {
    return nodes.map((node) => {
        if (!node.children) return docsRenderLeaf(node, state.activePath);
        const id = parentId ? `${parentId}/${node.title}` : node.title;
        const open = docsHasActive(node, state.activePath) || state.saved[id] === true;
        const panelId = `docs-nav-panel-${docsSlug(id)}`;
        return `<div class="docs-nav__group">
            <button type="button" class="docs-nav__toggle" data-group="${docsEsc(id)}" aria-expanded="${open}" aria-controls="${panelId}"><span>${docsEsc(node.title)}</span><i class="fa-solid fa-chevron-right docs-nav__chev" aria-hidden="true"></i></button>
            <div class="docs-nav__panel" id="${panelId}"${open ? '' : ' hidden'}>${docsRenderNodes(node.children, state, id)}</div>
        </div>`;
    }).join('');
}

/** Hamburger opens the sidebar as a drawer on narrow screens, where it is otherwise hidden. */
function docsBindMobileDrawer() {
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
    window.matchMedia('(min-width: 769px)').addEventListener('change', (e) => { if (e.matches) setOpen(false); });
}

function mountDocsShell() {
    const sidebar = document.getElementById('sidebar');
    if (!sidebar || sidebar.dataset.docsNav === '1') return;

    const state = { activePath: docsNormalizePath(window.location.pathname || ''), saved: docsReadNavState() };
    sidebar.innerHTML = `<nav class="docs-nav" aria-label="Documentation">
        <div class="docs-nav__tree">${docsRenderNodes(DOCS_TREE, state, '')}</div>
        <a class="docs-nav__signin" href="${DOCS_APP_SIGNUP_URL}" target="_blank" rel="noopener noreferrer">Get API key</a>
    </nav>`;
    sidebar.dataset.docsNav = '1';
    docsApplyHeaderLogo();
    document.documentElement.classList.add('docs-nav-on');

    sidebar.addEventListener('click', (e) => {
        const toggle = e.target.closest('.docs-nav__toggle');
        if (!toggle) return;
        const open = toggle.getAttribute('aria-expanded') !== 'true';
        toggle.setAttribute('aria-expanded', String(open));
        document.getElementById(toggle.getAttribute('aria-controls')).hidden = !open;
        docsWriteNavState({ ...docsReadNavState(), [toggle.dataset.group]: open });
    });

    docsBindMobileDrawer();

    const active = sidebar.querySelector('.docs-nav__link.is-active');
    if (active) sidebar.scrollTop = Math.max(0, active.offsetTop - sidebar.clientHeight / 3);
}
