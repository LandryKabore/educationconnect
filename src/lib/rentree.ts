import { levelOrder, parseClass, type Level } from "@/lib/programmeGrid";

/** « 2025-2026 » → « 2026-2027 »; anything else → "" */
export function nextYearLabel(label: string | null | undefined): string {
  const m = (label ?? "").match(/(\d{4})\s*[-/–]\s*(\d{4})/);
  return m ? `${Number(m[1]) + 1}-${Number(m[2]) + 1}` : "";
}

/** Same day one year later (29 February → 28 February). */
export function plusOneYear(iso: string | null | undefined): string {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const day = m === 2 && d === 29 ? 28 : d;
  return `${y + 1}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const ORDER: Level[] = ["cp1", "cp2", "ce1", "ce2", "cm1", "cm2", "6e", "5e", "4e", "3e", "2nde", "1ere", "tle"];

export function nextLevel(level: Level): Level | null {
  const i = ORDER.indexOf(level);
  return i >= 0 && i < ORDER.length - 1 ? ORDER[i + 1] : null;
}

type ClassLite = { id: string; name: string; grade_level?: string | null };

const flat = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** What follows the level in a class name: « 6ème A » → « a », « Terminale D » → « d », « 2nde G1 » → « g1 ». */
function groupOf(name: string): string {
  const words = flat(name).split(" ");
  return words.length > 1 ? words[words.length - 1] : "";
}

export const LEAVE = "__leave__";

/**
 * Where the pupils of a class go next year, by default:
 * the class of the next level with the same letter (6ème A → 5ème A), else the only class of that level,
 * else the first one; the last level of the school (Terminale, or 3ème in a collège) → they leave.
 * "" when nothing fits (a class the app cannot read, e.g. « Classe passerelle »).
 */
export function defaultDestination(from: ClassLite, newClasses: ClassLite[]): string {
  const p = parseClass(from.name, from.grade_level);
  if (!p) return "";
  const target = nextLevel(p.level);
  const highest = Math.max(...newClasses.map((c) => levelOrder(parseClass(c.name, c.grade_level)?.level)).filter((n) => n < 99), -1);
  if (!target || levelOrder(target) > highest) return LEAVE;
  const candidates = newClasses
    .filter((c) => parseClass(c.name, c.grade_level)?.level === target)
    .sort((a, b) => a.name.localeCompare(b.name, "fr", { numeric: true }));
  if (candidates.length === 0) return "";
  const g = groupOf(from.name);
  return (candidates.find((c) => groupOf(c.name) === g) ?? candidates[0]).id;
}

/** The class with the same name in the new year (for a pupil who repeats the year). */
export function sameClass(from: ClassLite, newClasses: ClassLite[]): string {
  const n = flat(from.name);
  return newClasses.find((c) => flat(c.name) === n)?.id ?? "";
}
