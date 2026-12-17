# AgroMind Database Schema

The schema stores account-owned farm data in Neon Postgres and keeps shared
reference snapshots (weather and market prices) separate. JSONB payloads retain
the application entity shapes while indexed columns support ownership and
date-based lookups.

## ER diagram

```mermaid
erDiagram
    users ||--o{ farms : owns
    users ||--o{ fields : owns
    users ||--o{ soil_readings : owns
    users ||--o{ jobs : owns
    users ||--o{ plans : owns
    users ||--o{ what_if_scenarios : owns
    users ||--o{ decision_audit : logs
    users ||--o{ decision_outcomes : records
    users ||--o{ chat_messages : sends
    fields ||--o{ soil_readings : "identified by field_id"

    users {
        TEXT id PK
        TEXT name
        TEXT email
        TEXT image
        TEXT locale
        TIMESTAMPTZ updated_at
    }
    farms {
        TEXT id PK
        TEXT user_id PK
        JSONB data
        TIMESTAMPTZ updated_at
    }
    fields {
        TEXT id PK
        TEXT user_id PK
        JSONB data
        TIMESTAMPTZ updated_at
    }
    soil_readings {
        TEXT id PK
        TEXT user_id PK
        TEXT field_id
        DATE reading_date
        JSONB data
        TIMESTAMPTZ updated_at
    }
    weather_snapshots {
        TEXT location PK
        JSONB forecast
        JSONB stations
        JSONB monthly_outlook
        JSONB disease_risks
        TIMESTAMPTZ updated_at
    }
    market_prices {
        TEXT crop PK
        JSONB data
        TIMESTAMPTZ updated_at
    }
    jobs {
        TEXT id PK
        TEXT user_id PK
        DATE job_date PK
        JSONB data
        TIMESTAMPTZ updated_at
    }
    plans {
        TEXT id PK
        TEXT user_id PK
        JSONB actions
        TIMESTAMPTZ updated_at
    }
    what_if_scenarios {
        TEXT id PK
        TEXT user_id PK
        JSONB controls
        JSONB result
        TIMESTAMPTZ updated_at
    }
    decision_audit {
        TEXT id PK
        TEXT user_id PK
        TEXT event_type
        JSONB payload
        TIMESTAMPTZ created_at
    }
    decision_outcomes {
        TEXT id PK
        TEXT user_id PK
        TEXT action_id
        TEXT action_title
        TEXT rating
        TEXT note
        TIMESTAMPTZ created_at
    }
    chat_messages {
        TEXT id PK
        TEXT user_id PK
        TEXT role
        TEXT content
        TEXT source
        TIMESTAMPTZ created_at
    }
    schema_migrations {
        TEXT version PK
        TIMESTAMPTZ applied_at
    }
```

The ownership and field-to-reading links in the diagram describe application
relationships. Existing API tables do not declare SQL foreign keys, preserving
their established schemas and allowing the existing routes to continue to
operate unchanged.

## Table reference

| Table | Primary key | Entity / contents |
|---|---|---|
| `users` | `id` | Account profile; `id` is the stable Auth.js/Google subject. |
| `farms` | `(user_id, id)` | User-owned `Farm` JSONB in `data`. |
| `fields` | `(user_id, id)` | User-owned `FieldPlot` JSONB in `data`. |
| `soil_readings` | `(user_id, id)` | User-owned `SoilReading` JSONB; `field_id` and `reading_date` support field history. |
| `weather_snapshots` | `location` | Shared weather data: `WeatherDay[]`, `WeatherStation[]`, `MonthlyOutlook[]`, and `DiseaseRisk[]`. |
| `market_prices` | `crop` | Shared `MarketPrice` JSONB in `data`. |
| `jobs` | `(user_id, job_date, id)` | User-owned `TodayJob` JSONB in `data`. |
| `plans` | `(user_id, id)` | User-owned `PlanAction[]` JSONB in `actions`. |
| `what_if_scenarios` | `(user_id, id)` | User-owned scenario `controls` and calculated `result` JSONB. |
| `decision_audit` | `(user_id, id)` | User-owned audit log of AI plan generations, status changes, and logged outcomes. |
| `decision_outcomes` | `(user_id, id)` | User-reported outcome ratings (`helped`/`neutral`/`hurt`) and notes fed back into future AI planning. |
| `chat_messages` | `(user_id, id)` | User-owned Farm Copilot conversation history and AI reply sources. |
| `schema_migrations` | `version` | Applied migration identifiers and timestamps. |

Every application table that stores JSONB data also has an `updated_at`
timestamp with a `NOW()` default, except `schema_migrations`, which uses
`applied_at`. The `soil_readings_user_field_date_idx` index covers
`(user_id, field_id, reading_date DESC)`.

## Compatibility and migration

`db/migrations/001_initial_schema.sql` uses `CREATE TABLE IF NOT EXISTS` for
every table and `CREATE INDEX IF NOT EXISTS` for the soil history index. The
definitions for `fields`, `plans`, `jobs`, `market_prices`, `soil_readings`, and
`farms` match the existing Neon API schemas, including their column names and
primary keys. Running the migration on a database already initialized by the
application is safe; it adds missing tables without replacing or rewriting
existing records.
