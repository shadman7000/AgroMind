import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";

type NominatimItem = {
  display_name?: string;
  lat?: string;
  lon?: string;
  address?: {
    village?: string;
    town?: string;
    city?: string;
    county?: string;
    state_district?: string;
    state?: string;
    country?: string;
  };
};

function formatCompactName(item: NominatimItem): string {
  const addr = item.address;
  const primary =
    addr?.village || addr?.town || addr?.city || addr?.county || addr?.state_district;
  const secondary = addr?.state_district || addr?.state || addr?.country;
  if (primary && secondary && primary !== secondary) {
    return `${primary}, ${secondary}`;
  }
  if (primary) return primary;
  if (typeof item.display_name === "string") {
    return item.display_name
      .split(",")
      .slice(0, 2)
      .map((part) => part.trim())
      .filter(Boolean)
      .join(", ");
  }
  return "Selected location";
}

export async function GET(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;

  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("q") ?? "").trim();

  if (query.length < 2) {
    return privateJson({ results: [] });
  }
  if (query.length > 120) {
    return privateJson({ error: "Search query is too long" }, 400);
  }

  try {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.search = new URLSearchParams({
      format: "jsonv2",
      q: query,
      limit: "5",
      addressdetails: "1",
    }).toString();

    const response = await fetch(url, {
      headers: {
        "User-Agent": "AgroMind/1.0 (farm-decision-copilot)",
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      throw new Error(`Nominatim returned ${response.status}`);
    }

    const raw = (await response.json()) as NominatimItem[];
    const results = raw
      .map((item) => {
        const latitude = Number(item.lat);
        const longitude = Number(item.lon);
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
          return null;
        }
        return {
          name: formatCompactName(item),
          fullName: item.display_name ?? formatCompactName(item),
          latitude: Number(latitude.toFixed(4)),
          longitude: Number(longitude.toFixed(4)),
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

    return privateJson({ results });
  } catch (error) {
    logApiFailure("GET /api/locations/search", error);
    return privateJson({ results: [] });
  }
}
