/* ============================================================================
   DCodex Auth Guard, MongoDB Page Tracker & Sidebar User Widget
   - Protects all main pages (redirects unauthenticated visitors to login.html)
   - Logs every page view for authenticated users to MongoDB via /api/track
   - Injects a compact sleek User / Admin / Logout widget in sidebar & mobile nav
   ============================================================================ */

const SESSION_CACHE_KEY = 'dcodex_session_user_v1';
const SESSION_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes fast-nav cache (server cookie remains source of truth)

function readCachedUser() {
    try {
        const raw = sessionStorage.getItem(SESSION_CACHE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed?.user || !parsed?.ts) return null;
        if (Date.now() - parsed.ts > SESSION_CACHE_TTL_MS) {
            sessionStorage.removeItem(SESSION_CACHE_KEY);
            return null;
        }
        return parsed.user;
    } catch {
        return null;
    }
}

function writeCachedUser(user) {
    try {
        if (user) {
            sessionStorage.setItem(SESSION_CACHE_KEY, JSON.stringify({ user, ts: Date.now() }));
        } else {
            sessionStorage.removeItem(SESSION_CACHE_KEY);
        }
    } catch {}
}

export function clearCachedAuthUser() {
    writeCachedUser(null);
}

function getCurrentPageName() {
    const raw = (window.location.pathname || '').split('/').pop() || 'index.html';
    return raw.includes('.html') ? raw : 'index.html';
}

export function isAuthExemptPage() {
    const page = getCurrentPageName().toLowerCase();
    return page === 'login.html' || page === 'admin.html';
}

export async function fetchCurrentUser() {
    try {
        const res = await fetch('/api/auth/me', {
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { Accept: 'application/json' },
        });
        if (!res.ok) {
            return { user: null, status: res.status };
        }
        const data = await res.json();
        return { user: data.user || null, status: res.status };
    } catch {
        return { user: null, status: 0 };
    }
}

export async function logoutUser() {
    const page = getCurrentPageName();
    clearCachedAuthUser();
    try {
        await fetch('/api/auth/logout', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ page }),
        });
    } catch (_) {}
    window.location.href = 'login.html';
}

async function trackPageView(page) {
    try {
        await fetch('/api/track', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ page }),
        });
    } catch (_) {}
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function renderSidebarUserWidget(user) {
    const sidebar = document.querySelector('.sidebar');
    if (!sidebar || !user) return;

    const initial = (user.name || user.email || 'U').trim().charAt(0).toUpperCase();
    const isAdmin = user.role === 'admin';
    const avatarHtml = user.avatarUrl
        ? `<img src="${escapeHtml(user.avatarUrl)}" alt="" class="suw-avatar suw-avatar-img" referrerpolicy="no-referrer">`
        : `<span class="suw-avatar" aria-hidden="true">${escapeHtml(initial)}</span>`;

    // Desktop sidebar compact user card (above desktop blessing)
    if (!document.getElementById('dcodex-user-widget')) {
        const widget = document.createElement('div');
        widget.id = 'dcodex-user-widget';
        widget.className = 'sidebar-user-widget';
        widget.innerHTML = `
            <div class="suw-row">
                ${avatarHtml}
                <div class="suw-meta">
                    <span class="suw-name">${escapeHtml(user.name)}</span>
                    <span class="suw-role">${isAdmin ? 'Admin' : 'Student'}</span>
                </div>
            </div>
            <div class="suw-actions">
                ${isAdmin ? '<a href="admin.html" class="suw-btn suw-btn-admin">Dashboard</a>' : ''}
                <button type="button" class="suw-btn suw-btn-logout" data-dcodex-logout>Logout</button>
            </div>
        `;
        const blessing = sidebar.querySelector('.desktop-blessing');
        if (blessing) {
            sidebar.insertBefore(widget, blessing);
        } else {
            sidebar.appendChild(widget);
        }
    }

    // Mobile dropdown quick Admin + Logout links
    const navLinks = document.getElementById('nav-links');
    if (navLinks && !navLinks.querySelector('.mobile-auth-item')) {
        if (isAdmin) {
            const adminLi = document.createElement('li');
            adminLi.className = 'mobile-auth-item';
            adminLi.innerHTML = '<a href="admin.html">Admin Dashboard</a>';
            navLinks.appendChild(adminLi);
        }
        const logoutLi = document.createElement('li');
        logoutLi.className = 'mobile-auth-item';
        logoutLi.innerHTML = `<a href="javascript:void(0)" data-dcodex-logout class="mobile-logout-link">Logout (${escapeHtml(user.name)})</a>`;
        navLinks.appendChild(logoutLi);
    }

    document.querySelectorAll('[data-dcodex-logout]').forEach((el) => {
        if (el.dataset.logoutBound === '1') return;
        el.dataset.logoutBound = '1';
        el.addEventListener('click', (e) => {
            e.preventDefault();
            logoutUser();
        });
    });
}

let authCheckPromise = null;

function redirectToLogin(page, status) {
    clearCachedAuthUser();
    const next = encodeURIComponent(page + (window.location.search || '') + (window.location.hash || ''));
    const dbQuery = status === 503 ? '&db=offline' : status === 0 ? '&api=offline' : '';
    window.location.replace(`login.html?next=${next}${dbQuery}`);
}

export function initAuthGuard() {
    if (authCheckPromise) return authCheckPromise;

    authCheckPromise = (async () => {
        if (isAuthExemptPage()) return null;

        const page = getCurrentPageName();
        const cachedUser = readCachedUser();

        // Fast path: reveal immediately for recently verified sessions, then re-verify in background
        if (cachedUser) {
            document.documentElement.classList.add('dcodex-authed');
            renderSidebarUserWidget(cachedUser);

            fetchCurrentUser().then(({ user, status }) => {
                if (!user && (status === 401 || status === 403)) {
                    redirectToLogin(page, status);
                    return;
                }
                if (user) {
                    writeCachedUser(user);
                    renderSidebarUserWidget(user);
                    trackPageView(page);
                }
            });
            return cachedUser;
        }

        // Cold path: verify against server before showing protected page
        const { user, status } = await fetchCurrentUser();
        if (!user) {
            redirectToLogin(page, status);
            return null;
        }

        writeCachedUser(user);
        document.documentElement.classList.add('dcodex-authed');
        renderSidebarUserWidget(user);
        trackPageView(page);
        return user;
    })();

    return authCheckPromise;
}
