// Public signup. This endpoint only creates new, non-deliverable login aliases.
const origin = "https://lockingroupchat.netlify.app";
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers":
    "apikey,content-type,authorization,x-client-info",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
  "Cache-Control": "no-store",
};
const reply = (message: string, status = 400) =>
  Response.json({ message }, { status, headers });
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST" || req.headers.get("origin") !== origin)
    return reply("Use the Lock In website.", 403);
  try {
    const { login, password, name } = await req.json();
    if (
      typeof login !== "string" ||
      !/^[0-9a-f]{48}$/.test(login) ||
      typeof password !== "string" ||
      password.length < 10 ||
      new TextEncoder().encode(password).length > 72 ||
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 32 ||
      /[\u0000-\u001f@]/.test(name)
    )
      return reply("Check your name and password.");
    const key =
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ||
      (Object.values(
        JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"),
      )[0] as string);
    if (!key) return reply("Registration is temporarily unavailable.", 503);
    const base = Deno.env.get("SUPABASE_URL");
    const auth: Record<string, string> = {
      apikey: key,
      "Content-Type": "application/json",
    };
    if (!key.startsWith("sb_secret_")) auth.Authorization = "Bearer " + key;
    const ip =
      req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "shared";
    const quota = await fetch(base + "/rest/v1/rpc/lockin_signup_allowed", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ source: ip }),
    });
    if (!quota.ok)
      return reply("Registration is temporarily unavailable.", 503);
    if ((await quota.json()) !== true)
      return reply("Please wait a few minutes and try again.", 429);
    const created = await fetch(base + "/auth/v1/admin/users", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        email: login + "@accounts.invalid",
        password,
        email_confirm: true,
        app_metadata: { lockin_account: true },
        user_metadata: { full_name: name.trim() },
      }),
    });
    if (!created.ok)
      return reply(
        "Could not create this account. If you already registered, sign in.",
        400,
      );
    return reply("Created", 201);
  } catch {
    return reply("Could not create account. Try again later.");
  }
});
