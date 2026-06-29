# DevCard

![DevCard preview](docs/assets/devcard-preview.png)

DevCard is an open-source developer card platform by Vexory. It lets creators publish a polished public profile, import GitHub projects, collect leads, share QR codes, appear in a searchable catalog, manage everything from Telegram, and even publish a tiny self-hosted HTML/CSS site on the same card URL.

<p>
  <img src="docs/assets/devcard-icon.png" width="96" alt="DevCard icon" />
</p>

## Highlights

- Public developer cards with GitHub, Telegram, skills, projects, pricing, testimonials, QR codes, and lead forms.
- Multiple card templates: minimal, creator, agency, dark, and resume.
- Custom colors, avatar, cover image, QR color, QR logo, fonts, layouts, and card styles.
- Drag-and-drop style section ordering with show/hide controls.
- Live editor preview, draft/published state, completion score, and change history.
- Multiple cards per account.
- Personal platform subdomains such as `alex.vexory.xyz`.
- Custom domain support for user-owned domains.
- Self-hosted pages: upload/edit `index.html`, CSS, JS, SVG, JSON, and TXT files from the dashboard.
- Public hosted-site routing by slug, platform subdomain, or custom domain.
- Developer catalog with search by skills, price, language, Telegram username, favorites, verified profiles, and weekly top score.
- Project gallery with categories, screenshots, GitHub/demo/video links, tech tags, changelog, featured projects, and private project links.
- GitHub repository import for project portfolios.
- PNG/PDF export from the editor preview.
- Public stats for views, contact clicks, QR scans, favorites, and weekly score.
- Telegram Mini App auto-registration and quick editing.
- Telegram bot control center with QR, stats, leads, share copy, availability toggle, and activity notification toggle.
- Admin dashboard for users, cards, bans, verification, publish/hide moderation, and platform metrics.

## Stack

- Backend: FastAPI, SQLAlchemy, Pydantic, PostgreSQL.
- Frontend: React, TypeScript, Vite, `qrcode.react`, `html2canvas`, `jsPDF`.
- Telegram: aiogram bot, Telegram Mini App signed `initData` login.
- Deployment: Docker Compose, Nginx/Caddy-ready routing, PostgreSQL volume.

## Screens

| Area | What it does |
| --- | --- |
| Landing | Dark tech/creator landing page for DevCard. |
| Editor | Profile content, appearance, layout, links, domains, analytics, settings, and self-hosted site files. |
| Public card | SEO-ready page at `/u/:slug`, custom domains, or platform subdomains. |
| Catalog | Public discovery for developers and creators. |
| Mini App | Telegram-first onboarding, editing, QR, sharing, and profile management. |
| Bot | Lightweight command center for stats, QR, leads, availability, notifications, and moderation. |
| Admin | User/card moderation, verification, bans, and metrics. |

## Local Docker

1. Copy the environment file:

```bash
cp .env.example .env
```

2. Edit `.env`:

```env
PROJECT_NAME=DevCard
PUBLIC_BASE_URL=http://localhost:3000
ROOT_DOMAIN=vexory.xyz
BOT_WEBAPP_URL=https://your-https-tunnel.example/mini

POSTGRES_DB=devcard
POSTGRES_USER=devcard
POSTGRES_PASSWORD=change_me
DATABASE_URL=postgresql+psycopg://devcard:change_me@db:5432/devcard

JWT_SECRET=change_this_to_a_long_random_secret
TELEGRAM_BOT_TOKEN=123456:bot-token
ADMIN_TELEGRAM_IDS=123456789

TELEGRAM_NOTIFY_VIEWS=true
TELEGRAM_NOTIFY_VIEW_EVERY=1
TELEGRAM_NOTIFY_CLICKS=true
TELEGRAM_NOTIFY_CLICK_EVERY=1

ADMIN_EMAIL=admin@vexory.xyz
ADMIN_PASSWORD=change_admin_password
```

3. Start the local stack:

```bash
docker compose -f docker-compose.yml -f docker-compose.local.yml up -d --build
```

4. Open:

- Web app: http://localhost:3000
- API health: http://localhost:3000/api/health
- Admin login: use `ADMIN_EMAIL` and `ADMIN_PASSWORD`

Telegram Mini Apps require HTTPS. For local Telegram testing, expose `http://localhost:3000` with a tunnel and set `BOT_WEBAPP_URL` to the HTTPS tunnel URL plus `/mini`.

## Local Development Without Docker

Start PostgreSQL and point `DATABASE_URL` to it, then run:

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

In another terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://127.0.0.1:5173.

## Telegram Bot

Set `TELEGRAM_BOT_TOKEN`, `BOT_WEBAPP_URL`, and `ADMIN_TELEGRAM_IDS`, then run the `bot` compose service.

User commands:

- `/start` and `/menu` create or update a Telegram-only user and open the control center.
- `/profile` opens the Mini App editor.
- `/preview` shows a quick public-card preview.
- `/tips` suggests what to improve next.
- `/stats` shows views, contact clicks, QR scans, leads, completion, weekly score, and conversion.
- `/leads` shows latest client requests.
- `/available on|off` toggles the available-for-work block.
- `/notifications on|off` toggles view and contact-click alerts. Client lead alerts stay enabled.
- `/qr` sends the public card QR as PNG.
- `/share` returns ready-to-post publication copy.
- `/catalog` opens developer discovery.
- `/login` issues a website username and one-time password for Telegram-only users.
- `/top` shows popular public cards for the week.

Admin commands:

- `/broadcast <text>` sends a message to Telegram users.
- `/ban <id|@username|email>` blocks a user.
- `/unban <id|@username|email>` unblocks a user.
- `/moderation` lists recent cards with show/hide inline controls.

## Domains And Self-Hosted Pages

DevCard supports three public delivery modes:

- Slug URL: `https://vexory.xyz/u/alex`
- Platform subdomain: `https://alex.vexory.xyz`
- Custom domain: `https://dev.alex.dev`

The backend resolves custom domains through:

- `GET /api/devcards/public-domain?host=<domain>` for public cards.
- `GET /api/devcards/public-domain-site?host=<domain>` for self-hosted pages.
- `GET /api/internal/tls-check?domain=<subdomain>` for Caddy on-demand TLS guards.

Self-hosted pages are stored on the card as safe text files. Allowed extensions are `html`, `htm`, `css`, `js`, `txt`, `json`, and `svg`. Publishing requires an `index.html` file.

## API Highlights

- `POST /api/auth/register` creates a website account and default card.
- `POST /api/auth/login` accepts an email or Telegram-issued username.
- `POST /api/auth/telegram` validates Telegram Mini App `initData`.
- `POST /api/auth/web-credentials` issues website credentials for Telegram-only users.
- `GET /api/devcards/mine` returns all cards owned by the current user.
- `POST /api/devcards` creates another card for the current user.
- `PUT /api/devcards/{card_id}` updates profile, appearance, domains, layout, and publish state.
- `GET /api/devcards/{card_id}/history` returns recent card snapshots.
- `GET /api/devcards/github/projects?username=octocat` imports public repositories.
- `GET /api/devcards/public/catalog` returns searchable public catalog results.
- `GET /api/devcards/public/top` returns weekly top cards.
- `GET /api/devcards/public/{slug}` returns a public card and records a view.
- `POST /api/devcards/public/{slug}/click` records a contact click and can notify the owner.
- `POST /api/devcards/public/{slug}/lead` stores a client request and notifies the owner.
- `GET /api/devcards/public/{slug}/qr` records a QR scan and redirects to the public card.
- `GET /api/devcards/me/leads` returns the current user's latest client leads.
- `GET /api/devcards/{card_id}/site` returns self-hosted files for the owner.
- `PUT /api/devcards/{card_id}/site/file` saves a self-hosted file.
- `PATCH /api/devcards/{card_id}/site/settings` enables or disables the self-hosted site.
- `/api/admin/*` requires an admin JWT.

## VPS Notes

See [docs/VPS.md](docs/VPS.md) for a longer VPS deployment guide.

Production checklist:

- Point `PUBLIC_BASE_URL` and `BOT_WEBAPP_URL` to HTTPS URLs.
- Keep `.env` only on the server.
- Use a strong `JWT_SECRET`, admin password, and PostgreSQL password.
- Put the web container behind Nginx, Caddy, or Traefik.
- For platform subdomains, add wildcard DNS such as `*.vexory.xyz`.
- For Caddy on-demand TLS, use `/api/internal/tls-check` as the permission endpoint.
- For custom domains, proxy all accepted hosts to the same web container and issue HTTPS certificates.
- Back up PostgreSQL regularly.

## Repository Assets

- Icon PNG: [docs/assets/devcard-icon.png](docs/assets/devcard-icon.png)
- Preview PNG: [docs/assets/devcard-preview.png](docs/assets/devcard-preview.png)
- Frontend favicon/OG copies live in `frontend/public`.

## License

Add your preferred license before accepting external contributions.
