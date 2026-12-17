import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { isValidCoordinates } from "@/lib/locations";

type NominatimReverse = {
  display_name?: string;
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

export async function GET(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;

  const { searchParams } = new URL(request.url);
  const lat = Number(searchParams.get("lat"));
  const lon = Number(searchParams.get("lon"));

  if (
    searchParams.get("lat") === null ||
    searchParams.get("lon") === null ||
    !isValidCoordinates(lat, lon)
  ) {
    return privateJson({ error: "Invalid coordinates" }, 400);
  }

  const latitude = Number(lat.toFixed(4));
  const longitude = Number(lon.toFixed(4));
  const fallbackName = `${latitude.toFixed(3)}, ${longitude.toFixed(3)}`;

  try {
    const url = new URL("https://nominatim.openstreetmap.org/reverse");
    url.search = new URLSearchParams({
      format: "jsonv2",
      lat: String(latitude),
      lon: String(longitude),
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
      throw new Error(`Nominatim reverse returned ${response.status}`);
    }

    const data = (await response.json()) as NominatimReverse;
    const addr = data.address;
    const primary =
      addr?.village || addr?.town || addr?.city || addr?.county || addr?.state_district;
    const secondary = addr?.state_district || addr?.state || addr?.country;
    const name =
      primary && secondary && primary !== secondary
        ? `${primary}, ${secondary}`
        : primary ||
          data.display_name
            ?.split(",")
            .slice(0, 2)
            .map((p) => p.trim())
            .filter(Boolean)
            .join(", ") ||
          fallbackName;

    return privateJson({
      name,
      fullName: data.display_name ?? name,
      latitude,
      longitude,
    });
  } catch (error) {
    logApiFailure("GET /api/locations/reverse", error);
    return privateJson({
      name: fallbackName,
      fullName: fallbackName,
      latitude,
      longitude,
    });
  }
}
