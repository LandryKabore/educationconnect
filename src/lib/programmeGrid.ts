import type { Subject } from "@/lib/types";
import { normalizeSubjectKey } from "@/lib/subjectCatalog";

/**
 * Default programme of each level: which subjects, with which coefficient.
 *
 * These are the usual coefficients, not yet checked against the official grid
 * of the Ministry; the school changes any of them in the Programmes grid.
 */

export type Level = "cp1" | "cp2" | "ce1" | "ce2" | "cm1" | "cm2" | "6e" | "5e" | "4e" | "3e" | "2nde" | "1ere" | "tle";
export type Series = "A" | "C" | "D" | "E" | "F" | "G1" | "G2" | null;

export type GridSpec = { code: string; name: string; coefficient: number };

const LEVEL_LABEL: Record<Level, string> = {
  cp1: "CP1",
  cp2: "CP2",
  ce1: "CE1",
  ce2: "CE2",
  cm1: "CM1",
  cm2: "CM2",
  "6e": "6ème",
  "5e": "5ème",
  "4e": "4ème",
  "3e": "3ème",
  "2nde": "Seconde",
  "1ere": "Première",
  tle: "Terminale",
};

const s = (code: string, name: string, coefficient: number): GridSpec => ({ code, name, coefficient });

const FR = (c: number) => s("FR", "Français", c);
const ANG = (c: number) => s("ANG", "Anglais", c);
const MATH = (c: number) => s("MATH", "Mathématiques", c);
const PC = (c: number) => s("PC", "Physique-Chimie", c);
const SVT = (c: number) => s("SVT", "Sciences de la Vie et de la Terre", c);
const HG = (c: number) => s("HG", "Histoire-Géographie", c);
const PHILO = (c: number) => s("PHILO", "Philosophie", c);
const ECM = s("ECM", "Éducation civique et morale", 1);
const EPS = s("EPS", "Éducation Physique et Sportive", 1);

const PRIMAIRE_BASE = [s("FR", "Français", 3), s("CAL", "Calcul", 3), s("OBS", "Exercices d’observation", 1), ECM, s("DESS", "Dessin", 1), s("CHANT", "Chant", 1)];
const PRIMAIRE_FULL = [...PRIMAIRE_BASE.slice(0, 3), s("HIST", "Histoire", 1), s("GEO", "Géographie", 1), ...PRIMAIRE_BASE.slice(3)];

const TECHNIQUE = [FR(3), ANG(3), MATH(3), s("COMPTA", "Comptabilité", 4), s("GEST", "Gestion", 4), s("COM", "Commerce", 3), s("ECO", "Économie", 3), s("INFO", "Informatique", 2), EPS];

/** The default grid for a level and series, or null when there is none (e.g. an unknown series). */
export function gridFor(level: Level, series: Series): GridSpec[] | null {
  switch (level) {
    case "cp1":
    case "cp2":
      return PRIMAIRE_BASE;
    case "ce1":
    case "ce2":
    case "cm1":
    case "cm2":
      return PRIMAIRE_FULL;
    case "6e":
    case "5e":
      return [FR(4), ANG(2), MATH(4), SVT(2), HG(2), ECM, EPS];
    case "4e":
    case "3e":
      return [FR(4), ANG(2), MATH(4), PC(2), SVT(2), HG(2), ECM, EPS];
  }
  if (series === "G1" || series === "G2") return TECHNIQUE;
  const sc = series === "E" ? "C" : series;
  if (level === "2nde") {
    if (sc === "A") return [FR(4), ANG(3), HG(3), MATH(2), SVT(2), PC(1), ECM, EPS];
    if (sc === "C") return [MATH(5), PC(4), SVT(2), FR(3), ANG(2), HG(2), ECM, EPS];
    if (sc === "D") return [MATH(4), PC(4), SVT(3), FR(3), ANG(2), HG(2), ECM, EPS];
    return null;
  }
  if (level === "1ere") {
    if (sc === "A") return [FR(4), PHILO(3), ANG(3), HG(3), MATH(2), SVT(1), EPS];
    if (sc === "C") return [MATH(5), PC(5), SVT(2), FR(3), ANG(2), HG(2), PHILO(2), EPS];
    if (sc === "D") return [SVT(4), PC(4), MATH(4), FR(3), ANG(2), HG(2), PHILO(2), EPS];
    return null;
  }
  // Terminale
  if (sc === "A") return [PHILO(5), FR(4), ANG(3), HG(3), MATH(1), EPS];
  if (sc === "C") return [MATH(5), PC(5), SVT(2), PHILO(2), FR(2), ANG(2), HG(2), EPS];
  if (sc === "D") return [SVT(5), PC(4), MATH(4), PHILO(2), FR(2), ANG(2), HG(2), EPS];
  return null;
}

const flat = (t: string) =>
  t
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Read the level and the series from a class name and its grade level, the way schools write them:
 * « Seconde A », « 2nde A4 », « 1ère D », « Tle C », « 6e A », « 6ème B », « CM2 A », « Terminale G2 »…
 */
export function parseClass(name: string, gradeLevel?: string | null): { level: Level; series: Series } | null {
  const text = ` ${flat(`${gradeLevel ?? ""} ${name}`)} `;
  let level: Level | null = null;
  const prim = text.match(/ (cp|ce|cm) ?([12]) /);
  if (prim) level = `${prim[1]}${prim[2]}` as Level;
  else if (/ (6|5|4|3) ?(e|eme|em|ieme) /.test(text)) level = `${text.match(/ (6|5|4|3) ?(e|eme|em|ieme) /)![1]}e` as Level;
  else if (/ (seconde|2nde|2de|2nd) /.test(text)) level = "2nde";
  else if (/ (premiere|1ere|1re|1er) /.test(text)) level = "1ere";
  else if (/ (terminale|tle|term|tale) /.test(text)) level = "tle";
  if (!level) return null;
  // before the lycée, the letter of a class (6e A, CM2 B) is only its group, not a series
  if (!["2nde", "1ere", "tle"].includes(level)) return { level, series: null };

  let series: Series = null;
  const g = text.match(/ g ?([12]) /);
  if (g) series = `G${g[1]}` as Series;
  else {
    // the series is a lone letter after the level, possibly with a number (A4, A5): « 2nde A4 », « Tle D »
    const m = text.match(/ (a|c|d|e|f)\d? /g);
    if (m) series = m[m.length - 1].trim()[0].toUpperCase() as Series;
  }
  return { level, series };
}

export function levelLabel(level: Level) {
  return LEVEL_LABEL[level];
}

/** Lower is earlier: CP1 … Terminale. */
export function levelOrder(level: Level | null | undefined) {
  return level ? (Object.keys(LEVEL_LABEL) as Level[]).indexOf(level) : 99;
}

/** The school's subject for a grid entry (same code, or same name), if it has one. */
export function findSubject(subjects: Subject[], spec: GridSpec): Subject | undefined {
  const code = spec.code.toUpperCase();
  const key = normalizeSubjectKey(spec.name);
  return (
    subjects.find((x) => (x.code ?? "").trim().toUpperCase() === code && normalizeSubjectKey(x.name) === key) ??
    subjects.find((x) => (x.code ?? "").trim().toUpperCase() === code) ??
    subjects.find((x) => normalizeSubjectKey(x.name) === key)
  );
}
