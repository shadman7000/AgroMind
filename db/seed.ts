import { loadEnvConfig } from "@next/env";
import { neon } from "@neondatabase/serverless";
import {
  defaultWhatIf,
  diseaseRisks,
  evaluateWhatIf,
  farm,
  fields,
  marketPrices,
  monthlyOutlook,
  soilHistory,
  todayJobs,
  todayPlan,
  weatherForecast,
  weatherStations,
} from "../src/mocks";

function getTodayDate() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  return `${year}-${month}-${day}`;
}

async function seed() {
  loadEnvConfig(process.cwd());
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not configured. Set it in .env.local or .env.");
  }

  const sql = neon(databaseUrl);
  const userId = process.env.SEED_USER_ID || "demo-user";
  const today = getTodayDate();

  await sql`
    INSERT INTO users (id, name, email, image, locale)
    VALUES (${userId}, 'Demo User', NULL, NULL, 'en')
    ON CONFLICT (id) DO NOTHING
  `;

  await sql`
    INSERT INTO farms (id, user_id, data)
    VALUES (${farm.id}, ${userId}, ${JSON.stringify(farm)}::jsonb)
    ON CONFLICT (user_id, id) DO NOTHING
  `;

  for (const field of fields) {
    await sql`
      INSERT INTO fields (id, user_id, data)
      VALUES (${field.id}, ${userId}, ${JSON.stringify(field)}::jsonb)
      ON CONFLICT (user_id, id) DO NOTHING
    `;
  }

  for (const reading of soilHistory) {
    await sql`
      INSERT INTO soil_readings (id, user_id, field_id, reading_date, data)
      VALUES (
        ${reading.id},
        ${userId},
        ${reading.fieldId},
        ${reading.date},
        ${JSON.stringify(reading)}::jsonb
      )
      ON CONFLICT (user_id, id) DO NOTHING
    `;
  }

  await sql`
    INSERT INTO weather_snapshots (
      location, forecast, stations, monthly_outlook, disease_risks
    )
    VALUES (
      ${farm.location},
      ${JSON.stringify(weatherForecast)}::jsonb,
      ${JSON.stringify(weatherStations)}::jsonb,
      ${JSON.stringify(monthlyOutlook)}::jsonb,
      ${JSON.stringify(diseaseRisks)}::jsonb
    )
    ON CONFLICT (location) DO NOTHING
  `;

  for (const price of marketPrices) {
    await sql`
      INSERT INTO market_prices (crop, data)
      VALUES (${price.crop}, ${JSON.stringify(price)}::jsonb)
      ON CONFLICT (crop) DO NOTHING
    `;
  }

  for (const job of todayJobs) {
    await sql`
      INSERT INTO jobs (id, user_id, job_date, data)
      VALUES (${job.id}, ${userId}, ${today}, ${JSON.stringify(job)}::jsonb)
      ON CONFLICT (user_id, job_date, id) DO NOTHING
    `;
  }

  await sql`
    INSERT INTO plans (id, user_id, actions)
    VALUES ('current', ${userId}, ${JSON.stringify(todayPlan.actions)}::jsonb)
    ON CONFLICT (user_id, id) DO NOTHING
  `;

  const scenarios = [
    { id: "base", controls: defaultWhatIf },
    {
      id: "rain_tomorrow",
      controls: { ...defaultWhatIf, rainProbability: 72 },
    },
  ];
  for (const scenario of scenarios) {
    await sql`
      INSERT INTO what_if_scenarios (id, user_id, controls, result)
      VALUES (
        ${scenario.id},
        ${userId},
        ${JSON.stringify(scenario.controls)}::jsonb,
        ${JSON.stringify(evaluateWhatIf(scenario.controls))}::jsonb
      )
      ON CONFLICT (user_id, id) DO NOTHING
    `;
  }

  console.log(`Seeded demo data for user ${userId}`);
}

seed().catch((error: unknown) => {
  console.error("Database seeding failed:", error);
  process.exitCode = 1;
});
