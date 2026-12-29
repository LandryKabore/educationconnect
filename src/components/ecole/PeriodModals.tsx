import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { Modal } from "@/components/Modal";
import { Button, DateInputFr, Label, Textarea } from "@/components/ui";

/** The three dialogs of a Trimestre: close it (locks its grades), reopen it with a reason, set its dates. */

type CloseSummary = {
  classes: number;
  classes_with_notes: number;
  classes_without_notes: number;
  notes: number;
  evaluations: number;
  invalid_notes: number;
};

export type ModalCommon = {
  schoolId: string;
  yearId: string;
  label: string;
  onClose: () => void;
  onDone: () => void;
};

export function CloseModal({
  schoolId,
  yearId,
  yearLabel,
  label,
  start: start0,
  end: end0,
  onClose,
  onDone,
}: ModalCommon & { yearLabel: string; start: string; end: string }) {
  const [start, setStart] = useState(start0);
  const [end, setEnd] = useState(end0);
  const [saving, setSaving] = useState(false);

  const { data: summary, isLoading } = useQuery({
    queryKey: ["periode-resume", schoolId, yearId, label],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("ef_period_close_summary", {
        p_school_id: schoolId,
        p_academic_year_id: yearId,
        p_label: label,
      });
      if (error) throw error;
      return data as CloseSummary;
    },
  });

  const submit = async () => {
    if (start && end && end < start) {
      toast.error("La date de fin doit être après la date de début");
      return;
    }
    setSaving(true);
    const { error } = await supabase.rpc("ef_close_period", {
      p_school_id: schoolId,
      p_academic_year_id: yearId,
      p_label: label,
      p_start: start || null,
      p_end: end || null,
    });
    setSaving(false);
    if (error) {
      toast.error(error.message || "Clôture impossible");
      return;
    }
    toast.success(`${label} clôturé : les notes sont verrouillées`);
    onDone();
  };

  return (
    <Modal open title={`Clôturer le ${label} ?`} onClose={onClose} closeDisabled={saving}>
      <div className="space-y-4 text-sm">
        <p className="text-slate-600">
          Année scolaire {yearLabel}. Après la clôture, plus personne (même l’administration) ne peut ajouter,
          modifier ou supprimer une note ou une évaluation de cette période, sauf si vous la rouvrez avec une
          raison.
        </p>
        {isLoading ? (
          <p className="text-slate-500">Calcul en cours…</p>
        ) : summary ? (
          <ul className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/50">
            <li>
              <b>{summary.notes}</b> note(s) dans <b>{summary.evaluations}</b> évaluation(s)
            </li>
            <li>
              <b>{summary.classes_with_notes}</b> classe(s) sur {summary.classes} ont des notes
            </li>
            {summary.classes_without_notes > 0 ? (
              <li className="text-amber-800 dark:text-amber-300">
                {summary.classes_without_notes} classe(s) sans aucune note pour cette période
              </li>
            ) : null}
            {summary.invalid_notes > 0 ? (
              <li className="font-medium text-red-700 dark:text-red-400">
                {summary.invalid_notes} note(s) hors limites (par ex. supérieure au maximum). Corrigez-les avant
                de clôturer : après la clôture, il faudra rouvrir la période pour le faire.
              </li>
            ) : null}
          </ul>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="per-debut">Début de la période</Label>
            <DateInputFr id="per-debut" value={start} onChange={setStart} />
          </div>
          <div>
            <Label htmlFor="per-fin">Fin de la période</Label>
            <DateInputFr id="per-fin" value={end} onChange={setEnd} />
          </div>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => void submit()} disabled={saving || isLoading}>
            <Lock className="h-4 w-4" />
            {saving ? "Clôture…" : "Clôturer la période"}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Annuler
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function ReopenModal({ schoolId, yearId, label, onClose, onDone }: ModalCommon) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (reason.trim().length < 5) {
      toast.error("Indiquez la raison (5 caractères minimum)");
      return;
    }
    setSaving(true);
    const { error } = await supabase.rpc("ef_reopen_period", {
      p_school_id: schoolId,
      p_academic_year_id: yearId,
      p_label: label,
      p_reason: reason.trim(),
    });
    setSaving(false);
    if (error) {
      toast.error(error.message || "Réouverture impossible");
      return;
    }
    toast.success(`${label} rouvert`);
    onDone();
  };

  return (
    <Modal open title={`Rouvrir le ${label} ?`} onClose={onClose} closeDisabled={saving}>
      <div className="space-y-4 text-sm">
        <p className="text-slate-600">
          Les notes de cette période pourront de nouveau être modifiées. La raison est gardée dans le journal.
          Pensez à clôturer de nouveau après la correction.
        </p>
        <div>
          <Label htmlFor="per-raison">Raison de la réouverture</Label>
          <Textarea
            id="per-raison"
            className="min-h-24"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={300}
            placeholder="Ex. : erreur de saisie en Mathématiques, 6e A"
          />
        </div>
        <div className="flex gap-2">
          <Button onClick={() => void submit()} disabled={saving}>
            {saving ? "Réouverture…" : "Rouvrir la période"}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Annuler
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function DatesModal({
  schoolId,
  yearId,
  label,
  start: start0,
  end: end0,
  onClose,
  onDone,
}: ModalCommon & { start: string; end: string }) {
  const [start, setStart] = useState(start0);
  const [end, setEnd] = useState(end0);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!start || !end) {
      toast.error("Indiquez les deux dates (jj/mm/aaaa)");
      return;
    }
    if (end < start) {
      toast.error("La date de fin doit être après la date de début");
      return;
    }
    setSaving(true);
    const { error } = await supabase.rpc("ef_set_period_dates", {
      p_school_id: schoolId,
      p_academic_year_id: yearId,
      p_label: label,
      p_start: start,
      p_end: end,
    });
    setSaving(false);
    if (error) {
      toast.error(error.message || "Enregistrement impossible");
      return;
    }
    toast.success("Dates enregistrées");
    onDone();
  };

  return (
    <Modal open title={`Dates — ${label}`} onClose={onClose} closeDisabled={saving}>
      <div className="space-y-4 text-sm">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="dates-debut">Début</Label>
            <DateInputFr id="dates-debut" value={start} onChange={setStart} required />
          </div>
          <div>
            <Label htmlFor="dates-fin">Fin</Label>
            <DateInputFr id="dates-fin" value={end} onChange={setEnd} required />
          </div>
        </div>
        <p className="text-xs text-slate-500">
          Seules les absences et retards entre ces deux dates comptent sur le bulletin de cette période.
        </p>
        <div className="flex gap-2">
          <Button onClick={() => void submit()} disabled={saving}>
            {saving ? "Enregistrement…" : "Enregistrer"}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Annuler
          </Button>
        </div>
      </div>
    </Modal>
  );
}
