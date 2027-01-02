import { useEffect } from "react";
import type { Location } from "react-router-dom";

/**
 * Where « ← » on a lesson page goes: the last page the teacher was on before opening lessons
 * (À faire, Emploi du temps, Appel…), not always « Ma journée ».
 * Moving from lesson to lesson (‹ 4ème C ›) keeps the page they started from.
 */
const KEY = "edufaso:lesson-back";

const LABELS: [RegExp, string][] = [
  [/^\/tableau-de-bord/, "Ma journée"],
  [/^\/a-faire/, "À faire"],
  [/^\/mon-emploi-du-temps/, "Emploi du temps"],
  [/^\/presences/, "Appel"],
  [/^\/mes-classes/, "Mes classes"],
  [/^\/classes\//, "La classe"],
  [/^\/mes-eleves/, "Mes élèves"],
  [/^\/exercices-maison/, "Exercices de maison"],
  [/^\/devoirs/, "Évaluations & notes"],
  [/^\/cahier/, "Cahier de textes"],
  [/^\/messages/, "Messages"],
];

export type BackTarget = { to: string; label: string };
const DEFAULT: BackTarget = { to: "/tableau-de-bord", label: "Ma journée" };

/** Remember every page that is not a lesson page (called once, in the app shell). */
export function useRememberBackTarget(location: Location) {
  useEffect(() => {
    const path = location.pathname;
    if (path.startsWith("/cours/")) return;
    const label = LABELS.find(([re]) => re.test(path))?.[1];
    if (!label) return;
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ to: path + location.search, label }));
    } catch {
      /* private mode: fall back to Ma journée */
    }
  }, [location.pathname, location.search]);
}

export function readBackTarget(): BackTarget {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as BackTarget | null;
    return v && typeof v.to === "string" && typeof v.label === "string" ? v : DEFAULT;
  } catch {
    return DEFAULT;
  }
}
