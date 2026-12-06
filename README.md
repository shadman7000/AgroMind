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
- Local data in `src/mocks/` (swap for live APIs later)

## Staging API and Neon

The app includes a same-origin API health endpoint at `/api/health`. It checks that
the server can connect to Neon and run a query. It returns `200` when the database
is reachable and `503` when `DATABASE_URL` is missing or the database is unavailable.
The demo header checks this endpoint and shows the API connection status.

To configure staging on Vercel:

1. Rotate the Neon database password if its connection string has been shared, then
   copy the replacement connection string from Neon.
2. In Vercel, open the project’s **Settings → Environment Variables** and add
   `DATABASE_URL` for the **Preview** and/or **Production** environment.
   Keep it server-only (do not add a `NEXT_PUBLIC_` prefix), then redeploy.
3. Use the resulting deployment URL followed by `/api/health` as the health check,
   for example `https://your-project.vercel.app/api/health`.

For local development, copy `.env.example` to `.env.local` and set `DATABASE_URL`
to the rotated Neon connection string. The API is same-origin with the frontend,
so no CORS configuration or frontend API URL variable is needed. Application pages
still use mock data; this first staging endpoint verifies API and database connectivity.

## Walkthrough

See [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md).
