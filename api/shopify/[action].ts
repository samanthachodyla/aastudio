// Vercel Serverless Function — all Shopify endpoints in ONE function (the Hobby
// plan caps a deployment at 12 functions). The path segment selects the action:
// /api/shopify/auth | callback | disconnect.
//
//   auth       -> return the Shopify authorize/install URL for a shop (signed state)
//   callback   -> verify the request HMAC + state, exchange the code for an offline
//                 access token, store the grant + a non-secret connection record
//   disconnect -> clear the stored grant/connection
//
// Pulling orders from Shopify into Allegory is added as a separate sync step.
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const API_KEY = process.env.SHOPIFY_API_KEY || "";
const API_SECRET = process.env.SHOPIFY_API_SECRET || "";
const APP_URL = process.env.APP_URL || "https://allegoryartstudio.com";
const STATE_SECRET = process.env.SHOPIFY_STATE_SECRET || "allegory-shopify-state-3b7e1c9d5a2f48600c4e9a1d7f2b6358";
const SUPABASE_URL = process.env.SUPABASE_URL || "https://czbzunpabgmwpldkrcex.supabase.co";
const SCOPES = "read_orders,read_products";
const REDIRECT_URI = `${APP_URL}/api/shopify/callback`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

// Accept "mystore" or "mystore.myshopify.com"; return the full myshopify host, or
// null if it isn't a valid shop. This guards every outbound call and redirect so
// the flow can only ever talk to a real *.myshopify.com store.
function normalizeShop(input: string): string | null {
  let s = String(input || "").trim().toLowerCase();
  if (!s) return null;
  s = s.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (!s.includes(".")) s = `${s}.myshopify.com`;
  return /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(s) ? s : null;
}

function signState(userId: string, shop: string): string {
  const exp = Date.now() + 10 * 60 * 1000;
  const body = `${userId}.${shop}.${exp}`;
  const sig = crypto.createHmac("sha256", STATE_SECRET).update(body).digest("hex");
  return Buffer.from(`${body}.${sig}`).toString("base64url");
}

function verifyState(state: string): { userId: string; shop: string } | null {
  try {
    const [userId, shop, exp, sig] = Buffer.from(state, "base64url").toString().split(".");
    if (!userId || !shop || !exp || !sig) return null;
    const expected = crypto.createHmac("sha256", STATE_SECRET).update(`${userId}.${shop}.${exp}`).digest("hex");
    const a = Buffer.from(sig), b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    if (Date.now() > Number(exp)) return null;
    return { userId, shop };
  } catch {
    return null;
  }
}

// Verify Shopify's callback HMAC over the query params. Everything Shopify signed
// is included; hmac/signature and our own dynamic-route "action" param are not.
function verifyHmac(query: Record<string, Any>): boolean {
  const hmac = query.hmac;
  if (!hmac || typeof hmac !== "string") return false;
  const message = Object.keys(query)
    .filter((k) => k !== "hmac" && k !== "signature" && k !== "action")
    .sort()
    .map((k) => {
      const v = query[k];
      return `${k}=${Array.isArray(v) ? v.join(",") : v}`;
    })
    .join("&");
  const digest = crypto.createHmac("sha256", API_SECRET).update(message).digest("hex");
  const a = Buffer.from(digest), b = Buffer.from(hmac);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const bearer = (req: Any) => String(req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();

async function handleAuth(req: Any, res: Any) {
  const token = bearer(req);
  if (!token) return res.status(401).json({ error: "Not signed in" });
  if (!API_KEY) return res.status(503).json({ error: "Shopify isn't configured yet." });
  const svc = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!svc) return res.status(500).json({ error: "Server missing SUPABASE_SERVICE_ROLE_KEY" });
  const shop = normalizeShop(req.body?.shop || req.query?.shop || "");
  if (!shop) return res.status(400).json({ error: "Enter your Shopify store URL, e.g. your-store.myshopify.com" });
  const supabase = createClient(SUPABASE_URL, svc);
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return res.status(401).json({ error: "Invalid session" });
  const url = new URL(`https://${shop}/admin/oauth/authorize`);
  url.searchParams.set("client_id", API_KEY);
  url.searchParams.set("scope", SCOPES);
  url.searchParams.set("redirect_uri", REDIRECT_URI);
  url.searchParams.set("state", signState(data.user.id, shop));
  return res.status(200).json({ authUrl: url.toString() });
}

async function handleCallback(req: Any, res: Any) {
  const back = (q: string) => res.redirect(302, `${APP_URL}/settings?${q}`);
  const q = req.query || {};
  const shop = normalizeShop(String(q.shop || ""));
  const code = String(q.code || "");
  const state = String(q.state || "");
  if (!shop || !code || !state) return back("shopify=error&reason=missing_params");
  if (!API_KEY || !API_SECRET) return back("shopify=error&reason=not_configured");
  if (!verifyHmac(q)) { console.error("[shopify] callback bad hmac"); return back("shopify=error&reason=bad_hmac"); }
  const st = verifyState(state);
  if (!st || st.shop !== shop) return back("shopify=error&reason=bad_state");
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return back("shopify=error&reason=missing_supabase_key");

  const tokenRes = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ client_id: API_KEY, client_secret: API_SECRET, code }),
  });
  const tok = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tok.access_token) {
    console.error("[shopify] token exchange failed", { status: tokenRes.status });
    return back("shopify=error&reason=token_exchange_failed");
  }

  const supabase = createClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY || "");
  await supabase.from("shopify_grants").upsert(
    { user_id: st.userId, shop, access_token: tok.access_token, scope: tok.scope || SCOPES, updated_at: new Date().toISOString() },
    { onConflict: "user_id" },
  );
  await supabase.from("shopify_connections").upsert(
    { user_id: st.userId, shop, connected_at: new Date().toISOString() },
    { onConflict: "user_id" },
  );
  console.log("[shopify] connected", { shop });
  return back("shopify=connected");
}

async function handleDisconnect(req: Any, res: Any) {
  const token = bearer(req);
  if (!token) return res.status(401).json({ error: "Not signed in" });
  const supabase = createClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY || "");
  const { data: ures, error: uerr } = await supabase.auth.getUser(token);
  if (uerr || !ures.user) return res.status(401).json({ error: "Invalid session" });
  const userId = ures.user.id;
  await supabase.from("shopify_grants").delete().eq("user_id", userId);
  await supabase.from("shopify_connections").delete().eq("user_id", userId);
  return res.status(200).json({ ok: true });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default async function handler(req: any, res: any) {
  const action = String(req.query.action || "");
  console.log("[shopify] request", { action, method: req.method });
  try {
    if (action === "auth") return await handleAuth(req, res);
    if (action === "callback") return await handleCallback(req, res);
    if (action === "disconnect") return await handleDisconnect(req, res);
    return res.status(404).json({ error: "Unknown action" });
  } catch (e: unknown) {
    console.error("[shopify] handler error", { action, error: e instanceof Error ? e.message : String(e) });
    if (action === "callback") return res.redirect(302, `${APP_URL}/settings?shopify=error&reason=server_error`);
    return res.status(500).json({ error: e instanceof Error ? e.message : "Unknown error" });
  }
}
