/* ============================================================================
   DCodex Cinematic 3D Engine
   - Ambient Aurora & Floating Digital Particles / Coding Symbols Canvas
   - GSAP Cinematic Logo Entrance & ScrollTrigger Section Reveals
   - Lenis Smooth Scroll (synced with GSAP ticker, mobile-menu & editor safe)
   - Interactive 3D Mouse Tilt + Cursor Spotlight Lighting
   ============================================================================ */

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

import { initHero3D } from './hero3d.js';

gsap.registerPlugin(ScrollTrigger);

let lenisInstance = null;
let initialized = false;
const prefersReducedMotion = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isTouchDevice = () =>
    window.matchMedia && window.matchMedia('(hover: none), (pointer: coarse)').matches;

export function initCinematicExperience() {
    if (initialized) return;
    initialized = true;

    // Tag contact page if background video exists
    if (document.getElementById('contact-video')) {
        document.body.classList.add('has-contact-video');
    }

    // Keep exact mobile sticky header height synced for sticky sub-headers (e.g. Material hero)
    const syncHeaderHeight = () => {
        const sidebar = document.querySelector('.sidebar');
        if (sidebar && window.innerWidth <= 768) {
            document.documentElement.style.setProperty('--mobile-header-h', `${Math.round(sidebar.getBoundingClientRect().height)}px`);
        }
    };
    syncHeaderHeight();
    window.addEventListener('resize', syncHeaderHeight, { passive: true });

    // Mark scrollable internal widgets so Lenis never hijacks them
    document
        .querySelectorAll('.monaco-box, .console-box, #nav-links, pre, .topic table')
        .forEach((el) => el.setAttribute('data-lenis-prevent', ''));

    // 1. Ambient aurora & floating particle canvas
    injectAmbientBackground();
    initParticlesCanvas();

    // 1b. Desktop collapsible sidebar toggle (hamburger button) with persistent state
    initDesktopSidebarToggle();

    // 2. Real WebGL Three.js 3D hero logo stage (contact page uses the original rotating world video)
    initHero3D();

    // 3. Smooth scrolling (Lenis + GSAP ScrollTrigger)
    if (!prefersReducedMotion()) {
        initLenis();
    }

    // 3. Cinematic entrance + scroll-triggered reveals
    if (!prefersReducedMotion()) {
        initHeroEntrance();
        initScrollAnimations();
    }

    // 4. Subtle 3D tilt + spotlight glow on desktop pointer devices
    if (!prefersReducedMotion() && !isTouchDevice()) {
        init3DTiltCards();
    }

    // 5. Watch menu open/close to pause/resume Lenis cleanly
    observeMenuState();
}

function injectAmbientBackground() {
    if (document.querySelector('.cinematic-bg')) return;

    const bg = document.createElement('div');
    bg.className = 'cinematic-bg';
    bg.setAttribute('aria-hidden', 'true');
    bg.innerHTML = `
        <div class="aurora-orb aurora-orb-1"></div>
        <div class="aurora-orb aurora-orb-2"></div>
        <div class="aurora-orb aurora-orb-3"></div>
        <div class="cyber-grid"></div>
        <div class="cinematic-vignette"></div>
    `;
    document.body.prepend(bg);
}

function initParticlesCanvas() {
    if (document.getElementById('dcodex-particles-canvas')) return;

    const canvas = document.createElement('canvas');
    canvas.id = 'dcodex-particles-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const resize = () => {
        width = canvas.width = window.innerWidth;
        height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', resize, { passive: true });

    const mouse = { x: width * 0.5, y: height * 0.5, active: false };
    window.addEventListener(
        'mousemove',
        (e) => {
            mouse.x = e.clientX;
            mouse.y = e.clientY;
            mouse.active = true;
        },
        { passive: true }
    );
    window.addEventListener('mouseleave', () => {
        mouse.active = false;
    });

    const isMobile = window.innerWidth <= 768;
    const isContact = document.body.classList.contains('has-contact-video');
    const particleCount = isMobile ? 28 : isContact ? 34 : 58;
    const symbolCount = isMobile ? 9 : isContact ? 10 : 18;

    const colors = ['#f026ff', '#a855f7', '#00d4ff', '#38bdf8', '#e9d5ff'];
    const codeSymbols = ['</>', '{}', 'def', 'py', '=>', '[]', '01', '#', '()', 'λ', '::', 'import'];

    const particles = Array.from({ length: particleCount }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 1.9 + 0.6,
        vx: (Math.random() - 0.5) * 0.28,
        vy: -(Math.random() * 0.34 + 0.08),
        alpha: Math.random() * 0.55 + 0.2,
        twinkle: Math.random() * Math.PI * 2,
        twinkleSpeed: Math.random() * 0.025 + 0.01,
        color: colors[Math.floor(Math.random() * colors.length)],
        depth: Math.random() * 0.7 + 0.3,
    }));

    const symbols = Array.from({ length: symbolCount }, () => ({
        text: codeSymbols[Math.floor(Math.random() * codeSymbols.length)],
        x: Math.random() * width,
        y: Math.random() * height,
        vy: -(Math.random() * 0.22 + 0.06),
        vx: (Math.random() - 0.5) * 0.12,
        size: Math.floor(Math.random() * 6) + 11,
        alpha: Math.random() * 0.14 + 0.05,
        color: Math.random() > 0.5 ? '#c084fc' : '#38e2ff',
        drift: Math.random() * Math.PI * 2,
    }));

    let rafId = null;
    const reduced = prefersReducedMotion();

    function draw() {
        ctx.clearRect(0, 0, width, height);

        const globalAlpha = isContact ? 0.55 : 1;

        // Draw subtle energy connections between close particles on desktop
        if (!isMobile && !isContact) {
            for (let i = 0; i < particles.length; i++) {
                for (let j = i + 1; j < particles.length; j++) {
                    const a = particles[i];
                    const b = particles[j];
                    const dx = a.x - b.x;
                    const dy = a.y - b.y;
                    const distSq = dx * dx + dy * dy;
                    if (distSq < 12000) {
                        const lineAlpha = (1 - distSq / 12000) * 0.11;
                        ctx.strokeStyle = `rgba(168, 85, 247, ${lineAlpha})`;
                        ctx.lineWidth = 0.7;
                        ctx.beginPath();
                        ctx.moveTo(a.x, a.y);
                        ctx.lineTo(b.x, b.y);
                        ctx.stroke();
                    }
                }
            }
        }

        // Draw glowing digital particles
        for (const p of particles) {
            if (!reduced) {
                p.twinkle += p.twinkleSpeed;
                p.x += p.vx;
                p.y += p.vy;

                // Subtle cursor depth pull
                if (mouse.active && !isMobile) {
                    const dx = mouse.x - p.x;
                    const dy = mouse.y - p.y;
                    const dist = Math.hypot(dx, dy);
                    if (dist < 180 && dist > 1) {
                        p.x -= (dx / dist) * 0.18 * p.depth;
                        p.y -= (dy / dist) * 0.18 * p.depth;
                    }
                }

                if (p.y < -10) {
                    p.y = height + 10;
                    p.x = Math.random() * width;
                }
                if (p.x < -10) p.x = width + 10;
                if (p.x > width + 10) p.x = -10;
            }

            const pulse = 0.65 + Math.sin(p.twinkle) * 0.35;
            ctx.save();
            ctx.globalAlpha = p.alpha * pulse * globalAlpha;
            ctx.fillStyle = p.color;
            ctx.shadowBlur = 10;
            ctx.shadowColor = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        // Draw floating coding symbols
        ctx.font = '600 13px "Fira Code", monospace';
        for (const s of symbols) {
            if (!reduced) {
                s.drift += 0.008;
                s.y += s.vy;
                s.x += s.vx + Math.sin(s.drift) * 0.08;
                if (s.y < -24) {
                    s.y = height + 24;
                    s.x = Math.random() * width;
                }
                if (s.x < -30) s.x = width + 30;
                if (s.x > width + 30) s.x = -30;
            }

            ctx.save();
            ctx.globalAlpha = s.alpha * globalAlpha;
            ctx.font = `600 ${s.size}px "Fira Code", monospace`;
            ctx.fillStyle = s.color;
            ctx.shadowBlur = 8;
            ctx.shadowColor = s.color;
            ctx.fillText(s.text, s.x, s.y);
            ctx.restore();
        }

        if (!reduced) {
            rafId = requestAnimationFrame(draw);
        }
    }

    draw();

    // Pause animation when tab is hidden to save CPU/battery
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && rafId) {
            cancelAnimationFrame(rafId);
            rafId = null;
        } else if (!document.hidden && !reduced && !rafId) {
            rafId = requestAnimationFrame(draw);
        }
    });
}

function initLenis() {
    // Skip Lenis on pages with Monaco editor focus? No, data-lenis-prevent protects Monaco/console.
    lenisInstance = new Lenis({
        duration: 1.05,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        smoothWheel: true,
        wheelMultiplier: 0.95,
        touchMultiplier: 1.4,
    });

    lenisInstance.on('scroll', ScrollTrigger.update);

    gsap.ticker.add((time) => {
        lenisInstance.raf(time * 1000);
    });
    gsap.ticker.lagSmoothing(0);
}

function initDesktopSidebarToggle() {
    if (document.getElementById('desktop-sidebar-toggle')) return;
    const sidebar = document.querySelector('.sidebar');
    if (!sidebar) return;

    const btn = document.createElement('button');
    btn.id = 'desktop-sidebar-toggle';
    btn.className = 'desktop-sidebar-toggle';
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Toggle navigation sidebar');
    btn.setAttribute('title', 'Toggle Sidebar (Ctrl+B)');
    btn.innerHTML = `
        <svg class="dt-panel-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="url(#dt-nav-grad)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <defs>
                <linearGradient id="dt-nav-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="#f026ff" />
                    <stop offset="100%" stop-color="#00d4ff" />
                </linearGradient>
            </defs>
            <rect x="3" y="4" width="18" height="16" rx="3.5" ry="3.5"></rect>
            <rect class="dt-sidebar-fill" x="3.5" y="4.5" width="6.5" height="15" rx="2.5" ry="2.5" fill="url(#dt-nav-grad)" stroke="none"></rect>
            <line x1="10" y1="4.5" x2="10" y2="19.5"></line>
        </svg>
    `;
    document.body.appendChild(btn);

    const STORAGE_KEY = 'dcodex_sidebar_collapsed';

    const applyState = (collapsed, persist = true) => {
        if (window.innerWidth <= 768) {
            document.body.classList.remove('desktop-sidebar-collapsed');
            btn.setAttribute('aria-expanded', 'true');
            return;
        }
        document.body.classList.toggle('desktop-sidebar-collapsed', collapsed);
        btn.classList.toggle('is-collapsed', collapsed);
        btn.setAttribute('aria-expanded', String(!collapsed));
        if (persist) {
            try {
                localStorage.setItem(STORAGE_KEY, collapsed ? '1' : '0');
            } catch (_) {}
        }
        // Let Three.js 3D hero wave & Monaco editor re-measure smoothly as width animates
        setTimeout(() => window.dispatchEvent(new Event('resize')), 180);
        setTimeout(() => window.dispatchEvent(new Event('resize')), 420);
    };

    // Restore saved preference (default: expanded)
    let initialCollapsed = false;
    try {
        initialCollapsed = localStorage.getItem(STORAGE_KEY) === '1';
    } catch (_) {}
    applyState(initialCollapsed, false);

    btn.addEventListener('click', () => {
        const next = !document.body.classList.contains('desktop-sidebar-collapsed');
        applyState(next, true);
    });

    // Keyboard shortcut: Ctrl+B / Cmd+B (same as VS Code!)
    document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b' && window.innerWidth > 768) {
            e.preventDefault();
            const next = !document.body.classList.contains('desktop-sidebar-collapsed');
            applyState(next, true);
        }
    });

    window.addEventListener(
        'resize',
        () => {
            if (window.innerWidth <= 768) {
                document.body.classList.remove('desktop-sidebar-collapsed');
            } else {
                let saved = false;
                try {
                    saved = localStorage.getItem(STORAGE_KEY) === '1';
                } catch (_) {}
                document.body.classList.toggle('desktop-sidebar-collapsed', saved);
                btn.classList.toggle('is-collapsed', saved);
            }
        },
        { passive: true }
    );
}

function observeMenuState() {
    const observer = new MutationObserver(() => {
        if (!lenisInstance) return;
        if (document.body.classList.contains('menu-open')) {
            lenisInstance.stop();
        } else {
            lenisInstance.start();
        }
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
}

function initHeroEntrance() {
    const logoStage = document.querySelector('.dcodex-logo-stage');
    const heroLogo = document.querySelector('.dcodex-hero-logo-wrap');
    const orbitRings = document.querySelectorAll('.orbit-ring');
    const horizonBeam = document.querySelector('.logo-horizon-beam');
    const sparkles = document.querySelectorAll('.logo-sparkle');
    const heroCard = document.querySelector('.hero-content');
    const sidebarLogo = document.querySelector('.sidebar-logo-img');
    const navItems = document.querySelectorAll('.sidebar .nav-links li');

    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

    if (sidebarLogo) {
        tl.from(
            sidebarLogo,
            {
                opacity: 0,
                scale: 0.85,
                y: -12,
                duration: 0.7,
                clearProps: 'transform,opacity',
            },
            0
        );
    }

    if (navItems.length && window.innerWidth > 768) {
        tl.from(
            navItems,
            {
                opacity: 0,
                x: -16,
                duration: 0.45,
                stagger: 0.06,
                clearProps: 'transform,opacity',
            },
            0.08
        );
    }

    if (logoStage && heroLogo) {
        tl.from(
            heroLogo,
            {
                opacity: 0,
                scale: 0.72,
                y: 26,
                filter: 'blur(16px)',
                duration: 1.05,
                ease: 'expo.out',
                clearProps: 'filter,opacity',
            },
            0.05
        );

        if (orbitRings.length) {
            tl.from(
                orbitRings,
                {
                    opacity: 0,
                    scale: 0.45,
                    duration: 1.15,
                    stagger: 0.12,
                    ease: 'power3.out',
                    clearProps: 'opacity,scale',
                },
                0.15
            );
        }

        if (horizonBeam) {
            tl.from(
                horizonBeam,
                {
                    scaleX: 0,
                    opacity: 0,
                    duration: 0.85,
                    ease: 'power2.out',
                    clearProps: 'opacity',
                },
                0.45
            );
        }

        if (sparkles.length) {
            tl.from(
                sparkles,
                {
                    opacity: 0,
                    scale: 0,
                    duration: 0.55,
                    stagger: 0.07,
                    ease: 'back.out(2)',
                    clearProps: 'opacity,scale',
                },
                0.5
            );
        }
    }

    if (heroCard) {
        tl.from(
            heroCard,
            {
                opacity: 0,
                y: 34,
                scale: 0.96,
                rotateX: 10,
                duration: 0.85,
                ease: 'power3.out',
                clearProps: 'transform,opacity',
            },
            logoStage ? 0.5 : 0.15
        );
    }
}

function initScrollAnimations() {
    // Section Titles
    gsap.utils.toArray('.section-title, .material-hero').forEach((el) => {
        gsap.from(el, {
            opacity: 0,
            y: 24,
            duration: 0.75,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
            scrollTrigger: {
                trigger: el,
                start: 'top 92%',
                once: true,
            },
        });
    });

    // Projects Grid Cards
    const projectCards = gsap.utils.toArray('.project-card');
    if (projectCards.length) {
        gsap.from(projectCards, {
            opacity: 0,
            y: 32,
            scale: 0.95,
            duration: 0.7,
            stagger: 0.09,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
            scrollTrigger: {
                trigger: '#projects-container',
                start: 'top 88%',
                once: true,
            },
        });
    }

    // Material Directory Cards (animate smoothly only while directory is visible)
    const dirCards = gsap.utils.toArray('.module-item-card');
    if (dirCards.length) {
        const dirView = document.getElementById('modules-directory-view');
        if (dirView && getComputedStyle(dirView).display !== 'none') {
            dirCards.forEach((card, i) => {
                gsap.from(card, {
                    opacity: 0,
                    y: 20,
                    duration: 0.45,
                    delay: i < 7 ? i * 0.04 : 0,
                    ease: 'power2.out',
                    clearProps: 'transform,opacity',
                    scrollTrigger: {
                        trigger: card,
                        start: 'top 95%',
                        once: true,
                    },
                });
            });
        }
    }

    // Editor Layout & Contact Panels
    gsap.utils.toArray('.editor-layout, .contact-info, .contact-form').forEach((el, idx) => {
        gsap.from(el, {
            opacity: 0,
            y: 28,
            duration: 0.75,
            delay: idx * 0.08,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
            scrollTrigger: {
                trigger: el,
                start: 'top 90%',
                once: true,
            },
        });
    });

    // Subtle footer reveal
    const footer = document.querySelector('footer');
    if (footer && getComputedStyle(footer).display !== 'none') {
        gsap.from(footer, {
            opacity: 0,
            y: 20,
            duration: 0.65,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
            scrollTrigger: {
                trigger: footer,
                start: 'top 98%',
                once: true,
            },
        });
    }

    // Ambient Aurora Parallax on scroll
    const orb1 = document.querySelector('.aurora-orb-1');
    const orb2 = document.querySelector('.aurora-orb-2');
    if (orb1) {
        gsap.to(orb1, {
            yPercent: 18,
            ease: 'none',
            scrollTrigger: {
                trigger: document.body,
                start: 'top top',
                end: 'bottom bottom',
                scrub: 1.5,
            },
        });
    }
    if (orb2) {
        gsap.to(orb2, {
            yPercent: -18,
            ease: 'none',
            scrollTrigger: {
                trigger: document.body,
                start: 'top top',
                end: 'bottom bottom',
                scrub: 1.5,
            },
        });
    }

    // Expose ScrollTrigger refresh & smooth scroll-top helpers for dynamic module switching
    window.refreshCinematicScroll = () => ScrollTrigger.refresh();
    window.dcodexScrollToTop = () => {
        if (lenisInstance) {
            lenisInstance.scrollTo(0, { immediate: true });
        } else {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    };
}

function init3DTiltCards() {
    const selector = '.hero-content, .project-card, .module-item-card, .contact-info, .contact-form';

    const bindTilt = (card) => {
        if (card.dataset.tiltBound === '1') return;
        card.dataset.tiltBound = '1';

        const maxTilt = card.classList.contains('module-item-card') ? 3.5 : 6;

        card.addEventListener('mousemove', (e) => {
            const rect = card.getBoundingClientRect();
            const px = (e.clientX - rect.left) / rect.width;
            const py = (e.clientY - rect.top) / rect.height;

            card.style.setProperty('--mx', `${px * 100}%`);
            card.style.setProperty('--my', `${py * 100}%`);

            const rx = (0.5 - py) * maxTilt * 2;
            const ry = (px - 0.5) * maxTilt * 2;

            card.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateY(-4px)`;
        });

        card.addEventListener('mouseleave', () => {
            card.style.transform = '';
            card.style.setProperty('--mx', '50%');
            card.style.setProperty('--my', '50%');
        });
    };

    document.querySelectorAll(selector).forEach(bindTilt);

    // Watch for dynamically injected project cards
    const container = document.getElementById('projects-container');
    if (container) {
        const obs = new MutationObserver(() => {
            container.querySelectorAll('.project-card').forEach(bindTilt);
        });
        obs.observe(container, { childList: true });
    }
}
