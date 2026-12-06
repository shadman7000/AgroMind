# AgroMind

Farm decision helper for daily field work — soil, weather, costs, and a clear action plan you can accept or reject.

Visual language: Cotton Newsprint, Sumi Ink, Vermilion, and Chlorophyll.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Screens

| Route | Purpose |
|---|---|
| `/` | Sign in |
| `/today` | Today’s jobs dashboard |
| `/field` | Field layout + soil glance |
| `/soil` | Soil nutrition list |
| `/weather` | Weather + disease probability |
| `/costing` | Market prices + profit calculator |
| `/plan` | Recommended plan with rationale + Accept/Reject |
| `/what-if` | Rain-tomorrow scenario toggle |

## Stack

- Next.js + TypeScript + Tailwind CSS
- Framer Motion
- Auth.js v5 Google OAuth with JWT sessions
- Neon Postgres for account-scoped fields and plans; weather, soil, costing, and what-if remain mocked

## Staging API and Neon

The app includes a same-origin API health endpoint at `/api/health`. It checks that
the server can connect to Neon and run a query. It returns `200` when the database
is reachable and `503` when `DATABASE_URL` is missing or the database is unavailable.

### Google OAuth and Vercel

1. In Google Cloud Console, create an OAuth client ID for a **Web application**.
   Add these authorized redirect URIs:
   - Local: `http://localhost:3000/api/auth/callback/google`
   - Vercel: `https://YOUR-DEPLOYMENT-DOMAIN/api/auth/callback/google`
2. Copy `.env.example` to `.env.local` for local development and set
   `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, and `AUTH_GOOGLE_SECRET`.
   Generate a unique secret with `npx auth secret`.
3. In Vercel **Settings → Environment Variables**, set the same four variables
   for each environment you deploy (Preview and/or Production), then redeploy.
   Keep all four server-side; do not use a `NEXT_PUBLIC_` prefix.
4. Visit the deployment root to sign in. The protected app pages redirect to `/`
   when no session exists. The health check is
   `https://YOUR-DEPLOYMENT-DOMAIN/api/health`.

The first authenticated request to `/api/fields` or `/api/plan` creates the
`fields` and `plans` tables if needed. Data is scoped by Google's stable account
subject. Weather, soil, costing, and what-if are served by protected API stubs
that currently return mock data.
The API is same-origin with the frontend by default, so no CORS configuration or
frontend API URL is needed. `NEXT_PUBLIC_API_URL` is optional and can point the
shared client at another API origin; leave it empty for same-origin `/api` routes.
See [API.md](API.md) for endpoint contracts.

## Walkthrough

See [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md).
