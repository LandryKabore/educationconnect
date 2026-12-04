# Migrations Supabase — État Repo vs Production

Projet Supabase de production : `hbfjtsxzueftoiryzhxh` (`EduFaso`, région `eu-west-3`).

## Résultat de l'audit (4 décembre 2026)

Toutes les migrations présentes sur la branche `version-android` (`20260715140000` → `20261203120000`) sont **déjà appliquées en production** :

| Plage de migrations | Fichiers repo | État en production (`hbfjtsxzueftoiryzhxh`) | Présent dans `supabase_migrations.schema_migrations` |
|---|---|---|---|
| `20260715` → `20261102` | Base initiale, sécurité, scale-pack, périodes, QR, signalements | Appliqué | Oui |
| `20261104050530` → `20261104050549` | `departs_parcours`, `cahier_textes`, `statistiques_identite`, `compte_famille` (réintégrés depuis la prod) | Appliqué | Oui |
| `20261116100000` → `20261123100000` (14 fichiers) | `school_modules`, `role_permissions`, `enforce_role_permissions`, `message_recipients`, `lock_protected_columns`, `push_notifications_*`, `espace_classe`, `app_releases`, `espace_groups_invites` | Appliqué (toutes les tables, colonnes, RPC, triggers, politiques RLS et jobs `pg_cron` vérifiés en prod) | **Non** (appliqués manuellement en SQL hors `apply_migration` / `supabase db push`) |
| `20261201100000_push_android.sql` | `push_android` (horodaté `20261202215413` en prod) | Appliqué | Oui |
| `20261203120000_optimize_school_statistics.sql` | `optimize_school_statistics` (horodaté `20261203141737` en prod) | Appliqué | Oui |

### Notes importantes

1. **Migrations réintégrées dans le dépôt** : les 4 migrations du 4 novembre 2026 (`20261104050530_departs_parcours.sql`, `20261104050537_cahier_textes.sql`, `20261104050543_statistiques_identite.sql`, `20261104050549_compte_famille.sql`) manquaient dans `supabase/migrations/` alors que les migrations suivantes en dépendent (`cahier_entrees`, `inscriptions.exit_reason`, `ecoles.student_accounts_from`, `ef_school_statistics`). Elles ont été exportées à l'identique depuis `supabase_migrations.schema_migrations` en production pour rendre le dossier rejouable de bout en bout sur une base vierge.
2. **Commentaires historiques** : certains en-têtes SQL anciens indiquent encore `NOT applied to any live database` ou `NOT APPLIED to production yet` — ils reflètent l'état au moment de la rédaction initiale ; la réalité en production est celle du tableau ci-dessus.
3. **Table hors périmètre EduFaso** : l'entrée `20260920045858_ceremony_guests` existe dans la base distante mais n'est référencée nulle part dans EduFaso ; elle est volontairement exclue du dépôt.
4. **Ne pas ré-exécuter aveuglément `supabase db push` sur la prod** :
   - Les 14 migrations `20261116100000` → `20261123100000` étant déjà en prod mais absentes de `supabase_migrations.schema_migrations`, tout usage futur de `supabase db push` contre la prod doit d'abord marquer leurs versions comme appliquées via `supabase migration repair --status applied <version>` (et aligner les horodatages repo/prod), sans ré-appliquer les DDL existants.
   - Pour toute nouvelle migration, passer par `supabase migration new` + `apply_migration` / `supabase db push` afin de garder `schema_migrations` synchronisé.
