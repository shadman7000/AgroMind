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
- Neon Postgres for account-scoped farms, fields, soil readings, jobs, plans, decision audit logs, outcome memory, chat history, what-if scenarios, and persisted market prices; weather remains mocked
- Google Gemini (`@google/genai`) multi-agent daily planner (4 specialist agents + coordinator conflict resolution with deterministic fallback) and Farm Copilot chatbox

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
   `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, and
   optionally `GEMINI_API_KEY` (plus `GEMINI_MODEL`, defaulting to `gemini-2.5-flash`).
   Generate a unique secret with `npx auth secret`.
3. In Vercel **Settings → Environment Variables**, set the same four variables
   for each environment you deploy (Preview and/or Production), then redeploy.
   Keep all four server-side; do not use a `NEXT_PUBLIC_` prefix.
4. Visit the deployment root to sign in. The protected app pages redirect to `/`
   when no session exists. The health check is
   `https://YOUR-DEPLOYMENT-DOMAIN/api/health`.

The first authenticated request automatically ensures required Neon tables exist. Farm, field, plan, audit, outcome, chat, and what-if data is scoped by Google's stable account subject. Soil readings are persisted in Neon Postgres through `/api/soil` and `/api/fields/[id]/soil`. Weather is served by a protected API stub returning mock data. Market prices are stored in Neon Postgres and served through `/api/market/prices`, and `POST /api/plan/generate` runs the Gemini multi-agent orchestrator over live farm state (with a deterministic fallback when `GEMINI_API_KEY` is unset).

The API is same-origin with the frontend by default, so no CORS configuration or
frontend API URL is needed. `NEXT_PUBLIC_API_URL` is optional and can point the
shared client at another API origin; leave it empty for same-origin `/api` routes.

## Database Schema, Migrations & Seeding

See [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) for the ER diagram and
table reference. Apply versioned SQL migrations with `npm run db:migrate`, then
seed the Plot B thirsty demo data with `npm run db:seed`. Both scripts load
`.env.local` or `.env` automatically and require `DATABASE_URL`. Set
`SEED_USER_ID` to choose the account ID for the seeded rows; it defaults to
`demo-user`.

### Costing estimate formula

The costing estimate API calculates expected crop yield, revenue, total production cost, and estimated profit.

- **Total yield (kg)** = Acres × Expected yield per acre
- **Revenue (BDT)** = Total yield × Expected price per kg
- **Total cost (BDT)** = Water cost + Fertilizer cost + Labor cost + Other costs
- **Estimated profit (BDT)** = Revenue − Total cost

The calculation is deterministic: the same valid inputs always produce the same estimate. All costs and prices are provided in BDT.
See [API.md](API.md) for endpoint contracts.

## Walkthrough

See [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md).

## Testing & CI

- **Unit & API tests (Vitest)**: `npm test` (or `npm run test:watch`)
- **E2E smoke tests (Playwright)**: build first with `npm run build`, then run `npm run test:e2e`
- **CI**: [.github/workflows/ci.yml](.github/workflows/ci.yml) runs TypeScript (`tsc --noEmit`), ESLint (`npm run lint`), Vitest (`npm test`), production build (`npm run build`), and Playwright smoke tests on every push to `main` and every pull request.
