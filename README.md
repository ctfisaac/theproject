# Subway — Node.js / UGX migration foundation

Native Node.js Express application (no PHP, Apache, Docker, or apt-get).

## Features
- Node.js 20+ / Express
- PostgreSQL users + persistent sessions (`connect-pg-simple`)
- Registration, login, logout, bcrypt password hashing
- CSRF protection, rate limiting, Helmet security headers
- UGX currency formatting
- `/healthz` health endpoint for Render / other hosts
- Responsive account portal UI
- Ready-to-use Render Blueprint (`render.yaml`)

## Deploy to Render (recommended)

### Option A – Blueprint (easiest)
1. Push this folder to a GitHub/GitLab repo.
2. In Render Dashboard → **New → Blueprint**.
3. Select the repository. Render reads `render.yaml` and creates:
   - a free Node web service
   - a free PostgreSQL database
   - `DATABASE_URL` and `SESSION_SECRET` automatically
4. Wait for the first deploy. Health check path is `/healthz`.

### Option B – Manual setup
1. **New → Web Service**, connect the repo.
   - Runtime: Node
   - Build command: `npm install`
   - Start command: `npm start`
   - Node version: 20+
2. **New → PostgreSQL** (Free or Basic-256mb).
3. On the web service → **Environment**:
   - `DATABASE_URL` = Internal Database URL from the Postgres dashboard (or link the database)
   - `SESSION_SECRET` = any long random string (or let Render generate it)
   - `NODE_ENV` = `production`
   - `PGSSLMODE` = `require` (optional; the app auto-detects Render)
4. Redeploy.

### Important
- Free Postgres on Render expires after ~30 days. Upgrade or export data before then.
- Always use the **Internal** connection string when the web service and database are in the same region.

## Deploy on other platforms

| Platform   | Notes |
|------------|-------|
| Railway    | Add Postgres plugin → `DATABASE_URL` is injected automatically |
| Fly.io     | `fly postgres create` then `fly secrets set DATABASE_URL=...` |
| Heroku     | `heroku addons:create heroku-postgresql` |
| DigitalOcean App Platform | Attach managed Postgres and map `DATABASE_URL` |
| Any VPS    | Install Postgres, set `DATABASE_URL` and `SESSION_SECRET` in the process environment |

The app only needs two environment variables:
- `DATABASE_URL` – PostgreSQL connection string
- `SESSION_SECRET` – long random secret for signing cookies

## Run locally
```bash
cp .env.example .env
# Edit DATABASE_URL and SESSION_SECRET
npm install
npm start
```
Open http://localhost:3000

## Troubleshooting

| Error | Fix |
|-------|-----|
| `DATABASE_URL is required` | Create / link a PostgreSQL database and set the env var. Blueprint does this automatically. |
| Database connection timeout | Check the database is running and reachable (use Internal URL on Render). |
| `password authentication failed` | Copy the correct connection string from the database dashboard. |
| SSL / certificate errors | The app sets `rejectUnauthorized: false` in production; also set `PGSSLMODE=require`. |
| Health check fails | Ensure `/healthz` returns 200 after the database is up. |

Do **not** commit `.env`, production secrets, or customer data.

## Migration scope
This is a clean Node.js foundation, **not** a full port of the original Laravel application. Investment packages, wallet, deposits, withdrawals, referrals, admin dashboard and historical data are not included. Do not collect real funds with this version.

## UGX
Account UI formats amounts as UGX with zero decimal places (display only).
