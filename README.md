<div align="center">
  <img src="codex-web/public/img/dcodex-logo.png" alt="DCodex Logo" width="240" />

  # DCodex — Learn Python by Doing

  Interactive full-stack Python learning platform with 20 structured modules, hands-on projects, an in-browser Python compiler, and a 3D WebGL interface.

  [![Live Demo](https://img.shields.io/badge/Live%20Demo-dcodex--app.netlify.app-00d4ff?style=for-the-badge)](https://dcodex-app.netlify.app)
  [![Vite](https://img.shields.io/badge/Vite-8.x-8b5cf6?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev)
  [![Three.js](https://img.shields.io/badge/Three.js-WebGL-000000?style=for-the-badge&logo=three.js&logoColor=white)](https://threejs.org)
  [![Pyodide](https://img.shields.io/badge/Python-Pyodide-3776ab?style=for-the-badge&logo=python&logoColor=white)](https://pyodide.org)
  [![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47a248?style=for-the-badge&logo=mongodb&logoColor=white)](https://www.mongodb.com)
</div>

---

## Preview

### Home Page
![DCodex Home Page](docs/home-preview.png)

### Demo Video
> **Live walkthrough:** Open [**dcodex-app.netlify.app**](https://dcodex-app.netlify.app) to explore the full interactive 3D experience, login portal, modules, and live Python runner.
>
> *(To embed a recorded walkthrough right here, drag and drop an `.mp4` screen recording into this README on GitHub or commit it as `docs/demo.mp4` and link it below.)*

---

## Key Features

- **Interactive 3D Interface** — Custom Three.js WebGL hero stage, perspective wave horizon, smooth scrolling (`Lenis` + `GSAP ScrollTrigger`), and responsive mobile navigation with collapsible desktop sidebar (`Ctrl+B`).
- **In-Browser Python Compiler** — Powered by **Pyodide (WebAssembly)** and **Monaco Editor** with a custom dark theme, file upload, and patched `input()` support for running interactive scripts directly in the browser.
- **20 Structured Python Modules** — Organized directory with dedicated module views, syntax-highlighted code blocks, and step-by-step Prev/Next navigation.
- **Live Mini Projects** — Launchable starter projects including Rock Paper Scissors, Quiz Game, Number Guesser, Choose Your Adventure, and Roll Dice.
- **Authentication Portal** — 3D flipping Login / Sign-Up interface supporting Email & Password, Google OAuth 2.0, and GitHub OAuth with CSRF protection and `HttpOnly` JWT sessions.
- **Admin Visitors Dashboard** — Protected role-based analytics view with live login/signup history, user search, stats overview, and CSV export.
- **Contact Form** — Integrated with native Netlify Forms, honeypot spam filtering, inline confirmation, and email notifications.
- **Instant Page Loader & Security** — Zero-flash auth protection, fast `sessionStorage` navigation cache, strict security headers, auth rate limiting, and XSS/ReDoS hardening.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | HTML5, CSS3, Vanilla JS (ES Modules), Vite |
| **3D & Motion** | Three.js (WebGL / GLSL), GSAP, Lenis |
| **Code Execution** | Monaco Editor, Pyodide (WebAssembly Python) |
| **Backend / API** | Netlify Functions (serverless) & Express.js (local dev / Node hosting) |
| **Database & Auth** | MongoDB Atlas (Mongoose), bcryptjs, JWT (`HttpOnly` cookies), Google & GitHub OAuth 2.0 |
| **Deployment** | Netlify (Frontend + Serverless API + Forms), Render Blueprint config |

---

## Project Structure

```text
DCodex/
├── docs/
│   └── home-preview.png          # Home page screenshot
├── codex-web/
│   ├── index.html                # Home page (3D hero stage)
│   ├── login.html                # 3D Login / Sign-Up portal
│   ├── projects.html             # Interactive Python projects
│   ├── material.html             # 20 Python learning modules
│   ├── runcode.html              # Monaco + Pyodide Python runner
│   ├── contact.html              # Contact page (Netlify Forms)
│   ├── admin.html                # Protected admin dashboard
│   ├── public/                   # Brand icons, manifest, media, legal pages
│   ├── netlify/functions/
│   │   └── api.mjs               # Serverless API handler (/api/*)
│   ├── server/
│   │   ├── index.js              # Express backend (local dev / Node)
│   │   └── models.js             # Mongoose schemas (User, Activity)
│   ├── .env.example              # Environment variable template (no secrets)
│   └── vite.config.js
├── netlify.toml                  # Netlify build, functions, and security headers
├── render.yaml                   # Optional Render Web Service blueprint
└── README.md
```

---

## Local Development

```bash
# 1. Clone the repository
git clone https://github.com/dhanushdevaraj10-glitch/DCodex.git
cd DCodex/codex-web

# 2. Install dependencies
npm install

# 3. Configure environment variables
cp .env.example .env
# Fill in your own values in .env (never commit .env!)

# 4. Run backend API (http://localhost:4000)
npm run server

# 5. In a second terminal, run Vite frontend (http://localhost:5173)
npm run dev
```

### Environment Variables

Define these locally in `codex-web/.env` or inside your hosting platform's environment settings (**never commit real values**):

| Variable | Description |
| --- | --- |
| `MONGODB_URI` | MongoDB connection string |
| `JWT_SECRET` | Long random secret used to sign session tokens |
| `ADMIN_NAME` | Display name for the seeded admin account |
| `ADMIN_EMAIL` | Email address for the seeded admin account |
| `ADMIN_PASSWORD` | Password for the seeded admin account |
| `GOOGLE_CLIENT_ID` | Google OAuth 2.0 Web Client ID (optional) |
| `GITHUB_CLIENT_ID` | GitHub OAuth App Client ID (optional) |
| `GITHUB_CLIENT_SECRET` | GitHub OAuth App Client Secret (optional) |

---

## Deployment

### Netlify (Production)
The repository includes `netlify.toml` configured to build `codex-web/dist`, bundle `codex-web/netlify/functions/api.mjs` for `/api/*`, and apply security + caching headers automatically.

```bash
cd codex-web
netlify deploy --prod --dir=dist --functions=netlify/functions
```

### Render (Optional Node Hosting)
A `render.yaml` Blueprint is included at the repository root to deploy `codex-web` as a Node Web Service using `npm start`.

---

## Security Practices

- Passwords hashed with **bcryptjs** (cost factor 12)
- Signed JWTs stored in **`HttpOnly`**, **`SameSite=Lax`**, **`Secure`** cookies (no tokens in `localStorage`)
- Hard fail if `JWT_SECRET` is missing in production
- Server-side OAuth verification (Google token verification + GitHub CSRF `state` check)
- Per-IP sliding-window rate limiting on login, signup, and Google auth endpoints
- Escaped MongoDB search regex, strict redirect allowlist, CSV formula-injection neutralization, and safe terminal text rendering
- Global security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS)

---

## Legal

- [Privacy Policy](https://dcodex-app.netlify.app/privacy.html)
- [Terms of Service](https://dcodex-app.netlify.app/terms.html)

## Author

**Dhanush D** — [@dhanushdevaraj10-glitch](https://github.com/dhanushdevaraj10-glitch)
