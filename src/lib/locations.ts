import type { Farm, FieldPlot } from "@/mocks/types";

export const LOCATION_CHANGE_EVENT = "agromind-location-change";
export const DEFAULT_LOCATION_CACHE_KEY = "23.86,90.27";

export type LocationPreset = {
  name: string;
  nameBn: string;
  latitude: number;
  longitude: number;
};

export const DEFAULT_LOCATION = {
  name: "Savar, Dhaka",
  latitude: 23.8583,
  longitude: 90.2667,
};

export const PRESET_LOCATIONS: LocationPreset[] = [
  { name: "Savar, Dhaka", nameBn: "সাভার, ঢাকা", latitude: 23.8583, longitude: 90.2667 },
  { name: "Bogura", nameBn: "বগুড়া", latitude: 24.8481, longitude: 89.373 },
  { name: "Rajshahi", nameBn: "রাজশাহী", latitude: 24.3745, longitude: 88.6042 },
  { name: "Sylhet", nameBn: "সিলেট", latitude: 24.8949, longitude: 91.8687 },
  { name: "Khulna", nameBn: "খুলনা", latitude: 22.8456, longitude: 89.5403 },
  { name: "Chattogram", nameBn: "চট্টগ্রাম", latitude: 22.3569, longitude: 91.7832 },
];

export function isValidCoordinates(lat: unknown, lon: unknown): boolean {
  return (
    typeof lat === "number" &&
    typeof lon === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

export function resolveFarmCoordinates(
  farm?: Pick<Farm, "location" | "latitude" | "longitude"> | null,
) {
  if (farm && isValidCoordinates(farm.latitude, farm.longitude)) {
    const latitude = Number((farm.latitude as number).toFixed(4));
    const longitude = Number((farm.longitude as number).toFixed(4));
    return {
      name: farm.location?.trim() || DEFAULT_LOCATION.name,
      latitude,
      longitude,
      cacheKey: `${latitude.toFixed(2)},${longitude.toFixed(2)}`,
    };
  }

  const normalized = farm?.location?.trim().toLowerCase() ?? "";
  const preset = PRESET_LOCATIONS.find(
    (p) => p.name.toLowerCase() === normalized,
  );
  if (preset) {
    return {
      name: preset.name,
      latitude: preset.latitude,
      longitude: preset.longitude,
      cacheKey: `${preset.latitude.toFixed(2)},${preset.longitude.toFixed(2)}`,
    };
  }

  return {
    name: farm?.location?.trim() || DEFAULT_LOCATION.name,
    latitude: DEFAULT_LOCATION.latitude,
    longitude: DEFAULT_LOCATION.longitude,
    cacheKey: `${DEFAULT_LOCATION.latitude.toFixed(2)},${DEFAULT_LOCATION.longitude.toFixed(2)}`,
  };
}

export function buildOsmEmbedUrl(latitude: number, longitude: number) {
  const delta = 0.05;
  const minLon = (longitude - delta).toFixed(5);
  const minLat = (latitude - delta).toFixed(5);
  const maxLon = (longitude + delta).toFixed(5);
  const maxLat = (latitude + delta).toFixed(5);
  return `https://www.openstreetmap.org/export/embed.html?bbox=${minLon}%2C${minLat}%2C${maxLon}%2C${maxLat}&layer=mapnik&marker=${latitude.toFixed(5)}%2C${longitude.toFixed(5)}`;
}

export function getFieldLocationKey(
  field?: Pick<FieldPlot, "locationKey"> | null,
): string {
  const key = field?.locationKey?.trim();
  return key || DEFAULT_LOCATION_CACHE_KEY;
}

export function createStarterFieldForLocation(coords: {
  name: string;
  cacheKey: string;
}): FieldPlot {
  const shortName = coords.name.split(",")[0]?.trim() || coords.name;
  const slug = coords.cacheKey.replace(/[^a-zA-Z0-9]+/g, "-");
  return {
    id: `field-${slug}-a`,
    name: `Plot A · ${shortName}`,
    crop: "Boro rice",
    areaAcres: 1,
    statusNote: `Starter plot for ${shortName}`,
    moisturePct: 42,
    moistureHistory: [40, 41, 43, 42, 41, 42, 42],
    nitrogen: 28,
    phosphorus: 16,
    potassium: 22,
    ph: 6.3,
    row: 1,
    col: 1,
    locationKey: coords.cacheKey,
    locationName: coords.name,
    mapX: 54,
    mapY: 56,
    mapWidth: 196,
    mapHeight: 144,
  };
}
