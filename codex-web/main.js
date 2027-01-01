import { projectsData, leaderboardData } from './mock_data.js';
import { initCinematicExperience } from './cinematic.js';
import { initAuthGuard } from './auth-guard.js';
import { initPageLoader } from './loader.js';

// Show sleek loader immediately while checking login & loading page
initPageLoader({ waitForAuth: true });

// Require authentication & record page visits in MongoDB
initAuthGuard();

let editor;
let pyodideInstance = null;

document.addEventListener('DOMContentLoaded', async () => {
    initMobileMenu();
    initBlessingTypewriter();
    
    // Check which page we are on based on existing containers
    const hasEditor = document.getElementById('monaco-container') !== null;
    const hasProjects = document.getElementById('projects-container') !== null;

    if (hasProjects) {
        // 2. Render Projects first so ScrollTrigger & 3D tilt attach cleanly
        renderProjects();
    }

    // Initialize futuristic 3D, particles, GSAP ScrollTrigger & Lenis
    initCinematicExperience();

    if (hasEditor) {
        // 1. Initialize Monaco Editor (bounded wait so it never loops forever if CDN is blocked)
        let monacoTries = 0;
        const checkMonaco = setInterval(() => {
            monacoTries++;
            if (window.monaco) {
                clearInterval(checkMonaco);
                initEditor();
            } else if (monacoTries >= 150) {
                clearInterval(checkMonaco);
            }
        }, 100);

        // 4. Initialize Pyodide
        initPyodide();

        // 5. Setup Listeners
        setupListeners();
    }
});

function initEditor() {
    let initialCode = "print('Welcome to DCodex!')\n# Write your Python code here...";
    let initialTitle = "Scratchpad";

    // Check if we arrived here from the Projects page
    const params = new URLSearchParams(window.location.search);
    const projKey = params.get('project');
    if (projKey && projectsData[projKey]) {
        initialCode = projectsData[projKey].code;
        initialTitle = projectsData[projKey].title;
        const titleEl = document.getElementById('current-project-title');
        if (titleEl) titleEl.innerText = initialTitle;
    }

    // Custom DCodex futuristic obsidian/purple/electric-blue Monaco theme
    window.monaco.editor.defineTheme('dcodex-cyber', {
        base: 'vs-dark',
        inherit: true,
        rules: [
            { token: 'keyword', foreground: 'f026ff', fontStyle: 'bold' },
            { token: 'string', foreground: '5ef2ff' },
            { token: 'number', foreground: 'c084fc' },
            { token: 'comment', foreground: '6f6b99', fontStyle: 'italic' },
            { token: 'identifier', foreground: 'f4f7ff' },
            { token: 'type', foreground: '38bdf8' },
            { token: 'delimiter', foreground: 'b44cff' },
        ],
        colors: {
            'editor.background': '#060312',
            'editor.foreground': '#f4f7ff',
            'editorLineNumber.foreground': '#5a4f8a',
            'editorLineNumber.activeForeground': '#00d4ff',
            'editor.lineHighlightBackground': '#140b2e',
            'editorCursor.foreground': '#f026ff',
            'editor.selectionBackground': '#6d28d966',
            'editorWidget.background': '#0c0720',
            'editorWidget.border': '#b44cff66',
        },
    });

    editor = window.monaco.editor.create(document.getElementById('monaco-container'), {
        value: initialCode,
        language: 'python',
        theme: 'dcodex-cyber',
        automaticLayout: true,
        fontSize: window.innerWidth <= 768 ? 14 : 16,
        fontFamily: "'Fira Code', 'JetBrains Mono', 'Courier New', monospace",
        fontLigatures: true,
        lineHeight: 24,
        padding: { top: 14, bottom: 14 },
        smoothScrolling: true,
        cursorBlinking: 'smooth',
        cursorSmoothCaretAnimation: 'on',
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
    });
}

function appendConsoleText(el, text, color) {
    if (!el) return;
    if (color) {
        const span = document.createElement('span');
        span.style.color = color;
        span.textContent = String(text) + '\n';
        el.appendChild(span);
    } else {
        el.appendChild(document.createTextNode(String(text) + '\n'));
    }
}

function escapeText(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

async function initPyodide() {
    const consoleOut = document.getElementById('console-output');
    try {
        if (typeof window.loadPyodide !== 'function') {
            throw new Error('Pyodide script failed to initialize.');
        }
        pyodideInstance = await window.loadPyodide({
            indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.24.1/full/',
            stdout: (msg) => {
                appendConsoleText(consoleOut, msg);
                scrollToBottom();
            },
            stderr: (msg) => {
                appendConsoleText(consoleOut, msg, '#ff6b6b');
                scrollToBottom();
            }
        });

        // Patch input() to use browser prompt
        await pyodideInstance.runPythonAsync(`
import js
import builtins

def custom_input(prompt=""):
    # Print the prompt to stdout first
    if prompt:
        print(prompt, end="")
    # Use JS prompt blocking
    res = js.prompt(prompt)
    if res is None:
        raise EOFError("User cancelled input")
    # Print what the user typed to simulate terminal
    print(res)
    return res

builtins.input = custom_input
        `);

        if (consoleOut) consoleOut.textContent = "Python environment ready! 🚀\n\n";
    } catch (err) {
        if (consoleOut) consoleOut.textContent = `Error loading Python environment: ${err?.message || err}\n`;
        console.error(err);
    }
}

function renderProjects() {
    const container = document.getElementById('projects-container');
    if (!container) return;
    container.innerHTML = "";

    for (const [key, project] of Object.entries(projectsData)) {
        const card = document.createElement('div');
        card.className = 'project-card';
        const h3 = document.createElement('h3');
        h3.textContent = project.title;
        const p = document.createElement('p');
        p.textContent = project.desc;
        const btn = document.createElement('button');
        btn.className = 'btn btn-primary';
        btn.type = 'button';
        btn.textContent = 'Run Project';
        btn.addEventListener('click', () => window.loadProject(key));
        card.append(h3, p, btn);
        container.appendChild(card);
    }
}

function renderLeaderboard() {
    const tbody = document.getElementById('leaderboard-body');
    tbody.innerHTML = "";
    
    leaderboardData.sort((a, b) => b.points - a.points).forEach(student => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>#${student.rank}</td>
            <td>${student.name}</td>
            <td>${student.points} pts</td>
        `;
        tbody.appendChild(tr);
    });
}

// Attach to window so onclick works
window.loadProject = function(key) {
    // Navigate to runcode.html with the project key in the URL
    window.location.href = 'runcode.html?project=' + key;
}

function setupListeners() {
    const runBtn = document.getElementById('run-btn');
    const uploadInput = document.getElementById('upload-code');
    const consoleOut = document.getElementById('console-output');

    // Run Python Code
    runBtn.addEventListener('click', async () => {
        if (!pyodideInstance) {
            alert("Python environment is still loading. Please wait.");
            return;
        }

        const code = editor.getValue();
        if (consoleOut) consoleOut.textContent = ""; // Clear console
        
        try {
            await pyodideInstance.runPythonAsync(code);
        } catch (err) {
            appendConsoleText(consoleOut, err, '#ff6b6b');
        }
    });

    // Upload Code
    uploadInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (evt) => {
            if (editor) {
                editor.setValue(evt.target.result);
                document.getElementById('current-project-title').innerText = file.name;
            }
        };
        reader.readAsText(file);
    });
}

function scrollToBottom() {
    const box = document.querySelector('.console-box');
    if (box) box.scrollTop = box.scrollHeight;
}

// Mobile Menu Toggle (single guarded source of truth — prevents double/triple toggle!)
let mobileMenuInitialized = false;

function setMobileMenuOpen(isOpen) {
    const toggle = document.getElementById('menu-toggle');
    const navLinks = document.getElementById('nav-links');
    if (!toggle || !navLinks) return;
    toggle.classList.toggle('open', isOpen);
    navLinks.classList.toggle('open', isOpen);
    document.body.classList.toggle('menu-open', isOpen);
}

function initMobileMenu() {
    if (mobileMenuInitialized) return;
    const toggle = document.getElementById('menu-toggle');
    const navLinks = document.getElementById('nav-links');
    if (!toggle || !navLinks) return;
    mobileMenuInitialized = true;

    // Only bind JS click listener if the button does NOT already have inline onclick
    if (!toggle.hasAttribute('onclick')) {
        toggle.addEventListener('click', (e) => {
            e.stopPropagation();
            setMobileMenuOpen(!navLinks.classList.contains('open'));
        });
    }

    // Close menu when clicking outside
    document.addEventListener('click', (e) => {
        if (!navLinks.classList.contains('open')) return;
        if (!navLinks.contains(e.target) && !toggle.contains(e.target)) {
            setMobileMenuOpen(false);
        }
    });

    // Close menu on Escape key
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && navLinks.classList.contains('open')) {
            setMobileMenuOpen(false);
        }
    });

    // Close menu shortly AFTER click so mobile browsers never cancel the <a> navigation
    navLinks.querySelectorAll('a').forEach(link => {
        link.addEventListener('click', () => {
            setTimeout(() => setMobileMenuOpen(false), 120);
        });
    });
}

if (document.readyState === 'complete' || document.readyState === 'interactive') { initMobileMenu(); }

window.toggleMenu = function(e) {
    if (e) e.stopPropagation();
    const navLinks = document.getElementById('nav-links');
    if (!navLinks) return;
    setMobileMenuOpen(!navLinks.classList.contains('open'));
};

function initBlessingTypewriter() {
    if (window.__dcodexTypewriterRunning) return;
    const el = document.getElementById('home-typewriter-text');
    if (!el) return;
    window.__dcodexTypewriterRunning = true;
    const fullText = "Sri Hethai Amman ☔";
    let charIndex = 0;
    let isDeleting = false;
    el.textContent = "";

    function tick() {
        if (!isDeleting) {
            charIndex++;
            el.textContent = fullText.slice(0, charIndex);
            if (charIndex === fullText.length) {
                isDeleting = true;
                setTimeout(tick, 7000); // Hold for 7s (total cycle ~10s)
            } else {
                setTimeout(tick, 75);
            }
        } else {
            charIndex--;
            el.textContent = fullText.slice(0, charIndex);
            if (charIndex === 0) {
                isDeleting = false;
                setTimeout(tick, 600);
            } else {
                setTimeout(tick, 35);
            }
        }
    }
    setTimeout(tick, 300);
}
