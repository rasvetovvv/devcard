# VPS Deployment for vexory.xyz

This guide assumes Ubuntu 24.04, Docker, Docker Compose, and a domain pointed to the VPS.

## 1. Prepare the server

```bash
sudo apt update
sudo apt install -y ca-certificates curl git nginx
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
```

Log out and back in so the Docker group is active.

## 2. Upload project

```bash
git clone <your-repo-url> /opt/devcard
cd /opt/devcard
cp .env.example .env
```

Edit `.env`:

```env
PUBLIC_BASE_URL=https://vexory.xyz
ROOT_DOMAIN=vexory.xyz
BOT_WEBAPP_URL=https://vexory.xyz/mini
POSTGRES_PASSWORD=<strong-password>
DATABASE_URL=postgresql+psycopg://devcard:<strong-password>@db:5432/devcard
JWT_SECRET=<long-random-secret>
TELEGRAM_BOT_TOKEN=<bot-token>
ADMIN_TELEGRAM_IDS=<your-telegram-id>
ADMIN_EMAIL=admin@vexory.xyz
ADMIN_PASSWORD=<strong-admin-password>
CORS_ORIGINS=https://vexory.xyz,https://www.vexory.xyz
```

## 3. Start services

```bash
docker compose up -d --build
docker compose logs -f api
```

The web container listens on `127.0.0.1:3000` from the host if you keep the default compose port.

## 4. Nginx reverse proxy

Create `/etc/nginx/sites-available/devcard`:

```nginx
server {
    listen 80;
    server_name vexory.xyz www.vexory.xyz;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Enable it:

```bash
sudo ln -s /etc/nginx/sites-available/devcard /etc/nginx/sites-enabled/devcard
sudo nginx -t
sudo systemctl reload nginx
```

For user custom domains, point the domain DNS to this VPS and add the host to Nginx as another `server_name` that proxies to the same web container. After the user saves the same host in the DevCard editor, the frontend root page will request `/api/devcards/public-domain?host=<domain>` and render the connected public card.

For platform subdomains such as `alex.vexory.xyz`, add a wildcard DNS record:

```text
*.vexory.xyz A <your-vps-ip>
```

Then route wildcard hosts to the same web container. The app resolves platform subdomains through `ROOT_DOMAIN` and the saved card `subdomain`.

## 5. HTTPS

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d vexory.xyz -d www.vexory.xyz
```

Telegram Mini Apps should be served over HTTPS, so verify `https://vexory.xyz/mini` opens before connecting the bot button.

Custom domains also need HTTPS certificates. For a small number of domains, add each domain to Nginx and run Certbot for it. For many user domains, use Caddy or Traefik with on-demand TLS after adding abuse/rate-limit controls.

## 5.1 Caddy on-demand TLS for platform subdomains

The API exposes a guard endpoint for Caddy:

```text
/api/internal/tls-check?domain=alex.vexory.xyz
```

It returns `200` only when the requested one-level platform subdomain belongs to a public DevCard. Use this endpoint as the `ask` URL in a Caddy on-demand TLS policy before allowing certificates for wildcard-style user subdomains.

Self-hosted pages are served through the same public hosts. When a card has `hosted_site_enabled=true`, the frontend root can render the uploaded `index.html` through:

- `/api/devcards/public/{slug}/site`
- `/api/devcards/public-domain-site?host=<domain>`

## 6. Bot setup

In BotFather:

- Set the bot domain to `vexory.xyz` if requested.
- Set the menu button URL to `https://vexory.xyz/mini`.
- Keep `TELEGRAM_BOT_TOKEN` only in `.env` on the server.

Restart after changes:

```bash
docker compose up -d --build
```

## 7. Backups

Back up PostgreSQL regularly:

```bash
docker compose exec db pg_dump -U devcard devcard > devcard-$(date +%F).sql
```
