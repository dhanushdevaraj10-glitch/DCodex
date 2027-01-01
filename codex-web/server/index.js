import 'dotenv/config';
import express from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import cookieParser from 'cookie-parser';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { User, Activity } from './models.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const PORT = Number(process.env.PORT) || 4000;
const MONGODB_URI = (process.env.MONGODB_URI || '').trim();
const JWT_SECRET = (process.env.JWT_SECRET || '').trim() || 'dev-insecure-secret-change-in-env';
const GOOGLE_CLIENT_ID = (process.env.GOOGLE_CLIENT_ID || '').trim();
const GITHUB_CLIENT_ID = (process.env.GITHUB_CLIENT_ID || '').trim();
const GITHUB_CLIENT_SECRET = (process.env.GITHUB_CLIENT_SECRET || '').trim();
const COOKIE_NAME = 'dcodex_token';
const OAUTH_STATE_COOKIE = 'dcodex_oauth_state';
const IS_PROD = process.env.NODE_ENV === 'production';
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

if (IS_PROD && !process.env.JWT_SECRET) {
    throw new Error('[DCodex] JWT_SECRET is required in production environment!');
}

function escapeRegex(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '64kb' }));
app.use(cookieParser());

// Basic security headers + prevent mobile browsers caching auth API responses
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.path.startsWith('/api/')) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
        res.setHeader('Pragma', 'no-cache');
    }
    next();
});

// Track MongoDB readiness cleanly
let dbReady = false;

async function connectDatabase() {
    if (!MONGODB_URI) {
        console.warn('[DCodex] MONGODB_URI not configured yet. Add it to codex-web/.env and restart.');
        return;
    }
    try {
        await mongoose.connect(MONGODB_URI, {
            serverSelectionTimeoutMS: 8000,
        });
        dbReady = true;
        console.log('[DCodex] Connected to MongoDB successfully.');
        await seedAdminUser();
    } catch (err) {
        dbReady = false;
        console.error('[DCodex] MongoDB connection failed:', err.message);
    }
}

async function seedAdminUser() {
    const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const adminPassword = (process.env.ADMIN_PASSWORD || '').trim();
    const adminName = (process.env.ADMIN_NAME || 'DCodex Admin').trim();

    if (!adminEmail || !adminPassword) {
        console.log('[DCodex] Set ADMIN_EMAIL and ADMIN_PASSWORD in .env to enable the Admin Dashboard account.');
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
        console.log(`[DCodex] Admin account created for ${adminEmail}`);
    } else if (existing.role !== 'admin') {
        existing.role = 'admin';
        await existing.save();
        console.log(`[DCodex] Elevated ${adminEmail} to admin role.`);
    }
}

function requireDb(req, res, next) {
    if (!dbReady) {
        return res.status(503).json({
            error: 'Database is not connected yet. Add MONGODB_URI to codex-web/.env and restart the server.',
        });
    }
    next();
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

function setAuthCookie(res, user) {
    const token = jwt.sign(
        { sub: String(user._id), email: user.email, role: user.role },
        JWT_SECRET,
        { expiresIn: '7d' }
    );
    res.cookie(COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: IS_PROD,
        maxAge: 7 * 24 * 60 * 60 * 1000,
        path: '/',
    });
}

function clearAuthCookie(res) {
    res.clearCookie(COOKIE_NAME, {
        httpOnly: true,
        sameSite: 'lax',
        secure: IS_PROD,
        path: '/',
    });
}

async function getAuthUser(req) {
    const token = req.cookies?.[COOKIE_NAME];
    if (!token) return null;
    try {
        const payload = jwt.verify(token, JWT_SECRET);
        if (!dbReady) return null;
        const user = await User.findById(payload.sub);
        return user || null;
    } catch {
        return null;
    }
}

async function requireAuth(req, res, next) {
    const user = await getAuthUser(req);
    if (!user) {
        return res.status(401).json({ error: 'Authentication required.' });
    }
    req.user = user;
    next();
}

async function requireAdmin(req, res, next) {
    const user = await getAuthUser(req);
    if (!user) {
        return res.status(401).json({ error: 'Admin login required.' });
    }
    if (user.role !== 'admin') {
        return res.status(403).json({ error: 'Admin access required.' });
    }
    req.user = user;
    next();
}

function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// ============================================================================
// API ROUTES
// ============================================================================
app.get('/api/health', (req, res) => {
    res.json({ ok: true, dbConnected: dbReady });
});

app.get('/api/auth/providers', (req, res) => {
    res.json({
        google: Boolean(GOOGLE_CLIENT_ID),
        googleClientId: GOOGLE_CLIENT_ID || '',
        github: Boolean(GITHUB_CLIENT_ID && GITHUB_CLIENT_SECRET),
    });
});

// Google Sign-In: verifies official Google ID token server-side
app.post('/api/auth/google', requireDb, async (req, res) => {
    try {
        if (!GOOGLE_CLIENT_ID) {
            return res.status(503).json({
                error: 'Google Sign-In is not configured yet. Add GOOGLE_CLIENT_ID to codex-web/.env and restart the server.',
            });
        }

        const credential = String(req.body?.credential || '').trim();
        const accessToken = String(req.body?.accessToken || '').trim();
        if (!credential && !accessToken) {
            return res.status(400).json({ error: 'Missing Google sign-in token.' });
        }

        let profile;
        if (credential) {
            const verifyRes = await fetch(
                `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
            );
            if (!verifyRes.ok) {
                return res.status(401).json({ error: 'Google token verification failed. Please try again.' });
            }
            profile = await verifyRes.json();
            if (profile.aud !== GOOGLE_CLIENT_ID) {
                return res.status(401).json({ error: 'Google client ID mismatch.' });
            }
        } else {
            const tokenInfoRes = await fetch(
                `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
            );
            if (!tokenInfoRes.ok) {
                return res.status(401).json({ error: 'Google access token verification failed. Please try again.' });
            }
            const tokenInfo = await tokenInfoRes.json();
            if (tokenInfo.aud !== GOOGLE_CLIENT_ID && tokenInfo.azp !== GOOGLE_CLIENT_ID) {
                return res.status(401).json({ error: 'Google client ID mismatch.' });
            }
            const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
                headers: { Authorization: `Bearer ${accessToken}` },
            });
            if (!userInfoRes.ok) {
                return res.status(401).json({ error: 'Could not load your Google profile. Please try again.' });
            }
            profile = await userInfoRes.json();
        }

        if (String(profile.email_verified) !== 'true' || !profile.email) {
            return res.status(401).json({ error: 'Your Google account email must be verified.' });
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
            userAgent: String(req.headers['user-agent'] || '').slice(0, 260),
        });

        setAuthCookie(res, user);
        return res.json({ user: sanitizeUser(user) });
    } catch (err) {
        console.error('[DCodex] Google auth error:', err);
        return res.status(500).json({ error: 'Google Sign-In failed. Please try again.' });
    }
});

// GitHub OAuth Step 1: redirect to GitHub authorization
app.get('/api/auth/github', (req, res) => {
    if (!GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET) {
        return res.redirect('/login.html?oauth_error=github_not_configured');
    }
    const nextPath = safeRedirectPath(req.query?.next);
    const state = crypto.randomBytes(18).toString('hex');
    const statePayload = jwt.sign({ state, next: nextPath }, JWT_SECRET, { expiresIn: '10m' });

    res.cookie(OAUTH_STATE_COOKIE, statePayload, {
        httpOnly: true,
        sameSite: 'lax',
        secure: IS_PROD,
        maxAge: 10 * 60 * 1000,
        path: '/',
    });

    const redirectUri = `${req.protocol}://${req.get('host')}/api/auth/github/callback`;
    const ghUrl = new URL('https://github.com/login/oauth/authorize');
    ghUrl.searchParams.set('client_id', GITHUB_CLIENT_ID);
    ghUrl.searchParams.set('redirect_uri', redirectUri);
    ghUrl.searchParams.set('scope', 'read:user user:email');
    ghUrl.searchParams.set('state', state);
    return res.redirect(ghUrl.toString());
});

// GitHub OAuth Step 2: exchange code, upsert MongoDB user, issue session cookie
app.get('/api/auth/github/callback', requireDb, async (req, res) => {
    try {
        const code = String(req.query?.code || '').trim();
        const state = String(req.query?.state || '').trim();
        const cookieState = req.cookies?.[OAUTH_STATE_COOKIE];

        if (!code || !state || !cookieState) {
            return res.redirect('/login.html?oauth_error=github_state');
        }

        let decoded;
        try {
            decoded = jwt.verify(cookieState, JWT_SECRET);
        } catch {
            return res.redirect('/login.html?oauth_error=github_state');
        }
        res.clearCookie(OAUTH_STATE_COOKIE, { path: '/' });

        if (decoded.state !== state) {
            return res.redirect('/login.html?oauth_error=github_state');
        }

        const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
            method: 'POST',
            headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                client_id: GITHUB_CLIENT_ID,
                client_secret: GITHUB_CLIENT_SECRET,
                code,
            }),
        });
        const tokenData = await tokenRes.json();
        const accessToken = tokenData.access_token;
        if (!accessToken) {
            return res.redirect('/login.html?oauth_error=github_token');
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
            return res.redirect('/login.html?oauth_error=github_email');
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
            userAgent: String(req.headers['user-agent'] || '').slice(0, 260),
        });

        setAuthCookie(res, user);
        return res.redirect(safeRedirectPath(decoded.next));
    } catch (err) {
        console.error('[DCodex] GitHub OAuth error:', err);
        return res.redirect('/login.html?oauth_error=github_failed');
    }
});

app.post('/api/auth/signup', requireDb, async (req, res) => {
    try {
        const name = String(req.body?.name || '').trim();
        const email = String(req.body?.email || '').trim().toLowerCase();
        const password = String(req.body?.password || '');

        if (name.length < 2) {
            return res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
        }
        if (!isValidEmail(email)) {
            return res.status(400).json({ error: 'Please enter a valid email address.' });
        }
        if (password.length < 6) {
            return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
        }

        const existing = await User.findOne({ email });
        if (existing) {
            return res.status(409).json({ error: 'An account with this email already exists. Please log in instead.' });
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
            userAgent: String(req.headers['user-agent'] || '').slice(0, 260),
        });

        setAuthCookie(res, user);
        return res.status(201).json({ user: sanitizeUser(user) });
    } catch (err) {
        if (err.code === 11000) {
            return res.status(409).json({ error: 'Email is already registered.' });
        }
        console.error('[DCodex] Signup error:', err);
        return res.status(500).json({ error: 'Could not create account. Please try again.' });
    }
});

app.post('/api/auth/login', requireDb, async (req, res) => {
    try {
        const email = String(req.body?.email || '').trim().toLowerCase();
        const password = String(req.body?.password || '');

        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password are required.' });
        }

        const user = await User.findOne({ email });
        if (!user) {
            return res.status(401).json({ error: 'Invalid email or password.' });
        }
        if (!user.passwordHash) {
            return res.status(400).json({
                error: `This account uses ${user.authProvider === 'github' ? 'GitHub' : 'Google'} Sign-In. Please click that button instead.`,
            });
        }

        const valid = await bcrypt.compare(password, user.passwordHash);
        if (!valid) {
            return res.status(401).json({ error: 'Invalid email or password.' });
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
            userAgent: String(req.headers['user-agent'] || '').slice(0, 260),
        });

        setAuthCookie(res, user);
        return res.json({ user: sanitizeUser(user) });
    } catch (err) {
        console.error('[DCodex] Login error:', err);
        return res.status(500).json({ error: 'Could not log in. Please try again.' });
    }
});

app.post('/api/auth/logout', async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (user && dbReady) {
            await Activity.create({
                userId: user._id,
                userName: user.name,
                userEmail: user.email,
                type: 'logout',
                page: String(req.body?.page || '').slice(0, 120),
                userAgent: String(req.headers['user-agent'] || '').slice(0, 260),
            });
        }
    } catch (err) {
        console.error('[DCodex] Logout log error:', err.message);
    }
    clearAuthCookie(res);
    return res.json({ ok: true });
});

app.get('/api/auth/me', requireDb, requireAuth, (req, res) => {
    return res.json({ user: sanitizeUser(req.user) });
});

app.post('/api/track', requireDb, requireAuth, async (req, res) => {
    try {
        const page = String(req.body?.page || 'index.html').trim().slice(0, 120) || 'index.html';
        const now = new Date();

        await User.findByIdAndUpdate(req.user._id, {
            $inc: { visitCount: 1 },
            $set: { lastSeenAt: now, lastPage: page },
        });

        return res.json({ ok: true });
    } catch (err) {
        console.error('[DCodex] Track error:', err.message);
        return res.status(500).json({ error: 'Failed to track page visit.' });
    }
});

app.get('/api/admin/overview', requireDb, requireAdmin, async (req, res) => {
    try {
        const rawSearch = String(req.query?.search || '').trim().slice(0, 80);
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
                User.aggregate([
                    { $group: { _id: null, total: { $sum: '$loginCount' } } },
                ]),
                User.aggregate([
                    { $group: { _id: null, total: { $sum: '$visitCount' } } },
                ]),
                User.countDocuments({ lastSeenAt: { $gte: startOfToday } }),
            ]);

        const totalLogins = totalLoginsAgg[0]?.total || 0;
        const totalPageViews = totalViewsAgg[0]?.total || 0;

        return res.json({
            stats: {
                totalUsers,
                totalLogins,
                totalPageViews,
                activeToday,
            },
            users,
            activities,
        });
    } catch (err) {
        console.error('[DCodex] Admin overview error:', err);
        return res.status(500).json({ error: 'Failed to load admin overview.' });
    }
});

// Serve built Vite frontend in production
if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR));

    app.get('/', (req, res) => {
        res.sendFile(path.join(DIST_DIR, 'index.html'));
    });

    // Cleanly fallback unknown non-API routes to index.html
    app.get(/^(?!\/api(?:\/|$)).*/, (req, res) => {
        res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
}

connectDatabase().finally(() => {
    app.listen(PORT, () => {
        console.log(`[DCodex] Backend server listening on http://localhost:${PORT}`);
    });
});
