
import { marketPrices } from "@/mocks";
import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";

export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;

  try {
    const sql = await getDatabase();

    await sql`
      CREATE TABLE IF NOT EXISTS market_prices (
        crop TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;

    for (const price of marketPrices) {
      await sql`
        INSERT INTO market_prices (crop, data)
        VALUES (${price.crop}, ${JSON.stringify(price)}::jsonb)
        ON CONFLICT (crop) DO NOTHING
      `;
    }

    const rows = await sql`
      SELECT data FROM market_prices ORDER BY crop
    `;

    return privateJson(rows.map((row) => row.data));
  } catch (error) {
    logApiFailure("GET /api/market/prices", error);
    return privateJson({ error: "Unable to load market prices" }, 503);
  }
}

