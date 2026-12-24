import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, CheckCircle2, ChevronDown, Copy, Loader2, Search, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { copyToClipboard } from "@/lib/clipboard";
import { cn, fullName } from "@/lib/utils";
import { Button, Input, Label } from "@/components/ui";

export type ParentFormStudent = {
  id: string;
  first_name: string;
  last_name: string;
  className?: string | null;
};

export type NewParentPayload = {
  firstName: string;
  lastName: string;
  phone: string;
  contactEmail: string | null;
  address: string | null;
  relationship: string;
  studentId: string;
};

type Props = {
  /** Searches the school's students (name, class…). */
  searchStudents: (query: string) => Promise<ParentFormStudent[]>;
  /** Creates the account; returns its login or an error message. */
  createParent: (p: NewParentPayload) => Promise<{ username: string; tempPassword: string } | { error: string }>;
  onClose: () => void;
  /** Busy state, so the dialog can't be closed mid-creation. */
  onBusyChange?: (busy: boolean) => void;
};

const RELATIONS = [
  { value: "pere", label: "Père" },
  { value: "mere", label: "Mère" },
  { value: "tuteur", label: "Tuteur / Tutrice" },
  { value: "autre", label: "Autre" },
] as const;

function initials(first?: string, last?: string) {
  return `${first?.[0] ?? ""}${last?.[0] ?? ""}`.toUpperCase() || "?";
}

function SectionTitle({ n, children, hint }: { n: number; children: React.ReactNode; hint?: string }) {
  return (
    <div className="mb-3 flex items-baseline gap-2">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-brand-100 text-xs font-bold text-brand-800">{n}</span>
      <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">{children}</p>
      {hint ? <span className="text-xs text-slate-500">{hint}</span> : null}
    </div>
  );
}

/**
 * « Nouveau parent »: start from the child (search with results in the form),
 * then the relationship in one tap, then the parent; e-mail and address are optional
 * and folded. Ends on a « Compte créé » screen with the login to hand over.
 */
export function NewParentForm({ searchStudents, createParent, onClose, onBusyChange }: Props) {
  const [student, setStudent] = useState<ParentFormStudent | null>(null);
  const [query, setQuery] = useState("");
  const [relationship, setRelationship] = useState<string>("pere");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [lastNameTouched, setLastNameTouched] = useState(false);
  const [phone, setPhone] = useState("");
  const [showMore, setShowMore] = useState(false);
  const [contactEmail, setContactEmail] = useState("");
  const [address, setAddress] = useState("");
  const [creating, setCreating] = useState(false);
  const [done, setDone] = useState<{ username: string; tempPassword: string; name: string; child: string } | null>(null);
  const firstNameRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const debounced = useDebouncedValue(query.trim(), 250);
  const { data: results = [], isFetching } = useQuery({
    queryKey: ["new-parent-student-search", debounced],
    enabled: !student && debounced.length >= 2,
    queryFn: () => searchStudents(debounced),
    staleTime: 15_000,
  });

  useEffect(() => onBusyChange?.(creating), [creating, onBusyChange]);
  useEffect(() => {
    if (!student) searchRef.current?.focus();
  }, [student]);

  const pick = (s: ParentFormStudent) => {
    setStudent(s);
    setQuery("");
    // the parent usually shares the child's family name
    if (!lastNameTouched || !lastName.trim()) setLastName(s.last_name ?? "");
    setTimeout(() => firstNameRef.current?.focus(), 0);
  };

  const phoneDigits = phone.replace(/\D/g, "");
  const ready = !!student && firstName.trim() && lastName.trim() && phoneDigits.length >= 8;

  const reset = () => {
    setStudent(null);
    setQuery("");
    setRelationship("pere");
    setFirstName("");
    setLastName("");
    setLastNameTouched(false);
    setPhone("");
    setContactEmail("");
    setAddress("");
    setShowMore(false);
    setDone(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || !student) return;
    setCreating(true);
    const res = await createParent({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      phone: phone.trim(),
      contactEmail: contactEmail.trim() || null,
      address: address.trim() || null,
      relationship,
      studentId: student.id,
    });
    setCreating(false);
    if ("error" in res) {
      toast.error(res.error);
      return;
    }
    setDone({
      ...res,
      name: fullName(firstName.trim(), lastName.trim()),
      child: fullName(student.first_name, student.last_name),
    });
  };

  if (done) {
    const copyAll = async () => {
      const ok = await copyToClipboard(`Identifiant : ${done.username}\nMot de passe temporaire : ${done.tempPassword}`);
      if (ok) toast.success("Identifiants copiés");
    };
    return (
      <div className="text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-md bg-brand-100 text-brand-700">
          <CheckCircle2 className="h-6 w-6" />
        </span>
        <p className="mt-3 text-lg font-bold text-slate-900 dark:text-slate-50">Compte créé</p>
        <p className="mt-1 text-sm text-slate-500">
          Le compte de {done.name} est lié à {done.child}. Donnez-lui ces identifiants : le mot de passe sera changé à la première connexion.
        </p>
        <div className="mt-5 space-y-2 rounded-md border border-slate-200 bg-slate-50 p-4 text-left dark:border-[var(--border)] dark:bg-slate-900/40">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500">Identifiant</span>
            <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-50">{done.username}</span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500">Mot de passe temporaire</span>
            <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-50">{done.tempPassword}</span>
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-500">Ils restent aussi visibles dans la liste des parents.</p>
        <div className="mt-5 grid gap-2 sm:grid-cols-3">
          <Button type="button" variant="outline" className="rounded-md" onClick={() => void copyAll()}>
            <Copy className="mr-1.5 h-4 w-4" /> Copier
          </Button>
          <Button type="button" variant="outline" className="rounded-md" onClick={reset}>
            <UserPlus className="mr-1.5 h-4 w-4" /> Autre parent
          </Button>
          <Button type="button" className="rounded-md" onClick={onClose}>
            Terminer
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-6">
      {/* 1. The child */}
      <section>
        <SectionTitle n={1}>L’enfant</SectionTitle>
        {student ? (
          <div className="flex items-center gap-3 rounded-md border border-brand-600 bg-brand-50/60 p-3 dark:bg-emerald-950/30">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-brand-700 text-sm font-bold text-white">
              {initials(student.first_name, student.last_name)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-50">{fullName(student.first_name, student.last_name)}</p>
              <p className="truncate text-xs text-slate-500">{student.className || "Sans classe"}</p>
            </div>
            <button type="button" onClick={() => setStudent(null)} className="shrink-0 text-xs font-semibold text-brand-700 hover:underline">
              Changer
            </button>
          </div>
        ) : (
          <div className="rounded-md border border-slate-200 dark:border-[var(--border)]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Nom ou prénom de l’élève"
                autoComplete="off"
                className="h-11 w-full rounded-t-md bg-transparent pl-9 pr-9 text-sm outline-none"
              />
              {query ? (
                <button type="button" onClick={() => setQuery("")} aria-label="Effacer" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700">
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>
            <div className="max-h-56 overflow-y-auto border-t border-slate-100 dark:border-[var(--border)]">
              {debounced.length < 2 ? (
                <p className="px-3 py-3 text-sm text-slate-400">Tapez au moins 2 lettres pour trouver l’élève.</p>
              ) : isFetching && results.length === 0 ? (
                <p className="flex items-center gap-2 px-3 py-3 text-sm text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin" /> Recherche…
                </p>
              ) : results.length === 0 ? (
                <p className="px-3 py-3 text-sm text-slate-500">Aucun élève ne correspond à « {debounced} ».</p>
              ) : (
                results.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => pick(s)}
                    className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-brand-50 dark:hover:bg-emerald-950/30"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-slate-100 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {initials(s.first_name, s.last_name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-900 dark:text-slate-50">{fullName(s.first_name, s.last_name)}</span>
                      <span className="block truncate text-xs text-slate-500">{s.className || "Sans classe"}</span>
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </section>

      {/* 2. Relationship */}
      <section className={cn(!student && "pointer-events-none opacity-50")} aria-disabled={!student}>
        <SectionTitle n={2}>Lien avec l’enfant</SectionTitle>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {RELATIONS.map((r) => {
            const on = relationship === r.value;
            return (
              <button
                key={r.value}
                type="button"
                aria-pressed={on}
                onClick={() => setRelationship(r.value)}
                className={cn(
                  "inline-flex h-10 items-center justify-center gap-1.5 rounded-md border text-sm font-medium transition",
                  on
                    ? "border-brand-700 bg-brand-700 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-brand-600 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-200",
                )}
              >
                {on ? <Check className="h-3.5 w-3.5" /> : null}
                {r.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. The parent */}
      <section className={cn(!student && "pointer-events-none opacity-50")} aria-disabled={!student}>
        <SectionTitle n={3}>Le parent</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label>Prénom</Label>
            <Input ref={firstNameRef} value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
          </div>
          <div>
            <Label>Nom</Label>
            <Input
              value={lastName}
              onChange={(e) => {
                setLastName(e.target.value);
                setLastNameTouched(true);
              }}
              required
            />
          </div>
          <div className="sm:col-span-2">
            <Label>Téléphone</Label>
            <div className="flex">
              <span className="inline-flex items-center rounded-l-md border border-r-0 border-slate-200 bg-slate-50 px-3 text-sm text-slate-500 dark:border-[var(--border)] dark:bg-slate-900/40">
                +226
              </span>
              <Input
                className="rounded-l-none"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="70 12 34 56"
                required
              />
            </div>
            <p className="mt-1 text-xs text-slate-500">Sert à joindre le parent et à retrouver son compte.</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowMore((v) => !v)}
          className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline"
        >
          <ChevronDown className={cn("h-4 w-4 transition", showMore && "rotate-180")} />
          E-mail et adresse <span className="font-normal text-slate-500">· facultatif</span>
        </button>
        {showMore ? (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <Label>E-mail de contact</Label>
              <Input type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="nom@exemple.com" />
            </div>
            <div>
              <Label>Adresse / quartier</Label>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="ex. Ouaga 2000" />
            </div>
          </div>
        ) : null}
      </section>

      <div className="sticky -bottom-5 -mx-5 -mb-5 flex flex-wrap items-center gap-2 border-t border-slate-200 bg-white px-5 py-3 dark:border-[var(--border)] dark:bg-[var(--surface)]">
        <span className="mr-auto text-xs text-slate-500">
          {!student ? "Choisissez d’abord l’enfant" : !ready ? "Prénom, nom et téléphone requis" : "Prêt à créer le compte"}
        </span>
        <Button type="button" variant="ghost" onClick={onClose} disabled={creating}>
          Annuler
        </Button>
        <Button type="submit" disabled={!ready || creating}>
          {creating ? "Création…" : "Créer le compte"}
        </Button>
      </div>
    </form>
  );
}
