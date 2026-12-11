// Artist Statement Generator — free version backend (Supabase Edge Function).
// One function, two actions:
//   generate -> verify Turnstile, rate-limit by IP, write the statement, store a
//               lead, and return ONLY the first sentence of each version (+ leadId).
//               The full text never reaches the browser before the email gate.
//   unlock   -> save the email + consent, tag the contact in Mailchimp, and return
//               the full statement + a view token for /statement/[token].
//
// Public (no sign-in). Protected from abuse by Turnstile + daily limits, since
// every generation costs money. Secrets (Supabase): ANTHROPIC_API_KEY,
// TURNSTILE_SECRET_KEY, MAILCHIMP_API_KEY, MAILCHIMP_SERVER_PREFIX,
// MAILCHIMP_AUDIENCE_ID, plus the built-in SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { crypto as stdCrypto } from "jsr:@std/crypto@1";
import { styleCore, freeUserPrompt, type FreeFields } from "../_shared/statement-prompts.ts";
import { generateStatement } from "../_shared/claude.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const APP_URL = Deno.env.get("APP_URL") || "https://allegoryartstudio.com";
const FREE_DAILY_LIMIT = 3;         // generations per IP per day
const MAX_ANSWER = 1500;            // chars per answer

const clip = (v: unknown, n = MAX_ANSWER) => String(v ?? "").trim().slice(0, n);
const isEmail = (s: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s);

function firstSentence(s: string): string {
  const m = s.match(/^.*?[.!?](\s|$)/);
  return (m ? m[0] : s).trim();
}

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Mailchimp's subscriber hash is the MD5 of the lowercased email (Web Crypto has
// no MD5, so use the Deno std crypto, which does).
async function md5Hex(s: string): Promise<string> {
  const buf = await stdCrypto.subtle.digest("MD5", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for") || "";
  return (xff.split(",")[0] || req.headers.get("x-real-ip") || "").trim() || "unknown";
}

async function verifyTurnstile(token: string, ip: string): Promise<boolean> {
  const secret = Deno.env.get("TURNSTILE_SECRET_KEY");
  if (!secret) return false; // not configured -> treat as unverified (feature stays off)
  try {
    const form = new URLSearchParams({ secret, response: token });
    if (ip && ip !== "unknown") form.set("remoteip", ip);
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    const d = await r.json();
    return !!d.success;
  } catch {
    return false;
  }
}

// deno-lint-ignore no-explicit-any
async function mailchimpSync(db: any, leadId: string, email: string, firstName: string, viewToken: string, stage: string, use: string, medium: string) {
  const key = Deno.env.get("MAILCHIMP_API_KEY");
  const prefix = Deno.env.get("MAILCHIMP_SERVER_PREFIX");
  const audience = Deno.env.get("MAILCHIMP_AUDIENCE_ID");
  if (!key || !prefix || !audience) return;
  try {
    const hash = await md5Hex(email.toLowerCase());
    const base = `https://${prefix}.api.mailchimp.com/3.0/lists/${audience}/members/${hash}`;
    const auth = "Basic " + btoa(`anystring:${key}`);
    await fetch(base, {
      method: "PUT",
      headers: { Authorization: auth, "Content-Type": "application/json" },
      body: JSON.stringify({
        email_address: email,
        status_if_new: "subscribed",
        status: "subscribed",
        merge_fields: { FNAME: firstName, STMTURL: `${APP_URL}/statement/${viewToken}` },
      }),
    });
    await fetch(`${base}/tags`, {
      method: "POST",
      headers: { Authorization: auth, "Content-Type": "application/json" },
      body: JSON.stringify({
        tags: [
          { name: "Statement Generator", status: "active" },
          { name: `Stage: ${stage || "unknown"}`, status: "active" },
          { name: `Use: ${use || "unknown"}`, status: "active" },
          { name: `Medium: ${medium || "unknown"}`, status: "active" },
        ],
      }),
    });
    await db.from("statement_leads").update({ mailchimp_synced: true }).eq("id", leadId);
  } catch { /* leave mailchimp_synced false for a later retry */ }
}

// deno-lint-ignore no-explicit-any
async function handleGenerate(req: Request, body: any, db: any) {
  const ip = clientIp(req);
  const ok = await verifyTurnstile(String(body.turnstileToken || ""), ip);
  if (!ok) return json({ error: "turnstile_failed" }, 400);

  const ipHash = await sha256Hex(ip + (Deno.env.get("TURNSTILE_SECRET_KEY") || "salt"));
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await db.from("statement_usage").select("id", { count: "exact", head: true })
    .eq("key", ipHash).eq("kind", "free").gte("created_at", since);
  if ((count ?? 0) >= FREE_DAILY_LIMIT) return json({ error: "rate_limited" }, 429);

  const fields: FreeFields = {
    name: clip(body.name, 120), pronouns: clip(body.pronouns, 60), medium: clip(body.medium, 120),
    stage: clip(body.stage, 60), use: clip(body.use, 60),
    what: clip(body.what), how: clip(body.how), why: clip(body.why), takeaway: clip(body.takeaway),
  };

  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) return json({ error: "not_configured" }, 500);

  const out = await generateStatement(styleCore(fields.pronouns), freeUserPrompt(fields), apiKey, { length: "150" });

  const viewToken = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  const { data: lead, error } = await db.from("statement_leads").insert({
    name: fields.name, pronouns: fields.pronouns, medium: fields.medium, stage: fields.stage, use: fields.use,
    answers: { what: fields.what, how: fields.how, why: fields.why, takeaway: fields.takeaway },
    first_person: out.first_person, third_person: out.third_person, view_token: viewToken, ip_hash: ipHash,
  }).select("id").single();
  if (error) return json({ error: "save_failed", detail: error.message }, 500);

  await db.from("statement_usage").insert({ key: ipHash, kind: "free" });

  return json({
    leadId: lead.id,
    firstSentence: { first_person: firstSentence(out.first_person), third_person: firstSentence(out.third_person) },
  });
}

// deno-lint-ignore no-explicit-any
async function handleUnlock(body: any, db: any) {
  const leadId = String(body.leadId || "");
  const email = clip(body.email, 255).toLowerCase();
  const consent = !!body.consent;
  if (!leadId || !isEmail(email)) return json({ error: "invalid_input" }, 400);

  const { data: lead, error } = await db.from("statement_leads")
    .select("id, first_person, third_person, view_token, stage, use, medium, name, unlocked_at")
    .eq("id", leadId).maybeSingle();
  if (error || !lead) return json({ error: "not_found" }, 404);

  if (!lead.unlocked_at) {
    await db.from("statement_leads").update({
      email, marketing_consent: consent, consent_at: consent ? new Date().toISOString() : null,
      unlocked_at: new Date().toISOString(),
    }).eq("id", leadId);
  }

  if (consent) {
    const firstName = String(lead.name || "").trim().split(/\s+/)[0] || "";
    await mailchimpSync(db, leadId, email, firstName, lead.view_token, lead.stage, lead.use, lead.medium);
  }

  return json({ first_person: lead.first_person, third_person: lead.third_person, viewToken: lead.view_token });
}

// View an unlocked statement by its unguessable token (the /statement/[token] page).
// deno-lint-ignore no-explicit-any
async function handleView(body: any, db: any) {
  const token = String(body.token || "").trim();
  if (!token) return json({ error: "invalid_input" }, 400);
  const { data: lead } = await db.from("statement_leads")
    .select("first_person, third_person, name, unlocked_at")
    .eq("view_token", token).maybeSingle();
  if (!lead || !lead.unlocked_at) return json({ error: "not_found" }, 404);
  return json({ first_person: lead.first_person, third_person: lead.third_person, name: lead.name });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return json({ error: "server_misconfigured" }, 500);
  const db = createClient(supabaseUrl, serviceKey);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400); }

  try {
    if (body.action === "generate") return await handleGenerate(req, body, db);
    if (body.action === "unlock") return await handleUnlock(body, db);
    if (body.action === "view") return await handleView(body, db);
    return json({ error: "unknown_action" }, 400);
  } catch (e) {
    console.error("[statement-free]", e instanceof Error ? e.message : String(e));
    return json({ error: "generation_failed" }, 500);
  }
});
