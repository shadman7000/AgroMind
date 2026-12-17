# API contract

## Base URL and authentication

The shared client reads `NEXT_PUBLIC_API_URL`. When it is unset or empty, requests
use same-origin paths such as `/api/today`. When set, its trailing slash is removed
and it is prefixed to each API path. Requests send JSON and use
`credentials: "include"`.

All endpoints except `/api/health` require a signed-in Auth.js session cookie.
Unauthenticated requests return `401` with `{ "error": "Unauthorized" }`. The
browser client does not send a `user_id`; account ownership is derived from the
verified session. If the API base URL is cross-origin, the API host must allow the
frontend origin with credentialed CORS, and the session cookie must be valid for
that deployment.

## Endpoints

### `GET /api/health` — Live - Neon (200 or 503)

No authentication required.

- `200`: `{ "status": "ok", "database": "connected" }`
- `503`: `{ "status": "error", "database": "unconfigured" }` when `DATABASE_URL`
  is absent, or `{ "status": "error", "database": "unavailable" }` when the
  database query fails.

### `GET /api/me` — Live - Auth (200)

Returns the authenticated account. No request body.

```json
{
  "id": "google-provider-subject",
  "name": "Example User",
  "email": "user@example.com",
  "image": "https://example.com/avatar.png"
}
```

`name`, `email`, and `image` may be `null`.

### `GET /api/farms/[id]` — Live - Neon Postgres

Returns the requested farm for the authenticated user. A user's demo farm is
seeded on first request if they do not have a farm record.

```json
{
  "id": "farm-demo-1",
  "name": "Shondha Fields",
  "location": "Savar, Dhaka",
  "crop": "Boro rice + leafy greens",
  "greeting": "Good morning — the field looks thirsty in plot B."
}
```

- `200`: Farm JSON.
- `400`: `{ "error": "Invalid farm ID" }` when the ID is empty or longer than
  100 characters.
- `401`: `{ "error": "Unauthorized" }`.
- `404`: `{ "error": "Farm not found" }` when the farm is not owned by the user.
- `503`: `{ "error": "Unable to load farm" }` on database failure.

### `GET /api/farms` & `POST /api/farms` — Live - Neon Postgres (200 / 201)

- `GET` (200): returns `{ "activeFarmId": string, "farms": (Farm & { plotCount: number })[] }`.
- `POST` (201): creates a new farm `{ "name": string, "location": string, "latitude": number, "longitude": number, "crop"?: string }`, sets it active, seeds a starter plot for its location, and returns `{ "farm": Farm, "activeFarmId": string }`.

### `PATCH /api/farms/[id]` & `DELETE /api/farms/[id]` — Live - Neon Postgres (200)

- `PATCH` (200): updates `{ "active"?: boolean, "name"?: string, "crop"?: string, "location"?: string, "latitude"?: number, "longitude"?: number }`. Setting `active: true` switches the active farm across all screens.
- `DELETE` (200): deletes a saved farm and returns `{ "success": true, "activeFarmId": string }` (`409` if only one farm remains).

### `GET /api/locations/search?q=...` — Live - OpenStreetMap Nominatim (200)

Protected proxy that searches OpenStreetMap Nominatim (up to 5 places) and
returns `{ "results": [{ "name": string, "fullName": string, "latitude": number, "longitude": number }] }`.

### `GET /api/locations/reverse?lat=...&lon=...` — Live - OpenStreetMap Nominatim (200)

Protected proxy that reverse-geocodes coordinates into `{ "name": string, "fullName": string, "latitude": number, "longitude": number }`.
Returns `400` for invalid coordinates.

### `GET /api/farms/[id]/fields` — Live - Neon Postgres

Returns the authenticated user's `FieldPlot[]` for the requested farm. The farm
is seeded if needed, and demo fields are seeded if the user has no fields.

- `200`: `FieldPlot[]` (see the shape below).
- `400`: `{ "error": "Invalid farm ID" }` when the ID is empty or longer than
  100 characters.
- `401`: `{ "error": "Unauthorized" }`.
- `404`: `{ "error": "Farm not found" }` when the farm is not owned by the user.
- `503`: `{ "error": "Unable to load farm fields" }` on database failure.

### `GET /api/fields` — Live - Neon (200; database failure returns 503)

Returns the signed-in user's fields as a JSON array of `FieldPlot`.

### `POST /api/fields` — Live - Neon (201)

Request body is one `FieldPlot`; returns the created field with `201`. Invalid
data returns `400`, an existing ID or field limit returns `409`, and database
failures return `503`.

### `PUT /api/fields` — Live - Neon (200)

Replace the signed-in user's fields. Send either `{ "fields": [...] }` (an array
of 1–7 `FieldPlot` objects) or `{ "reset": true }` to restore the demo field
set. Returns the resulting `FieldPlot[]` with `200`; invalid data returns `400`
and database failures return `503`.

### `/api/fields/[id]` — Live - Neon

- `GET` (200): returns one `FieldPlot`.
- `PUT` (200): request body is a complete `FieldPlot` whose `id` matches the path;
  returns the updated field.
- `PATCH` (200): accepts a partial `FieldPlot` without `id`, merges it with the
  current field, validates the complete result, and returns the updated field.
  The ID cannot be changed.
- `DELETE` (200): returns `{ "success": true }`. At least one field must remain.
- `PATCH` returns `400` for an invalid path ID, malformed/non-object JSON,
  unsupported keys, attempted ID changes, or invalid field values. It returns
  `404` with `{ "error": "Field not found" }` for missing or non-owned fields,
  and `503` with `{ "error": "Unable to update field" }` on database failure.
- `PUT` invalid data returns `400`. Missing or non-owned IDs return `404` with
  `{ "error": "Field not found" }`; attempting to delete the final field returns
  `409`. Database failures return `503`.

`FieldPlot` shape:

```json
{
  "id": "field-b",
  "name": "Plot B · East",
  "crop": "Leafy greens",
  "areaAcres": 0.8,
  "statusNote": "Soil looks thirsty",
  "moisturePct": 28,
  "moistureHistory": [42, 39, 36, 34, 32, 30, 28],
  "nitrogen": 22,
  "phosphorus": 14,
  "potassium": 19,
  "ph": 6.1,
  "row": 1,
  "col": 2
}
```

### `/api/plan` — Live - Neon (200)

- `GET` (200): returns `{ "actions": PlanAction[] }`.
- `PUT` (200): request body is `{ "actions": PlanAction[] }` to save a plan, or
  `{ "reset": true }` to restore the demo plan. Returns
  `{ "actions": PlanAction[] }`; invalid data returns `400` and database
  failures return `503`.

### `GET /api/plan/today` — Live - Neon (200)

Returns the authenticated user's saved `{ "actions": PlanAction[] }`, validating
stored actions and falling back to the seeded demo plan when none is saved yet.
Returns `500` if stored plan data is invalid and `503` on database failure.

### `PATCH /api/plan/actions/[id]` — Live - Neon (200)

Updates a single action's `status` (`"pending" | "accepted" | "rejected"`) in
the user's current plan, logs an `action_status_changed` entry in
`decision_audit`, and returns `{ "actions": PlanAction[] }`.

- `400`: `{ "error": "Invalid action ID" }` or `{ "error": "Invalid action status" }`.
- `401`: `{ "error": "Unauthorized" }`.
- `404`: `{ "error": "Plan action not found" }`.
- `503`: `{ "error": "Unable to update plan action" }`.

### `POST /api/plan/generate` — Live - Gemini Multi-Agent + Neon (200)

Fuses the user's live Neon `farm`, `fields`, `soil_readings`, `market_prices`,
`decision_outcomes`, and current weather/disease signals into a `FieldState`,
runs 4 specialist agents + 1 coordinator agent via `@google/genai` (with
deterministic multi-agent fallback if `GEMINI_API_KEY` is unset or unavailable),
persists the generated actions to `plans`, and records a `plan_generated` entry
in `decision_audit`.

Optional request body: `{ "locale": "en" | "bn" }` (defaults to `"en"`).

Returns:
`{ "actions": PlanAction[], "summary": string, "conflicts": ConflictResolution[], "specialists": SpecialistReport[], "source": "gemini" | "fallback", "model": string | null, "locale": "en" | "bn", "auditId": string }`.

### `POST /api/plan/translate` — Live - Gemini + Neon (200)

Translates the currently stored AI plan and its latest `plan_generated` audit
metadata (`summary`, `specialists`, `conflicts`, `actions`) into `{ "locale": "en" | "bn" }`
and persists the translated copy. Returns `{ "actions": PlanAction[], "latestGeneration": LatestGenerationMeta | null, "translated": boolean }`.

### `GET /api/plan/audit` — Live - Neon (200)

Returns the user's latest plan generation metadata, recent `decision_audit`
events, and recent `decision_outcomes`:
`{ "latestGeneration": LatestGenerationMeta | null, "audit": AuditEntry[], "outcomes": DecisionOutcome[] }`.

### `POST /api/plan/outcomes` — Live - Neon (201)

Records a farmer-reported outcome for an action so future AI plan runs adjust
using outcome memory, and logs an `outcome_logged` event in `decision_audit`.
Request body: `{ "actionId": string, "actionTitle": string, "rating": "helped" | "neutral" | "hurt", "note"?: string }`.

### `/api/chat` — Live - Gemini Farm Copilot + Neon (200 / 201)

- `GET` (200): returns the user's latest 30 chat messages (`{ "messages": ChatMessage[] }`).
- `POST` (201): accepts `{ "message": string, "locale"?: "en" | "bn" }`, answers using Gemini grounded in live `FieldState` (with deterministic fallback), persists both messages in `chat_messages`, and returns `{ "userMessage": ChatMessage, "assistantMessage": ChatMessage, "source": "gemini" | "fallback", "model": string | null }`.
- `DELETE` (200): clears the user's `chat_messages` history and returns `{ "success": true }`.

`PlanAction` shape:

```json
{
  "id": "p1",
  "title": "Water Plot B · 180 liters",
  "detail": "Morning irrigation before 9am.",
  "why": "Moisture is low, so irrigate early.",
  "costBdt": 90,
  "expectedBenefit": "Protect yield",
  "category": "water",
  "status": "pending"
}
```

`category` is `water`, `fertilizer`, `pest`, `harvest`, or `monitor`.
`status` is `pending`, `accepted`, or `rejected`.

### `GET /api/today` — Hybrid - Neon + Mock (200)

Returns the assembled today dashboard data (`farm`, `fields`, `marketPrices`,
`todayJobs`, and `todayPlan` loaded from Neon Postgres with idempotent demo
seeding; `recentTempHistory`, `diseaseRisks`, `weatherForecast`, and
`weatherStations` from mocks) with this exact response shape:

```ts
{
  "farm": {
    "id": "farm-demo-1",
    "name": "Shondha Fields",
    "location": "Savar, Dhaka",
    "crop": "Boro rice + leafy greens",
    "greeting": "Good morning — the field looks thirsty in plot B."
  },
  "fields": FieldPlot[],
  "recentTempHistory": number[],
  "diseaseRisks": DiseaseRisk[],
  "marketPrices": MarketPrice[],
  "todayJobs": TodayJob[],
  "todayPlan": { "actions": PlanAction[] },
  "weatherForecast": WeatherDay[],
  "weatherStations": WeatherStation[]
}
```

`Farm` has `id`, `name`, `location`, `crop`, and `greeting` string properties.
Array entry shapes are specified below or in the `FieldPlot` and `PlanAction`
sections.

### `GET /api/jobs/today` — Live - Neon Postgres (200)

Idempotently seeds and returns today's jobs (`Asia/Dhaka` date) for the
authenticated user as `{ "jobs": TodayJob[] }`. Returns `503` on database
failure.

### `GET /api/soil` — Live - Neon Postgres (200; database failure returns 503)

Returns `SoilReading[]` (each array item has this shape):

```json
[
  {
    "id": "s1",
    "fieldId": "field-b",
    "fieldName": "Plot B · East",
    "date": "2026-10-30",
    "nitrogen": 22,
    "phosphorus": 14,
    "potassium": 19,
    "moisturePct": 28,
    "ph": 6.1,
    "note": "Moisture dropped after two dry days."
  }
]
```

On the first request for a user with no soil readings, demo readings are seeded
from the mock dataset. Seeding is idempotent and existing readings are not
overwritten. Subsequent requests return that user's persisted readings.

### `GET /api/fields/[id]/soil` — Live - Neon Postgres (200)

Returns the current field name and the user's soil readings for that field,
ordered newest first. The `latest` value is the first history entry, or `null`
when the field has no readings.

```json
{
  "fieldId": "field-b",
  "fieldName": "Plot B · East",
  "latest": {
    "id": "s1",
    "fieldId": "field-b",
    "fieldName": "Plot B · East",
    "date": "2026-10-30",
    "nitrogen": 22,
    "phosphorus": 14,
    "potassium": 19,
    "moisturePct": 28,
    "ph": 6.1,
    "note": "Moisture dropped after two dry days."
  },
  "history": [
    {
      "id": "s1",
      "fieldId": "field-b",
      "fieldName": "Plot B · East",
      "date": "2026-10-30",
      "nitrogen": 22,
      "phosphorus": 14,
      "potassium": 19,
      "moisturePct": 28,
      "ph": 6.1,
      "note": "Moisture dropped after two dry days."
    }
  ]
}
```

For a field without readings, `latest` is `null` and `history` is `[]`.

- `400`: `{ "error": "Invalid field ID" }` for an empty ID or one longer than
  100 characters.
- `401`: `{ "error": "Unauthorized" }`.
- `404`: `{ "error": "Field not found" }` when the field does not belong to the
  authenticated user.
- `503`: `{ "error": "Unable to load field soil readings" }` on database failure.

### `GET /api/weather` — Stub - Mock (200)

Returns this exact response shape:

```ts
{
  "diseaseRisks": DiseaseRisk[],
  "monthlyOutlook": MonthlyOutlook[],
  "weatherForecast": WeatherDay[],
  "weatherStations": WeatherStation[]
}
```

### `GET /api/costing` — Stub - Mock (200)

Returns `MarketPrice[]` (each array item has this shape):

```json
[
  {
    "crop": "Boro rice",
    "unit": "per maund",
    "priceBdt": 1480,
    "changePct": 2.4,
    "market": "Savar local",
    "priceHistory": [1410, 1425, 1440, 1455, 1460, 1472, 1480]
  }
]
```
### `GET /api/market/prices` — Live - Neon Postgres (200)

Returns market prices stored in the `market_prices` table in Neon Postgres.

- Requires an authenticated session.
- On first request, the table is created if it does not exist.
- Initial market prices are seeded from demo data.
- Existing prices are preserved; the endpoint does not overwrite them.
- These are persisted demo prices, not a live market feed.

Returns `MarketPrice[]` using the same response structure documented for `GET /api/costing`.


### `POST /api/costing/estimate` — Live - Calculation (200)

Calculates estimated crop yield, revenue, total costs, and profit.

Request body:
{
  "acres": 1,
  "expectedYieldKgPerAcre": 120,
  "expectedPricePerKg": 42,
  "waterCostBdt": 90,
  "fertilizerCostBdt": 112,
  "laborCostBdt": 250,
  "otherCostBdt": 0
}

All required values must be non-negative numbers. acres and expectedYieldKgPerAcre must be greater than zero. otherCostBdt is optional.

200 response:
{
  "acres": 1,
  "totalYieldKg": 120,
  "revenueBdt": 5040,
  "totalCostBdt": 452,
  "estimatedProfitBdt": 4588,
  "breakdown": {
    "waterCostBdt": 90,
    "fertilizerCostBdt": 112,
    "laborCostBdt": 250,
    "otherCostBdt": 0
  }
}

400: Invalid JSON body or invalid costing inputs.
401: Unauthorized.
500: Unable to calculate estimate.

Formula:
Total yield = acres × expected yield per acre.
Revenue = total yield × expected price per kg.
Total cost = water + fertilizer + labor + other costs.
Estimated profit = revenue − total cost.

### `/api/what-if` — Live - Neon Persistence (200; POST returns 400 for invalid input)

- `GET` (200): returns the user's latest saved scenario from `what_if_scenarios`
  (or the default scenario if none saved yet) as
  `{ "controls": WhatIfControls, "result": WhatIfResult }`.
- `POST` (200): accepts `{ "controls": WhatIfControls }`, evaluates it,
  persists it to `what_if_scenarios` (`id = 'latest'`), and returns the same
  shape. Invalid inputs return `400` with
  `{ "error": "Invalid what-if controls" }`.

`WhatIfControls`:

```json
{
  "rainProbability": 25,
  "waterPrice": 18,
  "laborHours": 4,
  "greensPriceChange": 2
}
```

`rainProbability` must be 0–100, `waterPrice` 8–40, `laborHours` 1–10, and
`greensPriceChange` -15–15.

`WhatIfResult` has this exact shape (`actions` contains `PlanAction[]`):

```ts
{
  "rainy": false,
  "wateringLiters": 190,
  "fertilizerKg": 4,
  "waterCost": 34,
  "laborCost": 320,
  "expectedProfitBdt": 3714,
  "diseaseRiskPct": 35,
  "planSummary": string,
  "riskNote": string,
  "actions": PlanAction[]
}
```

## Shared response types

- `DiseaseRisk`: `{ "name": string, "probabilityPct": number, "plainTalk":
  string, "advice": string, "probabilityHistory": number[] }`
- `MonthlyOutlook`: `{ "month": string, "avgHighC": number, "avgLowC": number,
  "rainDays": number, "rainfallMm": number, "plainTalk": string }`
- `WeatherDay`: `{ "day": string, "tempC": number, "humidityPct": number,
  "rainChancePct": number, "summary": string, "highC": number, "lowC": number,
  "windKmh": number }`
- `WeatherStation`: `{ "id": string, "name": string, "distanceKm": number,
  "tempC": number, "humidityPct": number, "rainfallMmToday": number,
  "updatedLabel": string, "note": string }`
- `TodayJob`: `{ "id": string, "title": string, "detail": string,
  "priority": "high" | "medium" | "low", "fieldName": string,
  "icon": "water" | "fertilizer" | "pest" | "check" }`
- `MarketPrice`: `{ "crop": string, "unit": string, "priceBdt": number,
  "changePct": number, "market": string, "priceHistory": number[] }`
- `SoilReading`: `{ "id": string, "fieldId": string, "fieldName": string,
  "date": string, "nitrogen": number, "phosphorus": number, "potassium": number,
  "moisturePct": number, "ph": number, "note": string }`

All mock-backed responses remain protected and are placeholders for future data
providers.
