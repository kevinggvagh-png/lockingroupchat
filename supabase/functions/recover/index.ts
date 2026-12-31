const origin = "https://lockingroupchat.netlify.app";
const cors = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const reply = (message: string, status = 200) =>
  Response.json({ message }, { status, headers: cors });
const enc = new TextEncoder();
const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
async function hash(value: string) {
  return hex(
    new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(value))),
  );
}
const offline = () =>
  reply(
    "Password reset emails aren’t available yet. Please try again later.",
    503,
  );
const invalid = () =>
  reply(
    "This link is invalid, expired or already used. Request a new one.",
    400,
  );
const accepted = () =>
  reply(
    "If the address matches an account, look for a reset link in your inbox or spam folder. It expires in 15 minutes.",
  );
async function sender(key: string) {
  const from = Deno.env.get("BREVO_FROM_EMAIL");
  if (from) return from;
  const res = await fetch("https://api.brevo.com/v3/senders", {
    headers: { "api-key": key },
  });
  if (!res.ok) return null;
  const active = (await res.json()).senders.filter(
    (x: { active: boolean }) => x.active,
  );
  return active.length === 1 ? active[0].email : null;
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST" || req.headers.get("origin") !== origin)
    return reply("Open Lock In to continue.", 403);
  try {
    const body = await req.text();
    if (body.length > 2048) return reply("Invalid input.", 400);
    const data = JSON.parse(body);
    const base = Deno.env.get("SUPABASE_URL");
    const service =
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ||
      (Object.values(
        JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"),
      )[0] as string);
    if (!service) return offline();
    const headers: Record<string, string> = {
      apikey: service,
      "Content-Type": "application/json",
    };
    if (!service.startsWith("sb_secret_"))
      headers.Authorization = "Bearer " + service;
    async function rpc(fn: string, payload: Record<string, string>) {
      const r = await fetch(base + "/rest/v1/rpc/" + fn, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });
      if (!r.ok) throw new Error("database unavailable");
      return r.json();
    }
    if (data.action === "reset") {
      const { token, password } = data;
      if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token))
        return invalid();
      if (
        typeof password !== "string" ||
        password.length < 10 ||
        enc.encode(password).length > 72
      )
        return reply("Use at least 10 characters and at most 72 bytes.", 400);
      const id = await rpc("lockin_consume_reset", {
        proof: await hash(token),
      });
      if (!id) return invalid();
      const result = await fetch(base + "/auth/v1/admin/users/" + id, {
        method: "PUT",
        headers,
        body: JSON.stringify({ password }),
      });
      if (!result.ok)
        return reply(
          "Password could not be updated. Request a fresh link and use a different password.",
          400,
        );
      return reply("Password changed. Sign in with your new password.");
    }
    if (data.action !== "request" || typeof data.email !== "string")
      return reply("Enter your email.", 400);
    const email = data.email.trim().toLowerCase();
    if (
      email.length > 254 ||
      !/^[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[^\s@<>,;:"]+$/.test(email)
    )
      return reply("Enter a valid email.", 400);
    const key = Deno.env.get("BREVO_API_KEY");
    if (!key) return offline();
    const from = await sender(key);
    if (!from) return offline();
    const token = hex(crypto.getRandomValues(new Uint8Array(32)));
    const proof = await hash(token);
    const ip =
      req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "shared";
    const allowed = await rpc("lockin_issue_reset", {
      login_id: (await hash(email)).slice(0, 48),
      proof,
      ip_hash: await hash(ip),
    });
    if (allowed === true) {
      const link = origin + "/#reset=" + token;
      const send = async () => {
        try {
          const sent = await fetch("https://api.brevo.com/v3/smtp/email", {
            method: "POST",
            headers: { "api-key": key, "Content-Type": "application/json" },
            body: JSON.stringify({
              sender: { name: "Lock In", email: from },
              to: [{ email }],
              subject: "Confirm your Lock In password reset",
              textContent:
                "Someone requested a password reset for your Lock In account. Open this one-time link to choose a new password within 15 minutes.\n\n" +
                link +
                "\n\nIf you didn’t request this, ignore this email. Your password will stay the same. Never forward this link.",
            }),
          });
          if (sent.ok) return;
          console.error("Mail delivery rejected", sent.status);
        } catch {
          console.error("Mail service unavailable");
        }
        await rpc("lockin_consume_reset", { proof });
      };
      EdgeRuntime.waitUntil(send());
    }
    return accepted();
  } catch {
    return reply("Reset service unavailable. Try again later.", 503);
  }
});
