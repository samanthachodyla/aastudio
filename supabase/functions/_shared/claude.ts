// Shared Anthropic (Claude) call + response checks for the Artist Statement
// Generator. Used by the statement-free and statement-pro edge functions.
// All AI calls happen server-side (here); the browser never talks to Anthropic.
import { BANNED_WORDS, LENGTH_RANGES, type StatementLength } from "./statement-prompts.ts";

// Keep the model configurable; default matches the other edge functions.
const MODEL = Deno.env.get("ANTHROPIC_MODEL") || "claude-sonnet-5";
const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";

async function rawClaude(system: string, user: string, apiKey: string, maxTokens = 1500): Promise<string> {
  const res = await fetch(ANTHROPIC_URL, {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: maxTokens,
      system,
      messages: [{ role: "user", content: user }],
    }),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`anthropic_${res.status}: ${t.slice(0, 200)}`);
  }
  const data = await res.json();
  const text = (data?.content ?? []).map((b: { text?: string }) => b?.text ?? "").join("").trim();
  if (!text) throw new Error("anthropic_empty");
  return text;
}

// Pull the JSON object out of the reply (tolerate stray prose or code fences).
function parseJson<T>(text: string): T | null {
  const t = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try { return JSON.parse(t) as T; } catch { /* try to find the first {...} */ }
  const m = t.match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]) as T; } catch { /* fall through */ } }
  return null;
}

// The Style Core forbids em dashes; enforce it in code too.
const stripEmDash = (s: string) => s.replace(/\s*—\s*/g, ", ");
const wordCount = (s: string) => (s.trim().match(/\S+/g) || []).length;

export interface StatementJson { first_person: string; third_person: string }

/**
 * Generate + validate a statement from the assembled system/user prompts.
 * Applies the spec's post-generation checks with at most 2 total retries:
 * JSON parse, em-dash removal, banned words (Style Core + the artist's own
 * avoid_words), and a length sanity check.
 */
export async function generateStatement(
  system: string,
  user: string,
  apiKey: string,
  opts: { length?: StatementLength | null; avoidWords?: string[] } = {},
): Promise<StatementJson> {
  const extraBanned = (opts.avoidWords || []).map((w) => w.toLowerCase().trim()).filter(Boolean);
  let usr = user;
  let retries = 0;
  for (;;) {
    const text = await rawClaude(system, usr, apiKey);
    const json = parseJson<StatementJson>(text);
    if (!json || typeof json.first_person !== "string" || typeof json.third_person !== "string") {
      if (retries++ < 2) continue;
      throw new Error("parse_failed");
    }
    json.first_person = stripEmDash(json.first_person);
    json.third_person = stripEmDash(json.third_person);

    const hay = `${json.first_person} ${json.third_person}`.toLowerCase();
    const hit = [...BANNED_WORDS, ...extraBanned].find((w) => w && hay.includes(w.toLowerCase()));
    if (hit && retries < 2) {
      retries++;
      usr = `${user}\n\nYour draft used "${hit}". Rewrite without it, changing as little as possible.`;
      continue;
    }

    const range = opts.length ? LENGTH_RANGES[opts.length] : null;
    if (range) {
      const wc = wordCount(json.first_person);
      if ((wc < range[0] * 0.8 || wc > range[1] * 1.2) && retries < 2) {
        retries++;
        usr = `${user}\n\nYour draft was ${wc} words; aim for about ${range[0]} to ${range[1]} words. Rewrite at the right length.`;
        continue;
      }
    }
    return json;
  }
}

export async function generateBio(system: string, user: string, apiKey: string): Promise<string> {
  let retries = 0;
  for (;;) {
    const text = await rawClaude(system, user, apiKey, 600);
    const json = parseJson<{ bio: string }>(text);
    if (json && typeof json.bio === "string") return stripEmDash(json.bio);
    if (retries++ < 2) continue;
    throw new Error("bio_parse_failed");
  }
}
