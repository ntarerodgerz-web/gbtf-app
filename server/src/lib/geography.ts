import { inDemoWorld, inWorld, prisma } from "./prisma.js";

const EAST = "East & Central Africa";
const SOUTH = "Southern Africa";
const WEST = "West Africa";
const NORTH = "North Africa";

export const regionNames = [EAST, SOUTH, WEST, NORTH];

const regionCountries: Record<string, string[]> = {
  [EAST]: [
    "Burundi", "Cameroon", "Central African Republic", "Chad", "Comoros", "Congo", "Democratic Republic of the Congo", "Djibouti",
    "Equatorial Guinea", "Eritrea", "Ethiopia", "Gabon", "Kenya", "Rwanda", "Sao Tome and Principe", "Seychelles", "Somalia",
    "Somaliland", "South Sudan", "Tanzania", "Uganda",
  ],
  [SOUTH]: ["Angola", "Botswana", "eSwatini", "Lesotho", "Madagascar", "Malawi", "Mauritius", "Mozambique", "Namibia", "South Africa", "Zambia", "Zimbabwe"],
  [WEST]: [
    "Benin", "Burkina Faso", "Cape Verde", "Cote d'Ivoire", "The Gambia", "Ghana", "Guinea", "Guinea-Bissau", "Liberia", "Mali",
    "Mauritania", "Niger", "Nigeria", "Senegal", "Sierra Leone", "Togo",
  ],
  [NORTH]: ["Algeria", "Egypt", "Libya", "Morocco", "Sudan", "Tunisia", "Western Sahara"],
};

const aliases: Record<string, string> = {
  "republic of the congo": "Congo",
  "congo-brazzaville": "Congo",
  "congo brazzaville": "Congo",
  drc: "Democratic Republic of the Congo",
  drcongo: "Democratic Republic of the Congo",
  "dr congo": "Democratic Republic of the Congo",
  "congo, democratic republic of the": "Democratic Republic of the Congo",
  "congo-kinshasa": "Democratic Republic of the Congo",
  "united republic of tanzania": "Tanzania",
  gambia: "The Gambia",
  "ivory coast": "Cote d'Ivoire",
  "côte d'ivoire": "Cote d'Ivoire",
  "côte d’ivoire": "Cote d'Ivoire",
  swaziland: "eSwatini",
  "cabo verde": "Cape Verde",
};

const byCountry = new Map<string, { country: string; region: string }>();
for (const [region, list] of Object.entries(regionCountries)) {
  for (const country of list) byCountry.set(country.toLowerCase(), { country, region });
}

export const africanCountries = [...byCountry.values()].map((item) => item.country).sort();

export function canonicalCountry(value: string | null | undefined) {
  const name = String(value ?? "").trim().replace(/\s+/g, " ");
  const key = name.toLowerCase();
  if (!name || ["other", "unknown", "n/a", "na", "none", "-"].includes(key) || name.length > 80) return "";
  return aliases[key] ?? byCountry.get(key)?.country ?? name;
}

export function regionForCountry(value: string | null | undefined) {
  return byCountry.get(canonicalCountry(value).toLowerCase())?.region ?? "";
}

export function regionForArea(value: string | null | undefined) {
  const key = String(value ?? "").trim().toLowerCase();
  if (["east africa", "central africa", "east & central africa", "east and central africa"].includes(key)) return EAST;
  if (key === "southern africa") return SOUTH;
  if (key === "west africa") return WEST;
  if (key === "north africa" || key === "northern africa") return NORTH;
  return "";
}

type Place = { id: string; name: string; regionId: string | null };
let regionCache: Map<string, { id: string; name: string }> | null = null;
const countryCache = new Map<string, Place>();

export async function ensureRegions() {
  if (regionCache) return regionCache;
  const regions = await inWorld(false, async () => {
    const existing = await prisma.region.findMany();
    for (const name of regionNames) {
      if (!existing.some((item) => item.name === name)) {
        existing.push(await prisma.region.upsert({ where: { name }, update: {}, create: { name } }));
      }
    }
    return existing;
  });
  regionCache = new Map(regions.map((item) => [item.name.toLowerCase(), { id: item.id, name: item.name }]));
  return regionCache;
}

export async function findRegion(name: string | null | undefined) {
  const key = String(name ?? "").trim().toLowerCase();
  if (!key) return null;
  const regions = await ensureRegions();
  return regions.get(key) ?? regions.get(regionForArea(name).toLowerCase()) ?? null;
}

export async function ensureCountry(value: string | null | undefined): Promise<Place | null> {
  const name = canonicalCountry(value);
  if (!name) return null;
  const key = name.toLowerCase();
  const cached = countryCache.get(key);
  if (cached) return cached;
  const region = await findRegion(regionForCountry(name));
  const mayCreate = Boolean(region) || !inDemoWorld();
  const country = await inWorld(false, async () => {
    const existing = await prisma.country.findFirst({ where: { name: { equals: name, mode: "insensitive" } } });
    if (existing && (existing.regionId || !region)) return existing;
    if (existing) return prisma.country.update({ where: { id: existing.id }, data: { regionId: region!.id } });
    if (!mayCreate) return null;
    return prisma.country.upsert({ where: { name }, update: {}, create: { name, regionId: region?.id ?? null } });
  });
  if (!country) return null;
  const place = { id: country.id, name: country.name, regionId: country.regionId };
  countryCache.set(key, place);
  return place;
}

// The country decides the region; the area chosen on the form is used when the country is missing or outside Africa.
export async function resolvePlace(countryName?: string | null, area?: string | null) {
  const country = await ensureCountry(countryName);
  const chosen = await findRegion(regionForArea(area));
  return { countryId: country?.id ?? null, regionId: country?.regionId ?? chosen?.id ?? null };
}

export const countriesInRegion = (region: string) => regionCountries[regionForArea(region) || region] ?? [];
