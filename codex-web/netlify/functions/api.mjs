import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { User, Activity } from '../../server/models.js';

const COOKIE_NAME = 'dcodex_token';
const OAUTH_STATE_COOKIE = 'dcodex_oauth_state';
const ALLOWED_PAGES = new Set([
    'index.html',
    'projects.html',
    'material.html',
    'runcode.html',
    'contact.html',
    'admin.html',
    'index',
    'projects',
    'material',
    'runcode',
    'contact',
    'admin',
]);
const rateBuckets = new Map();

let dbConnectPromise = null;
let adminSeeded = false;

function getEnv(key) {
    try {
        if (typeof Netlify !== 'undefined' && Netlify?.env?.get) {
            return (Netlify.env.get(key) || '').trim();
        }
    } catch {
        // Fallback outside Netlify runtime
    }
    return (process.env[key] || '').trim();
}

function getJwtSecret() {
    const secret = getEnv('JWT_SECRET');
    if (secret) return secret;
    const isProd = getEnv('NODE_ENV') === 'production' || getEnv('CONTEXT') === 'production';
    if (isProd) {
        throw new Error('JWT_SECRET environment variable is required in production.');
    }
    return 'dev-local-only-secret';
}

function checkRateLimit(key, maxHits, windowMs) {
    const now = Date.now();
    // Prune stale buckets occasionally to bound memory
    if (rateBuckets.size > 500) {
        for (const [k, entry] of rateBuckets.entries()) {
            if (now - entry.start > windowMs) rateBuckets.delete(k);
        }
    }
    const existing = rateBuckets.get(key);
    if (!existing || now - existing.start > windowMs) {
        rateBuckets.set(key, { count: 1, start: now });
        return { allowed: true, retryAfter: 0 };
    }
    existing.count += 1;
    if (existing.count > maxHits) {
        return { allowed: false, retryAfter: Math.ceil((windowMs - (now - existing.start)) / 1000) };
    }
    return { allowed: true, retryAfter: 0 };
}

function escapeRegex(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function securityHeaders(extra = {}) {
    return {
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'SAMEORIGIN',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Cache-Control': 'no-store, no-cache, must-revalidate, private',
        Pragma: 'no-cache',
        ...extra,
    };
}

function jsonRes(body, status = 200, extraHeaders = {}) {
    return new Response(JSON.stringify(body), {
        status,
        headers: securityHeaders({
            'Content-Type': 'application/json; charset=utf-8',
            ...extraHeaders,
        }),
    });
}

function redirectRes(location, status = 302, extraHeaders = {}) {
    return new Response(null, {
        status,
        headers: securityHeaders({
            Location: location,
            ...extraHeaders,
        }),
    });
}

async function seedAdminUser() {
    if (adminSeeded) return;
    const adminEmail = getEnv('ADMIN_EMAIL').toLowerCase();
    const adminPassword = getEnv('ADMIN_PASSWORD');
    const adminName = getEnv('ADMIN_NAME') || 'DCodex Admin';
    if (!adminEmail || !adminPassword) {
        adminSeeded = true;
        return;
    }
    const existing = await User.findOne({ email: adminEmail });
    if (!existing) {
        const passwordHash = await bcrypt.hash(adminPassword, 12);
        await User.create({
            name: adminName,
            email: adminEmail,
            passwordHash,
            role: 'admin',
        });
    } else if (existing.role !== 'admin') {
        existing.role = 'admin';
        await existing.save();
    }
    adminSeeded = true;
}

async function ensureDb() {
    const uri = getEnv('MONGODB_URI');
    if (!uri) return false;

    if (mongoose.connection.readyState === 1) {
        await seedAdminUser().catch((err) => console.error('[DCodex] Admin seed error:', err.message));
        return true;
    }

    if (!dbConnectPromise) {
        dbConnectPromise = mongoose
            .connect(uri, {
                serverSelectionTimeoutMS: 8000,
                maxPoolSize: 5,
            })
            .then(async () => {
                await seedAdminUser().catch((err) => console.error('[DCodex] Admin seed error:', err.message));
                return true;
            })
            .catch((err) => {
                console.error('[DCodex] MongoDB connection error:', err.message);
                dbConnectPromise = null;
                return false;
            });
    }

    return dbConnectPromise;
}

function sanitizeUser(user) {
    return {
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        authProvider: user.authProvider || 'local',
        avatarUrl: user.avatarUrl || '',
    };
}

function safeRedirectPath(raw) {
    const val = String(raw || 'index.html').trim();
    if (!val || val.includes('\\') || /^https?:/i.test(val) || val.startsWith('//') || /^javascript:/i.test(val)) {
        return '/index.html';
    }
    const cleaned = val.replace(/^\/+/, '');
    const pagePart = cleaned.split(/[?#]/)[0].toLowerCase();
    if (!ALLOWED_PAGES.has(pagePart)) {
        return '/index.html';
    }
    return `/${cleaned}`;
}

function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function parseCookies(req) {
    const header = req.headers.get('cookie') || '';
    const map = {};
    for (const part of header.split(';')) {
        const idx = part.indexOf('=');
        if (idx === -1) continue;
        const k = part.slice(0, idx).trim();
        const v = part.slice(idx + 1).trim();
        try {
            map[k] = decodeURIComponent(v);
        } catch {
            map[k] = v;
        }
    }
    return map;
}

function makeSetCookie(name, value, { maxAge, isSecure }) {
    const parts = [
        `${name}=${encodeURIComponent(value)}`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
    ];
    if (typeof maxAge === 'number') parts.push(`Max-Age=${maxAge}`);
    if (isSecure) parts.push('Secure');
    return parts.join('; ');
}

function setAuthCookieHeader(user, isSecure) {
    const token = jwt.sign(
        { sub: String(user._id), email: user.email, role: user.role },
        getJwtSecret(),
        { expiresIn: '7d' }
    );
    return makeSetCookie(COOKIE_NAME, token, {
        maxAge: 7 * 24 * 60 * 60,
        isSecure,
    });
}

function clearAuthCookieHeader(isSecure) {
    return makeSetCookie(COOKIE_NAME, '', { maxAge: 0, isSecure });
}

async function getAuthUser(req) {
    const cookies = parseCookies(req);
    const token = cookies[COOKIE_NAME];
    if (!token) return null;
    try {
        const payload = jwt.verify(token, getJwtSecret());
        const ok = await ensureDb();
        if (!ok) return null;
        return (await User.findById(payload.sub)) || null;
    } catch {
        return null;
    }
}

async function readJsonBody(req) {
    try {
        return (await req.json()) || {};
    } catch {
        return {};
    }
}

export default async (req, context) => {
    const url = new URL(req.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    const method = req.method.toUpperCase();
    const isSecure = url.protocol === 'https:';
    const userAgent = String(req.headers.get('user-agent') || '').slice(0, 260);

    const googleClientId = getEnv('GOOGLE_CLIENT_ID');
    const githubClientId = getEnv('GITHUB_CLIENT_ID');
    const githubClientSecret = getEnv('GITHUB_CLIENT_SECRET');

    // GET /api/health
    if (pathname === '/api/health' && method === 'GET') {
        const dbConnected = await ensureDb();
        return jsonRes({ ok: true, dbConnected });
    }

    // GET /api/auth/providers
    if (pathname === '/api/auth/providers' && method === 'GET') {
        return jsonRes({
            google: Boolean(googleClientId),
            googleClientId: googleClientId || '',
            github: Boolean(githubClientId && githubClientSecret),
        });
    }

    // POST /api/auth/google
    if (pathname === '/api/auth/google' && method === 'POST') {
        const clientIp = context?.ip || req.headers.get('x-nf-client-connection-ip') || 'unknown';
        const rl = checkRateLimit(`google:${clientIp}`, 20, 5 * 60 * 1000);
        if (!rl.allowed) {
            return jsonRes(
                { error: 'Too many sign-in attempts. Please wait a moment and try again.' },
                429,
                { 'Retry-After': String(rl.retryAfter) }
            );
        }
        if (!(await ensureDb())) {
            return jsonRes({ error: 'Database is not connected yet. Check MONGODB_URI in Netlify env vars.' }, 503);
        }
        if (!googleClientId) {
            return jsonRes({ error: 'Google Sign-In is not configured yet.' }, 503);
        }

        const body = await readJsonBody(req);
        const credential = String(body.credential || '').trim();
        const accessToken = String(body.accessToken || '').trim();
        if (!credential && !accessToken) {
            return jsonRes({ error: 'Missing Google sign-in token.' }, 400);
        }

        try {
            let profile;
            if (credential) {
                const verifyRes = await fetch(
                    `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
                );
                if (!verifyRes.ok) {
                    return jsonRes({ error: 'Google token verification failed. Please try again.' }, 401);
                }
                profile = await verifyRes.json();
                if (profile.aud !== googleClientId) {
                    return jsonRes({ error: 'Google client ID mismatch.' }, 401);
                }
            } else {
                const tokenInfoRes = await fetch(
                    `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
                );
                if (!tokenInfoRes.ok) {
                    return jsonRes({ error: 'Google access token verification failed. Please try again.' }, 401);
                }
                const tokenInfo = await tokenInfoRes.json();
                if (tokenInfo.aud !== googleClientId && tokenInfo.azp !== googleClientId) {
                    return jsonRes({ error: 'Google client ID mismatch.' }, 401);
                }
                const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
                    headers: { Authorization: `Bearer ${accessToken}` },
                });
                if (!userInfoRes.ok) {
                    return jsonRes({ error: 'Could not load your Google profile. Please try again.' }, 401);
                }
                profile = await userInfoRes.json();
            }

            if (String(profile.email_verified) !== 'true' || !profile.email) {
                return jsonRes({ error: 'Your Google account email must be verified.' }, 401);
            }

            const email = String(profile.email).trim().toLowerCase();
            const name = String(profile.name || email.split('@')[0]).trim().slice(0, 80);
            const avatarUrl = String(profile.picture || '').trim();
            const providerId = String(profile.sub || '').trim();
            const now = new Date();

            let user = await User.findOne({ email });
            let isNew = false;
            if (!user) {
                isNew = true;
                user = await User.create({
                    name,
                    email,
                    passwordHash: '',
                    authProvider: 'google',
                    providerId,
                    avatarUrl,
                    role: 'user',
                    loginCount: 1,
                    visitCount: 0,
                    lastLoginAt: now,
                    lastSeenAt: now,
                    lastPage: 'login.html',
                });
            } else {
                user.loginCount = (user.loginCount || 0) + 1;
                user.lastLoginAt = now;
                user.lastSeenAt = now;
                if (!user.avatarUrl && avatarUrl) user.avatarUrl = avatarUrl;
                if (user.authProvider === 'local' && !user.providerId) user.providerId = providerId;
                await user.save();
            }

            await Activity.create({
                userId: user._id,
                userName: user.name,
                userEmail: user.email,
                type: isNew ? 'signup' : 'login',
                page: 'login.html (google)',
                userAgent,
            });

            return jsonRes(
                { user: sanitizeUser(user) },
                200,
                { 'Set-Cookie': setAuthCookieHeader(user, isSecure) }
            );
        } catch (err) {
            console.error('[DCodex] Google auth error:', err);
            return jsonRes({ error: 'Google Sign-In failed. Please try again.' }, 500);
        }
    }

    // GET /api/auth/github
    if (pathname === '/api/auth/github' && method === 'GET') {
        if (!githubClientId || !githubClientSecret) {
            return redirectRes('/login.html?oauth_error=github_not_configured');
        }
        const nextPath = safeRedirectPath(url.searchParams.get('next'));
        const state = crypto.randomBytes(18).toString('hex');
        const statePayload = jwt.sign({ state, next: nextPath }, getJwtSecret(), { expiresIn: '10m' });

        const redirectUri = `${url.origin}/api/auth/github/callback`;
        const ghUrl = new URL('https://github.com/login/oauth/authorize');
        ghUrl.searchParams.set('client_id', githubClientId);
        ghUrl.searchParams.set('redirect_uri', redirectUri);
        ghUrl.searchParams.set('scope', 'read:user user:email');
        ghUrl.searchParams.set('state', state);

        return redirectRes(ghUrl.toString(), 302, {
            'Set-Cookie': makeSetCookie(OAUTH_STATE_COOKIE, statePayload, { maxAge: 600, isSecure }),
        });
    }

    // GET /api/auth/github/callback
    if (pathname === '/api/auth/github/callback' && method === 'GET') {
        if (!(await ensureDb())) {
            return redirectRes('/login.html?oauth_error=db_offline');
        }
        try {
            const code = String(url.searchParams.get('code') || '').trim();
            const state = String(url.searchParams.get('state') || '').trim();
            const cookieState = parseCookies(req)[OAUTH_STATE_COOKIE];

            if (!code || !state || !cookieState) {
                return redirectRes('/login.html?oauth_error=github_state');
            }

            let decoded;
            try {
                decoded = jwt.verify(cookieState, getJwtSecret());
            } catch {
                return redirectRes('/login.html?oauth_error=github_state');
            }

            if (decoded.state !== state) {
                return redirectRes('/login.html?oauth_error=github_state');
            }

            const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    client_id: githubClientId,
                    client_secret: githubClientSecret,
                    code,
                    redirect_uri: `${url.origin}/api/auth/github/callback`,
                }),
            });
            const tokenData = await tokenRes.json();
            const accessToken = tokenData.access_token;
            if (!accessToken) {
                return redirectRes('/login.html?oauth_error=github_token');
            }

            const ghHeaders = {
                Authorization: `Bearer ${accessToken}`,
                Accept: 'application/vnd.github+json',
                'User-Agent': 'DCodex-App',
            };

            const [profileRes, emailsRes] = await Promise.all([
                fetch('https://api.github.com/user', { headers: ghHeaders }),
                fetch('https://api.github.com/user/emails', { headers: ghHeaders }),
            ]);

            const profile = await profileRes.json();
            const emails = await emailsRes.json();
            const verifiedPrimary = Array.isArray(emails)
                ? emails.find((e) => e.primary && e.verified) || emails.find((e) => e.verified)
                : null;
            const email = String(verifiedPrimary?.email || profile.email || '').trim().toLowerCase();

            if (!email) {
                return redirectRes('/login.html?oauth_error=github_email');
            }

            const name = String(profile.name || profile.login || email.split('@')[0]).trim().slice(0, 80);
            const avatarUrl = String(profile.avatar_url || '').trim();
            const providerId = String(profile.id || '').trim();
            const now = new Date();

            let user = await User.findOne({ email });
            let isNew = false;
            if (!user) {
                isNew = true;
                user = await User.create({
                    name,
                    email,
                    passwordHash: '',
                    authProvider: 'github',
                    providerId,
                    avatarUrl,
                    role: 'user',
                    loginCount: 1,
                    visitCount: 0,
                    lastLoginAt: now,
                    lastSeenAt: now,
                    lastPage: 'login.html',
                });
            } else {
                user.loginCount = (user.loginCount || 0) + 1;
                user.lastLoginAt = now;
                user.lastSeenAt = now;
                if (!user.avatarUrl && avatarUrl) user.avatarUrl = avatarUrl;
                await user.save();
            }

            await Activity.create({
                userId: user._id,
                userName: user.name,
                userEmail: user.email,
                type: isNew ? 'signup' : 'login',
                page: 'login.html (github)',
                userAgent,
            });

            const headers = new Headers(securityHeaders({ Location: safeRedirectPath(decoded.next) }));
            headers.append('Set-Cookie', makeSetCookie(OAUTH_STATE_COOKIE, '', { maxAge: 0, isSecure }));
            headers.append('Set-Cookie', setAuthCookieHeader(user, isSecure));
            return new Response(null, { status: 302, headers });
        } catch (err) {
            console.error('[DCodex] GitHub OAuth error:', err);
            return redirectRes('/login.html?oauth_error=github_failed');
        }
    }

    // POST /api/auth/signup
    if (pathname === '/api/auth/signup' && method === 'POST') {
        const clientIp = context?.ip || req.headers.get('x-nf-client-connection-ip') || 'unknown';
        const rl = checkRateLimit(`signup:${clientIp}`, 10, 10 * 60 * 1000);
        if (!rl.allowed) {
            return jsonRes(
                { error: 'Too many signup attempts. Please wait a few minutes and try again.' },
                429,
                { 'Retry-After': String(rl.retryAfter) }
            );
        }
        if (!(await ensureDb())) {
            return jsonRes({ error: 'Database is not connected yet. Check MONGODB_URI in Netlify env vars.' }, 503);
        }
        try {
            const body = await readJsonBody(req);
            const name = String(body.name || '').trim();
            const email = String(body.email || '').trim().toLowerCase();
            const password = String(body.password || '');

            if (name.length < 2) {
                return jsonRes({ error: 'Please enter your full name (at least 2 characters).' }, 400);
            }
            if (!isValidEmail(email)) {
                return jsonRes({ error: 'Please enter a valid email address.' }, 400);
            }
            if (password.length < 6) {
                return jsonRes({ error: 'Password must be at least 6 characters long.' }, 400);
            }

            const existing = await User.findOne({ email });
            if (existing) {
                return jsonRes({ error: 'An account with this email already exists. Please log in instead.' }, 409);
            }

            const passwordHash = await bcrypt.hash(password, 12);
            const now = new Date();
            const user = await User.create({
                name,
                email,
                passwordHash,
                role: 'user',
                loginCount: 1,
                visitCount: 0,
                lastLoginAt: now,
                lastSeenAt: now,
                lastPage: 'login.html',
            });

            await Activity.create({
                userId: user._id,
                userName: user.name,
                userEmail: user.email,
                type: 'signup',
                page: 'login.html',
                userAgent,
            });

            return jsonRes(
                { user: sanitizeUser(user) },
                201,
                { 'Set-Cookie': setAuthCookieHeader(user, isSecure) }
            );
        } catch (err) {
            if (err.code === 11000) {
                return jsonRes({ error: 'Email is already registered.' }, 409);
            }
            console.error('[DCodex] Signup error:', err);
            return jsonRes({ error: 'Could not create account. Please try again.' }, 500);
        }
    }

    // POST /api/auth/login
    if (pathname === '/api/auth/login' && method === 'POST') {
        const clientIp = context?.ip || req.headers.get('x-nf-client-connection-ip') || 'unknown';
        const rl = checkRateLimit(`login:${clientIp}`, 15, 5 * 60 * 1000);
        if (!rl.allowed) {
            return jsonRes(
                { error: 'Too many login attempts. Please wait a few minutes and try again.' },
                429,
                { 'Retry-After': String(rl.retryAfter) }
            );
        }
        if (!(await ensureDb())) {
            return jsonRes({ error: 'Database is not connected yet. Check MONGODB_URI in Netlify env vars.' }, 503);
        }
        try {
            const body = await readJsonBody(req);
            const email = String(body.email || '').trim().toLowerCase();
            const password = String(body.password || '');

            if (!email || !password) {
                return jsonRes({ error: 'Email and password are required.' }, 400);
            }

            const user = await User.findOne({ email });
            if (!user) {
                return jsonRes({ error: 'Invalid email or password.' }, 401);
            }
            if (!user.passwordHash) {
                return jsonRes(
                    {
                        error: `This account uses ${user.authProvider === 'github' ? 'GitHub' : 'Google'} Sign-In. Please click that button instead.`,
                    },
                    400
                );
            }

            const valid = await bcrypt.compare(password, user.passwordHash);
            if (!valid) {
                return jsonRes({ error: 'Invalid email or password.' }, 401);
            }

            const now = new Date();
            user.loginCount = (user.loginCount || 0) + 1;
            user.lastLoginAt = now;
            user.lastSeenAt = now;
            await user.save();

            await Activity.create({
                userId: user._id,
                userName: user.name,
                userEmail: user.email,
                type: 'login',
                page: 'login.html',
                userAgent,
            });

            return jsonRes(
                { user: sanitizeUser(user) },
                200,
                { 'Set-Cookie': setAuthCookieHeader(user, isSecure) }
            );
        } catch (err) {
            console.error('[DCodex] Login error:', err);
            return jsonRes({ error: 'Could not log in. Please try again.' }, 500);
        }
    }

    // POST /api/auth/logout
    if (pathname === '/api/auth/logout' && method === 'POST') {
        return jsonRes({ ok: true }, 200, { 'Set-Cookie': clearAuthCookieHeader(isSecure) });
    }

    // GET /api/auth/me
    if (pathname === '/api/auth/me' && method === 'GET') {
        if (!(await ensureDb())) {
            return jsonRes({ error: 'Database is not connected yet.' }, 503);
        }
        const user = await getAuthUser(req);
        if (!user) {
            return jsonRes({ error: 'Authentication required.' }, 401);
        }
        return jsonRes({ user: sanitizeUser(user) });
    }

    // POST /api/track
    if (pathname === '/api/track' && method === 'POST') {
        if (!(await ensureDb())) {
            return jsonRes({ error: 'Database is not connected yet.' }, 503);
        }
        const user = await getAuthUser(req);
        if (!user) {
            return jsonRes({ error: 'Authentication required.' }, 401);
        }
        try {
            const body = await readJsonBody(req);
            const page = String(body.page || 'index.html').trim().slice(0, 120) || 'index.html';
            await User.findByIdAndUpdate(user._id, {
                $inc: { visitCount: 1 },
                $set: { lastSeenAt: new Date(), lastPage: page },
            });
            return jsonRes({ ok: true });
        } catch (err) {
            console.error('[DCodex] Track error:', err.message);
            return jsonRes({ error: 'Failed to track page visit.' }, 500);
        }
    }

    // GET /api/admin/overview
    if (pathname === '/api/admin/overview' && method === 'GET') {
        if (!(await ensureDb())) {
            return jsonRes({ error: 'Database is not connected yet.' }, 503);
        }
        const user = await getAuthUser(req);
        if (!user) {
            return jsonRes({ error: 'Admin login required.' }, 401);
        }
        if (user.role !== 'admin') {
            return jsonRes({ error: 'Admin access required.' }, 403);
        }
        try {
            const rawSearch = String(url.searchParams.get('search') || '').trim().slice(0, 80);
            const safeSearch = rawSearch ? escapeRegex(rawSearch) : '';
            const userFilter = safeSearch
                ? {
                      $or: [
                          { name: { $regex: safeSearch, $options: 'i' } },
                          { email: { $regex: safeSearch, $options: 'i' } },
                      ],
                  }
                : {};

            const startOfToday = new Date();
            startOfToday.setHours(0, 0, 0, 0);

            const [users, activities, totalUsers, totalLoginsAgg, totalViewsAgg, activeToday] =
                await Promise.all([
                    User.find(userFilter)
                        .select('name email role authProvider loginCount visitCount lastLoginAt lastSeenAt lastPage createdAt')
                        .sort({ lastSeenAt: -1, createdAt: -1 })
                        .limit(500)
                        .lean(),
                    Activity.find({ type: { $in: ['login', 'signup'] } })
                        .sort({ createdAt: -1 })
                        .limit(200)
                        .lean(),
                    User.countDocuments({}),
                    User.aggregate([{ $group: { _id: null, total: { $sum: '$loginCount' } } }]),
                    User.aggregate([{ $group: { _id: null, total: { $sum: '$visitCount' } } }]),
                    User.countDocuments({ lastSeenAt: { $gte: startOfToday } }),
                ]);

            return jsonRes({
                stats: {
                    totalUsers,
                    totalLogins: totalLoginsAgg[0]?.total || 0,
                    totalPageViews: totalViewsAgg[0]?.total || 0,
                    activeToday,
                },
                users,
                activities,
            });
        } catch (err) {
            console.error('[DCodex] Admin overview error:', err);
            return jsonRes({ error: 'Failed to load admin overview.' }, 500);
        }
    }

    return jsonRes({ error: 'Not found' }, 404);
};

export const config = {
    path: '/api/*',
};
