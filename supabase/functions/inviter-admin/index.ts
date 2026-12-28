import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

function token() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const inviteSite =
      Deno.env.get("INVITE_SITE_URL") ||
      "https://edufaso.lovable.app";

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Non autorisé" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const caller = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const admin = createClient(supabaseUrl, serviceKey);

    const {
      data: { user },
      error: userError,
    } = await caller.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: "Session invalide" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: callerRoles } = await admin
      .from("roles_utilisateurs")
      .select("role, school_id, active")
      .eq("user_id", user.id)
      .eq("active", true);

    const canSuper = (callerRoles ?? []).some((r) => r.role === "super_admin");
    if (!canSuper) {
      return new Response(JSON.stringify({ error: "Réservé au super admin" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const email = String(body.email ?? "")
      .trim()
      .toLowerCase();

    // Invite forms ask this while the e-mail is typed: does this person already use EduFaso, and as what?
    if (body.lookup === true) {
      const reply = (payload: unknown) =>
        new Response(JSON.stringify(payload), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply({ existing: false });
      const { data: found } = await admin.from("profils").select("id, active, email, first_name, last_name").ilike("email", email).limit(5);
      const p = (found ?? []).find((x: { email: string | null }) => (x.email ?? "").trim().toLowerCase() === email);
      if (!p) return reply({ existing: false });
      const { data: au } = await admin.auth.admin.getUserById(p.id as string);
      if (!au?.user || (!au.user.email_confirmed_at && !au.user.last_sign_in_at)) return reply({ existing: false });
      const { data: rs } = await admin
        .from("roles_utilisateurs")
        .select("role, school_id, ecoles(name)")
        .eq("user_id", p.id)
        .eq("active", true);
      return reply({
        existing: true,
        locked: p.active === false,
        firstName: p.first_name,
        lastName: p.last_name,
        roles: ((rs ?? []) as unknown as { role: string; school_id: string | null; ecoles?: { name?: string } | null }[]).map((r) => ({
          role: r.role,
          schoolId: r.school_id,
          schoolName: r.ecoles?.name ?? null,
        })),
      });
    }
    const schoolId = String(body.schoolId ?? body.school_id ?? "").trim();
    const firstName = String(body.firstName ?? body.first_name ?? "").trim();
    const lastName = String(body.lastName ?? body.last_name ?? "").trim();
    const role = (body.role ?? "school_admin") as string;

    if (!["school_admin", "teacher", "parent", "super_admin"].includes(role)) {
      return new Response(JSON.stringify({ error: "Rôle non autorisé pour invitation" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (role === "super_admin") {
      // platform-level invite — no school required
    } else if (!schoolId) {
      return new Response(
        JSON.stringify({
          error: "email, schoolId, firstName et lastName sont requis",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return new Response(JSON.stringify({ error: "Adresse email invalide" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!email || !firstName || !lastName) {
      return new Response(
        JSON.stringify({
          error: "email, firstName et lastName sont requis",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const inviteToken = token();
    const inviteUrl = `${inviteSite.replace(/\/$/, "")}/invitation?token=${inviteToken}`;
    const resolvedSchoolId = role === "super_admin" ? null : schoolId;

    let schoolName = "la plateforme EduFaso";
    if (resolvedSchoolId) {
      const { data: school } = await admin
        .from("ecoles")
        .select("name")
        .eq("id", resolvedSchoolId)
        .maybeSingle();
      schoolName = school?.name ?? "votre école";
    }

    const roleLabel =
      role === "super_admin"
        ? "super administrateur"
        : role === "school_admin"
          ? "administrateur d'école"
          : role === "teacher"
            ? "enseignant"
            : "parent";

    let emailMessage =
      role === "super_admin"
        ? `Bonjour ${firstName},\n\n` +
          `Vous avez été invité(e) à devenir super administrateur sur EduFaso ` +
          `(système de gestion scolaire).\n\n` +
          `Cliquez sur ce lien pour choisir votre mot de passe et activer votre compte :\n` +
          `${inviteUrl}\n\n` +
          `Ce lien expire dans 7 jours.\n\n` +
          `— L'équipe EduFaso`
        : `Bonjour ${firstName},\n\n` +
          `Vous avez été invité(e) à créer un compte sur EduFaso ` +
          `(système de gestion scolaire) en tant que ${roleLabel} pour « ${schoolName} ».\n\n` +
          `Cliquez sur ce lien pour choisir votre mot de passe et activer votre compte :\n` +
          `${inviteUrl}\n\n` +
          `Ce lien expire dans 7 jours.\n\n` +
          `— L'équipe EduFaso`;

    // ---- someone who already uses EduFaso (another school, teacher, parent…) ----
    // Supabase cannot send its invite e-mail to an existing account; the invitation is shown in
    // their EduFaso (and on their iPhone) instead, and they accept it without a new password.
    type ExistingRole = { role: string; school_id: string | null; ecoles?: { name?: string } | null };
    let existingAccount: { userId: string; roles: { role: string; schoolName: string | null }[] } | null = null;
    {
      const { data: profs } = await admin
        .from("profils")
        .select("id, active, email")
        .ilike("email", email)
        .limit(5);
      const prof = (profs ?? []).find((x: { email: string | null }) => (x.email ?? "").trim().toLowerCase() === email) ?? null;
      if (prof?.id) {
        const { data: authUser } = await admin.auth.admin.getUserById(prof.id as string);
        const u = authUser?.user;
        const real = !!u && (!!u.email_confirmed_at || !!u.last_sign_in_at);
        if (real) {
          if (prof.active === false) {
            return new Response(JSON.stringify({ error: "Ce compte est verrouillé : déverrouillez-le d’abord dans Utilisateurs." }), {
              status: 200,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
          }
          const { data: theirRoles } = await admin
            .from("roles_utilisateurs")
            .select("role, school_id, ecoles(name)")
            .eq("user_id", prof.id)
            .eq("active", true);
          const list = (theirRoles ?? []) as ExistingRole[];
          if (list.some((r) => r.role === role && (r.school_id ?? null) === resolvedSchoolId)) {
            return new Response(
              JSON.stringify({ error: `${firstName} ${lastName} a déjà ce rôle${resolvedSchoolId ? ` à ${schoolName}` : ""}.` }),
              { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
            );
          }
          existingAccount = {
            userId: prof.id as string,
            roles: list.map((r) => ({ role: r.role, schoolName: r.ecoles?.name ?? null })),
          };
        }
      }
    }

    // invalidate previous pending invites for same email+role(+school)
    let invalidate = admin
      .from("invitations")
      .update({ cancelled_at: new Date().toISOString() })
      .eq("email", email)
      .eq("role", role)
      .is("accepted_at", null)
      .is("cancelled_at", null);
    invalidate = resolvedSchoolId
      ? invalidate.eq("school_id", resolvedSchoolId)
      : invalidate.is("school_id", null);
    await invalidate;

    const { data: invitation, error: invErr } = await admin
      .from("invitations")
      .insert({
        email,
        token: inviteToken,
        role,
        school_id: resolvedSchoolId,
        first_name: firstName,
        last_name: lastName,
        invited_by: user.id,
      })
      .select("*")
      .single();

    if (invErr || !invitation) {
      return new Response(
        JSON.stringify({ error: invErr?.message ?? "Création invitation échouée" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    if (existingAccount) {
      emailMessage =
        `Bonjour ${firstName},\n\n` +
        `Vous êtes invité(e) sur EduFaso en tant que ${roleLabel}` +
        (resolvedSchoolId ? ` pour « ${schoolName} »` : "") +
        `.\n\nVous avez déjà un compte : connectez-vous à EduFaso avec votre mot de passe habituel, l’invitation vous attend. ` +
        `Ou ouvrez ce lien et appuyez sur « Accepter » :\n${inviteUrl}\n\n` +
        `Ce lien expire dans 7 jours.\n\n— L'équipe EduFaso`;
      // E-mail it too. Supabase only sends its « invite » e-mail to new addresses, so an existing account gets the
      // sign-in-link e-mail (« Magic link » template, unused otherwise): its button signs them in and opens
      // the invite page. The template reads these invite_* fields to word it as an invitation.
      let emailSentExisting = false;
      let emailErrorExisting: string | null = null;
      try {
        const { data: current } = await admin.auth.admin.getUserById(existingAccount.userId);
        await admin.auth.admin.updateUserById(existingAccount.userId, {
          user_metadata: {
            ...(current?.user?.user_metadata ?? {}),
            invite_link: inviteUrl,
            invite_role_label: roleLabel,
            invite_school_name: resolvedSchoolId ? schoolName : "",
            invite_first_name: firstName,
          },
        });
        const mailer = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
        const { error: otpErr } = await mailer.auth.signInWithOtp({
          email,
          options: { shouldCreateUser: false, emailRedirectTo: inviteUrl },
        });
        if (otpErr) emailErrorExisting = otpErr.message;
        else emailSentExisting = true;
      } catch (e) {
        emailErrorExisting = e instanceof Error ? e.message : "E-mail non envoyé";
      }

      await admin.rpc("ef_push_enqueue", {
        p_user: existingAccount.userId,
        p_kind: "invitation",
        p_title: "Nouvelle invitation",
        p_body: `Vous êtes invité(e) comme ${roleLabel}${resolvedSchoolId ? ` à ${schoolName}` : ""}. Acceptez-la sur edufaso.lovable.app/app avec votre compte habituel.`,
        p_screen: "dashboard",
        p_ref: `invitation:${invitation.id}`,
        p_delay: "0 seconds",
      });
      return new Response(
        JSON.stringify({
          success: true,
          invitationId: invitation.id,
          inviteUrl,
          emailMessage,
          schoolName,
          emailSent: emailSentExisting,
          emailError: emailErrorExisting,
          existingAccount: { roles: existingAccount.roles },
          message: emailSentExisting
            ? "Cette personne a déjà un compte EduFaso : invitation envoyée par e-mail, et visible dans son application."
            : "Cette personne a déjà un compte EduFaso : l’e-mail n’a pas pu partir, l’invitation l’attend dans son application. Vous pouvez aussi lui envoyer le lien.",
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Send invite email via Supabase Auth (creates pending auth user).
    // accepter-invitation will set the password when they open our link.
    let emailSent = false;
    let emailError: string | null = null;
    const { error: inviteErr } = await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo: inviteUrl,
      data: {
        first_name: firstName,
        last_name: lastName,
        role,
        school_id: resolvedSchoolId,
        invite_token: inviteToken,
        // Shown in the « Invite user » email template.
        school_name: resolvedSchoolId ? schoolName : null,
        role_label: roleLabel,
        invite_url: inviteUrl,
      },
    });
    if (inviteErr) {
      emailError = inviteErr.message;
    } else {
      emailSent = true;
    }

    return new Response(
      JSON.stringify({
        success: true,
        invitationId: invitation.id,
        inviteUrl,
        emailMessage,
        schoolName,
        emailSent,
        emailError,
        message: emailSent
          ? "Invitation envoyée par e-mail."
          : `E-mail non envoyé (${emailError ?? "config Auth"}). Partagez le lien manuellement.`,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : "Erreur serveur",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});
