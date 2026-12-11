// Artist Statement Generator (free version) — client config + edge-function calls.
//
// The feature stays dark until VITE_STATEMENT_GEN_ENABLED is "true" AND a
// Turnstile site key is present, so the public CTA can't go live before Cara's
// go-ahead and the Cloudflare/Supabase/Mailchimp setup is in place.
import { supabase } from "@/integrations/supabase/client";

export const TURNSTILE_SITE_KEY: string =
  (import.meta.env.VITE_TURNSTILE_SITE_KEY as string) || "";

export const STATEMENT_GEN_ENABLED: boolean =
  import.meta.env.VITE_STATEMENT_GEN_ENABLED === "true";

// Whether the public CTA should actually open the generator.
export const statementGenLive = () => STATEMENT_GEN_ENABLED && !!TURNSTILE_SITE_KEY;

export interface FreeAnswers {
  name: string;
  pronouns: string;
  medium: string;
  stage: string;
  use: string;
  what: string;
  how: string;
  why: string;
  takeaway: string;
}

export interface GenerateResult {
  leadId: string;
  firstSentence: { first_person: string; third_person: string };
}
export interface UnlockResult {
  first_person: string;
  third_person: string;
  viewToken: string;
}

type Invoke<T> = { data: T | null; error: { message: string } | null };

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = (await supabase.functions.invoke("statement-free", {
    body,
  })) as Invoke<T & { error?: string }>;
  if (error) throw new Error(error.message || "request_failed");
  if (data && (data as { error?: string }).error) {
    throw new Error((data as { error?: string }).error as string);
  }
  if (!data) throw new Error("empty_response");
  return data as T;
}

export const generateStatement = (answers: FreeAnswers, turnstileToken: string) =>
  call<GenerateResult>({ action: "generate", ...answers, turnstileToken });

export const unlockStatement = (leadId: string, email: string, consent: boolean) =>
  call<UnlockResult>({ action: "unlock", leadId, email, consent });

export const viewStatement = (token: string) =>
  call<{ first_person: string; third_person: string; name: string }>({
    action: "view",
    token,
  });

// A friendly message for the error codes the edge function returns.
export function statementErrorMessage(code: string): string {
  switch (code) {
    case "turnstile_failed":
      return "We couldn't verify you're human. Please try again.";
    case "rate_limited":
      return "You've reached today's free limit. Please try again tomorrow, or sign up to keep going.";
    case "not_configured":
    case "server_misconfigured":
      return "The generator isn't available right now. Please try again later.";
    default:
      return "Something went wrong. Please try again.";
  }
}
