import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type Shape = { n: string; c: string; b: [number, number, number, number]; d: string; p: [number, number] };
export type MapBand = { from: number; to: number; color: string; label: string };

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../admin/world-map.json");

const key = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\bst\.? /g, "saint ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/^the /, "");

// Other spellings of the names used by the map.
const aliases: Record<string, string> = {
  "united states": "United States of America", usa: "United States of America", us: "United States of America", america: "United States of America",
  uk: "United Kingdom", "great britain": "United Kingdom", britain: "United Kingdom", england: "United Kingdom", scotland: "United Kingdom", wales: "United Kingdom", "northern ireland": "United Kingdom",
  uae: "United Arab Emirates",
  "czech republic": "Czechia", serbia: "Republic of Serbia", macedonia: "North Macedonia",
  "hong kong": "Hong Kong S.A.R.", macau: "Macao S.A.R", macao: "Macao S.A.R",
  micronesia: "Federated States of Micronesia", "northern mariana": "Northern Mariana Islands", "us virgin islands": "United States Virgin Islands",
  "timor leste": "East Timor", "turkish republic of northern cyprus": "Northern Cyprus", "vatican city": "Vatican", "holy see": "Vatican",
  "netherlands antilles": "Curaçao", transnistria: "Transnistria Pridnestrovie",
  "russian federation": "Russia", "republic of korea": "South Korea", korea: "South Korea", "korea republic of": "South Korea",
  burma: "Myanmar", "viet nam": "Vietnam", "lao pdr": "Laos", "syrian arab republic": "Syria", turkiye: "Turkey", holland: "Netherlands",
  "palestinian territories": "Palestine", "state of palestine": "Palestine", "republic of moldova": "Moldova",
  "republic of the congo": "Congo", "congo brazzaville": "Congo", drc: "Democratic Republic of the Congo", "dr congo": "Democratic Republic of the Congo",
  "ivory coast": "Cote d'Ivoire", swaziland: "eSwatini", "cabo verde": "Cape Verde", "united republic of tanzania": "Tanzania",
};

let shapes: Shape[] | null = null;
let index = new Map<string, Shape>();

export function worldMap() {
  if (!shapes) {
    shapes = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Shape[]) : [];
    index = new Map(shapes.map((shape) => [key(shape.n), shape]));
  }
  return shapes;
}

export function shapeFor(country: string | null | undefined) {
  worldMap();
  const name = key(String(country ?? ""));
  return index.get(name) ?? (aliases[name] ? index.get(key(aliases[name])) : undefined);
}

export const mapColors = { none: "#E3E5E8", zero: "#F2B134" };
const greens = ["#B5E3B8", "#7CCB86", "#43AE5C", "#1F8A40", "#0B5A2A"];
const num = (value: number) => value.toLocaleString("en-US");

// Round steps that grow by multiples, so countries with small and large totals both stand out.
export function mapBands(values: number[], palette: string[] = greens): MapBand[] {
  const top = Math.ceil(Math.max(0, ...values));
  if (top <= 0) return [];
  const ladder: number[] = [];
  for (let power = 1; power <= top; power *= 10) for (const step of [1, 2, 5]) if (step * power <= top) ladder.push(step * power);
  const count = Math.min(greens.length, ladder.length);
  const starts = [1];
  let next = 1;
  for (let i = 1; i < count; i++) {
    const ideal = top ** (i / count);
    // Leave enough steps for the ranges still to come.
    const open = ladder.slice(next, ladder.length - (count - i - 1));
    const pick = open.reduce((best, step) => (Math.abs(Math.log(step / ideal)) < Math.abs(Math.log(best / ideal)) ? step : best));
    starts.push(pick);
    next = ladder.indexOf(pick) + 1;
  }
  return starts.map((from, i) => {
    const to = i < count - 1 ? starts[i + 1] - 1 : top;
    return { from, to, color: palette[count === 1 ? 3 : Math.round((i * (palette.length - 1)) / (count - 1))], label: from === to ? num(from) : `${num(from)} – ${num(to)}` };
  });
}

export function mapColor(value: number, bands: MapBand[], zero = mapColors.zero) {
  if (value <= 0 || !bands.length) return zero;
  return ([...bands].reverse().find((band) => value >= band.from) ?? bands[0]).color;
}

// The whole world, or one continent, in map units.
export const mapViews: Record<string, [number, number, number, number]> = {
  World: [0, 170, 3600, 1960],
  Africa: [1540, 900, 2420, 1700],
  Asia: [2040, 680, 3280, 1440],
  Europe: [1540, 400, 2260, 960],
  "North America": [120, 200, 1500, 1260],
  Oceania: [2900, 1300, 3600, 1860],
  "South America": [960, 1170, 1480, 1930],
};
