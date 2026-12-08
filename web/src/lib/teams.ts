/** Team colours, short names and picture folders. Standings come without colours of their own. */
interface Team { re: RegExp; color: string; short: string; slug: string }
const TEAMS: Team[] = [
  { re: /mercedes/i, color: "#00D7B6", short: "Mercedes", slug: "mercedes" },
  { re: /ferrari/i, color: "#E8112D", short: "Ferrari", slug: "ferrari" },
  { re: /red bull/i, color: "#3671C6", short: "Red Bull", slug: "redbullracing" },
  { re: /mclaren/i, color: "#FF8000", short: "McLaren", slug: "mclaren" },
  { re: /aston/i, color: "#229971", short: "Aston Martin", slug: "astonmartin" },
  { re: /alpine/i, color: "#0093CC", short: "Alpine", slug: "alpine" },
  { re: /williams/i, color: "#1868DB", short: "Williams", slug: "williams" },
  { re: /racing bulls|^rb\b|visa/i, color: "#6692FF", short: "Racing Bulls", slug: "racingbulls" },
  { re: /alphatauri|toro rosso/i, color: "#5E8FAA", short: "AlphaTauri", slug: "racingbulls" },
  { re: /audi/i, color: "#F50537", short: "Audi", slug: "audi" },
  { re: /sauber|kick/i, color: "#52E252", short: "Sauber", slug: "kicksauber" },
  { re: /alfa/i, color: "#B12039", short: "Alfa Romeo", slug: "" },
  { re: /haas/i, color: "#B6BABD", short: "Haas", slug: "haasf1team" },
  { re: /cadillac/i, color: "#9A9DA3", short: "Cadillac", slug: "cadillac" },
  { re: /force india|racing point/i, color: "#F596C8", short: "Racing Point", slug: "" },
  { re: /renault/i, color: "#FFF500", short: "Renault", slug: "" },
];
const find = (name: string) => TEAMS.find((t) => t.re.test(name));

export const teamColor = (name: string) => find(name)?.color ?? "#8a8aa0";
export const teamShort = (name: string) => find(name)?.short ?? name.replace(/ F1 Team$/i, "");

/** Pictures exist from 2024 on. Haas had a different folder name before 2026. */
export function teamSlug(name: string, year: number): string | null {
  const s = find(name)?.slug;
  if (!s || year < 2024) return null;
  if (s === "haasf1team" && year < 2025) return "haas";
  if (s === "racingbulls" && year === 2024) return "rb";
  return s;
}

export function teamPic(name: string, year: number, what: "car" | "logo"): string | null {
  const s = teamSlug(name, year);
  return s && `/api/media/${year}/${s}/${what}`;
}

const letters = (s: string) => s.normalize("NFKD").replace(/ø/gi, "o").replace(/[^a-z]/gi, "").toLowerCase();

export function driverPic(first: string, last: string, team: string, year: number): string | null {
  const s = teamSlug(team, year);
  if (!s) return null;
  const f = letters(last) === "antonelli" ? "and" : letters(first).slice(0, 3);
  const id = `${f}${letters(last).slice(0, 3)}01`;
  return /^[a-z]{4,}01$/.test(id) ? `/api/media/${year}/${s}/${id}` : null;
}

export function splitName(name: string): [string, string] {
  const p = name.trim().split(/\s+/);
  return [p[0] ?? "", p.slice(1).join(" ") || p[0] || ""];
}
