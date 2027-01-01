/* ============================================================================
   DCodex Page Loader
   - Instant, sleek, zero-glow loading overlay on every page open & navigation
   - Waits for auth-guard confirmation on protected pages (no blank flash)
   - Handles browser back-button (bfcache pageshow) so loader never gets stuck
   ============================================================================ */

const LOADER_ID = 'dcodex-page-loader';
let loaderInit = false;

function ensureLoaderElement() {
    let el = document.getElementById(LOADER_ID);
    if (!el && document.body) {
        el = document.createElement('div');
        el.id = LOADER_ID;
        el.className = 'dcodex-page-loader';
        el.setAttribute('role', 'status');
        el.setAttribute('aria-live', 'polite');
        el.setAttribute('aria-label', 'Loading DCodex');
        el.innerHTML = `
            <div class="dpl-inner">
                <img src="/img/dcodex-logo.png" alt="DCodex" class="dpl-logo">
                <div class="dpl-track" aria-hidden="true"><div class="dpl-bar"></div></div>
                <span class="dpl-text">LOADING</span>
            </div>
        `;
        document.body.prepend(el);
    }
    return el;
}

export function showPageLoader(label = 'LOADING') {
    const el = ensureLoaderElement();
    if (!el) return;
    const textEl = el.querySelector('.dpl-text');
    if (textEl) textEl.textContent = label;
    el.classList.remove('is-hidden');
}

export function hidePageLoader() {
    const el = document.getElementById(LOADER_ID);
    if (!el) return;
    el.classList.add('is-hidden');
}

export function initPageLoader({ waitForAuth = false } = {}) {
    if (loaderInit) return;
    loaderInit = true;

    const el = ensureLoaderElement();
    if (!el) return;

    const startTime = performance.now();
    const minDisplayMs = 260;
    let dismissed = false;

    const finish = () => {
        if (dismissed) return;
        dismissed = true;
        const elapsed = performance.now() - startTime;
        const wait = Math.max(0, minDisplayMs - elapsed);
        setTimeout(hidePageLoader, wait);
    };

    const canFinish = () => {
        if (waitForAuth) {
            return document.documentElement.classList.contains('dcodex-authed');
        }
        return document.readyState === 'interactive' || document.readyState === 'complete';
    };

    if (waitForAuth) {
        // Watch for auth-guard adding dcodex-authed on <html>
        const observer = new MutationObserver(() => {
            if (canFinish()) {
                observer.disconnect();
                finish();
            }
        });
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

        if (canFinish()) {
            observer.disconnect();
            finish();
        }
        // Safety fallback so loader can never freeze permanently
        setTimeout(() => {
            observer.disconnect();
            finish();
        }, 4500);
    } else if (document.readyState === 'complete') {
        finish();
    } else {
        window.addEventListener('DOMContentLoaded', finish, { once: true });
        window.addEventListener('load', finish, { once: true });
        setTimeout(finish, 2500);
    }

    // Never leave loader stuck when pressing Back/Forward (bfcache)
    window.addEventListener('pageshow', (e) => {
        if (e.persisted) {
            hidePageLoader();
        }
    });

    // Show sleek loader smoothly when clicking internal navigation links (never block navigation!)
    let navLoaderTimer = null;
    document.addEventListener('click', (e) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const link = e.target.closest('a[href]');
        if (!link) return;
        const href = link.getAttribute('href') || '';
        if (
            !href ||
            href.startsWith('#') ||
            href.includes('#') ||
            href.startsWith('javascript:') ||
            href.startsWith('mailto:') ||
            href.startsWith('tel:') ||
            href.startsWith('http://') ||
            href.startsWith('https://') ||
            link.hasAttribute('download') ||
            link.getAttribute('target') === '_blank'
        ) {
            return;
        }
        const norm = (p) => String(p || '').split('/').pop().split('#')[0].split('?')[0].replace(/\.html$/i, '').toLowerCase() || 'index';
        const targetNorm = norm(href);
        const currentNorm = norm(window.location.pathname);
        if (!targetNorm) return;
        // Same page without query/hash changes: avoid pointless reload flash (still allow clearing #hash like /material#m1 -> /material!)
        if (targetNorm === currentNorm && !href.includes('?') && !window.location.hash) {
            e.preventDefault();
            hidePageLoader();
            return;
        }
        clearTimeout(navLoaderTimer);
        navLoaderTimer = setTimeout(() => showPageLoader('LOADING'), 40);
        // Safety auto-hide if navigation gets canceled by the browser
        setTimeout(() => hidePageLoader(), 3000);
    });
}
