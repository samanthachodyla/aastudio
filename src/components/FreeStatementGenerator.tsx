// Artist Statement Generator — free version (public, no sign-in).
//
// A short, one-question-per-screen flow that writes a first- and third-person
// artist statement. We show only the first sentence of each until the visitor
// gives an email (the lead gate); unlocking returns the full text and a
// shareable /statement/:token link. Spam is held off by Cloudflare Turnstile
// on the last screen, verified server-side before anything is generated.
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { X, Copy, Check, Loader2, Sparkles, ArrowLeft } from "lucide-react";
import {
  TURNSTILE_SITE_KEY,
  generateStatement,
  unlockStatement,
  statementErrorMessage,
  type FreeAnswers,
} from "@/lib/statementGen";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      remove: (id: string) => void;
      reset: (id?: string) => void;
    };
  }
}

const STAGES = ["Student", "Emerging", "Mid-career", "Established", "Hobbyist"];
const USES = ["My website", "Social media", "A gallery", "An application or grant", "Not sure yet"];

const EMPTY: FreeAnswers = {
  name: "", pronouns: "", medium: "", stage: "", use: "",
  what: "", how: "", why: "", takeaway: "",
};

type Phase = "intro" | "questions" | "generating" | "results";

interface QStep {
  key: keyof FreeAnswers | "basics" | "context";
  title: string;
  hint: string;
}
const STEPS: QStep[] = [
  { key: "basics", title: "First, the basics", hint: "Your name and pronouns provide framework to the statement." },
  { key: "context", title: "Where will you use the statement?", hint: "This helps pitch the tone." },
  { key: "what", title: "What kind of work do you make?", hint: "Be specific. What would someone first see when they experience your work? Medium, subject, color palette, scale, etc. No need for full sentences, but the more detail, the better!" },
  { key: "how", title: "How do you make your work?", hint: "One or two specific details about your process: a material you use, your favorite tools, a step in the creative process, a habit you practice, etc." },
  { key: "why", title: "Why do you make artwork?", hint: "Think about your true why: a feeling, a memory, a person, a place, etc. This is the heart of your statement, so take your time with this answer." },
  { key: "takeaway", title: "What do you hope people notice in your work?", hint: "One simple takeaway from experiencing your work." },
];

export default function FreeStatementGenerator({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("intro");
  const [step, setStep] = useState(0);
  const [a, setA] = useState<FreeAnswers>(EMPTY);
  const [token, setToken] = useState("");
  const [full, setFull] = useState<{ first_person: string; third_person: string } | null>(null);
  const [viewToken, setViewToken] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const turnstileRef = useRef<HTMLDivElement | null>(null);

  const set = (k: keyof FreeAnswers, v: string) => setA((p) => ({ ...p, [k]: v }));

  const reset = () => {
    setPhase("intro"); setStep(0); setA(EMPTY); setToken(""); setGen(null);
    setFull(null); setViewToken(""); setEmail(""); setConsent(true);
    setBusy(false); setError(""); setCopied("");
  };

  const close = () => { reset(); onClose(); };

  // Turnstile widget on the final question screen.
  const lastStep = step === STEPS.length - 1;
  useEffect(() => {
    if (phase !== "questions" || !lastStep || !TURNSTILE_SITE_KEY) return;
    let widgetId = "";
    const render = () => {
      if (!window.turnstile || !turnstileRef.current || turnstileRef.current.childElementCount) return;
      widgetId = window.turnstile.render(turnstileRef.current, {
        sitekey: TURNSTILE_SITE_KEY,
        callback: (t: string) => setToken(t),
        "error-callback": () => setToken(""),
        "expired-callback": () => setToken(""),
      });
    };
    if (window.turnstile) {
      render();
    } else {
      const id = "cf-turnstile-script";
      let s = document.getElementById(id) as HTMLScriptElement | null;
      if (!s) {
        s = document.createElement("script");
        s.id = id;
        s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        s.async = true; s.defer = true;
        document.head.appendChild(s);
      }
      s.addEventListener("load", render);
    }
    return () => {
      if (widgetId && window.turnstile) {
        try { window.turnstile.remove(widgetId); } catch { /* ignore */ }
      }
    };
  }, [phase, lastStep]);

  if (!open) return null;

  const emailValid = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());

  const stepValid = (): boolean => {
    const s = STEPS[step];
    if (s.key === "basics") return a.name.trim().length > 0 && a.medium.trim().length > 0;
    if (s.key === "context") return a.stage.trim().length > 0 && a.use.trim().length > 0;
    if (s.key === "what") return a.what.trim().length > 0;
    if (s.key === "why") return a.why.trim().length > 0;
    if (s.key === "takeaway") return a.takeaway.trim().length > 0;
    return true; // how optional
  };

  // Email is collected up front on the intro, so generating also delivers: we
  // generate, then immediately save the lead + fire the Mailchimp email, and
  // land on the preview. The full statement goes to their inbox, not the screen.
  const runGenerate = async () => {
    if (TURNSTILE_SITE_KEY && !token) {
      setError("Please complete the human check above.");
      return;
    }
    setError("");
    setPhase("generating");
    try {
      const g = await generateStatement(a, token);
      const r = await unlockStatement(g.leadId, email.trim(), consent);
      setFull({ first_person: r.first_person, third_person: r.third_person });
      setViewToken(r.viewToken);
      setPhase("results");
    } catch (e) {
      setError(statementErrorMessage(e instanceof Error ? e.message : ""));
      setPhase("questions");
      setToken("");
      if (window.turnstile) try { window.turnstile.reset(); } catch { /* ignore */ }
    }
  };

  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? "" : c)), 1800);
    } catch { /* ignore */ }
  };

  const progress = phase === "questions" ? ((step + 1) / STEPS.length) * 100 : 0;

  return (
    <div className="fixed inset-0 z-[100] flex items-stretch justify-center bg-black/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#f7f5ef] text-[#032419] shadow-2xl sm:h-auto sm:max-h-[92vh] sm:max-w-lg sm:rounded-2xl">
        {/* header */}
        <div className="flex items-center justify-between border-b border-[#032419]/10 px-5 py-4">
          <div className="flex items-center gap-2 font-semibold">
            <Sparkles className="h-4 w-4 text-[#e2ad44]" />
            <span>Artist Statement Generator</span>
          </div>
          <button onClick={close} aria-label="Close" className="rounded-full p-1 text-[#032419]/60 hover:bg-[#032419]/5 hover:text-[#032419]">
            <X className="h-5 w-5" />
          </button>
        </div>

        {phase === "questions" && (
          <div className="px-5 pt-3">
            <Progress value={progress} className="h-1.5" />
            <p className="mt-1 text-xs text-[#032419]/50">Step {step + 1} of {STEPS.length}</p>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-6">
          {/* ---------- intro ---------- */}
          {phase === "intro" && (
            <div className="mx-auto max-w-sm text-center">
              <h2 className="font-display text-2xl">An Artist Statement that sounds like you</h2>
              <p className="mt-3 text-sm leading-relaxed text-[#032419]/70">
                In six short questions, you'll receive a clear artist statement, with no fluffy jargon,
                that describes your creative practice to a tee.
              </p>
              <p className="mt-3 text-xs font-medium uppercase tracking-wide text-[#032419]/50">~3 minutes to complete</p>

              <div className="mt-5 space-y-3 text-left">
                <Field label="Your email:">
                  <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@studio.com" autoFocus />
                </Field>
                <label className="flex items-start gap-2 text-xs text-[#032419]/70">
                  <Checkbox checked={consent} onCheckedChange={(v) => setConsent(!!v)} className="mt-0.5" />
                  <span>Send me occasional tips for working artists from Allegory Art Studio. You can unsubscribe anytime.</span>
                </label>
              </div>

              {error && <p className="mt-3 text-left text-sm text-[#e27a55]">{error}</p>}

              <Button
                onClick={() => {
                  if (!emailValid) { setError("Please enter a valid email."); return; }
                  setError(""); setPhase("questions"); setStep(0);
                }}
                disabled={!emailValid}
                className="mt-5 w-full bg-[#032419] text-[#f7f5ef] hover:bg-[#032419]/90"
              >
                Start
              </Button>
              <p className="mt-3 text-xs leading-relaxed text-[#032419]/50">
                We'll email your statement to you. You can also access and edit it inside Allegory Art
                Studio with a subscription.
              </p>
            </div>
          )}

          {/* ---------- questions ---------- */}
          {phase === "questions" && (
            <div className="mx-auto max-w-sm">
              <h2 className="font-display text-xl">{STEPS[step].title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-[#032419]/60">{STEPS[step].hint}</p>

              <div className="mt-5 space-y-4">
                {STEPS[step].key === "basics" && (
                  <>
                    <Field label="Your name:">
                      <Input value={a.name} onChange={(e) => set("name", e.target.value)} placeholder="Jordan Rivera" autoFocus />
                    </Field>
                    <Field label="Pronouns:">
                      <Input value={a.pronouns} onChange={(e) => set("pronouns", e.target.value)} placeholder="she/her, they/them, he/him…" />
                    </Field>
                    <Field label="Your medium:">
                      <Input value={a.medium} onChange={(e) => set("medium", e.target.value)} placeholder="Oil painting, ceramics, textile…" />
                    </Field>
                  </>
                )}

                {STEPS[step].key === "context" && (
                  <>
                    <Field label="Where are you in your practice?">
                      <Chips options={STAGES} value={a.stage} onPick={(v) => set("stage", v)} />
                    </Field>
                    <Field label="Where will you use this first?">
                      <Chips options={USES} value={a.use} onPick={(v) => set("use", v)} />
                    </Field>
                  </>
                )}

                {STEPS[step].key === "what" && (
                  <Textarea value={a.what} onChange={(e) => set("what", e.target.value)} rows={5} autoFocus
                    placeholder="I make small oil paintings of the marsh near my house at low tide, mostly browns and greens…" />
                )}
                {STEPS[step].key === "how" && (
                  <Textarea value={a.how} onChange={(e) => set("how", e.target.value)} rows={5} autoFocus
                    placeholder="I paint outside on panels I prime myself, in thin layers, usually finishing one in a single morning…" />
                )}
                {STEPS[step].key === "why" && (
                  <Textarea value={a.why} onChange={(e) => set("why", e.target.value)} rows={7} autoFocus
                    placeholder="My grandmother lived on that marsh and I spent every summer there. Painting it is how I keep going back…" />
                )}
                {STEPS[step].key === "takeaway" && (
                  <Textarea value={a.takeaway} onChange={(e) => set("takeaway", e.target.value)} rows={4} autoFocus
                    placeholder="That a quiet, ordinary place is worth looking at closely." />
                )}

                {lastStep && TURNSTILE_SITE_KEY && (
                  <div ref={turnstileRef} className="pt-1" />
                )}
              </div>

              {error && <p className="mt-4 text-sm text-[#e27a55]">{error}</p>}

              <div className="mt-6 flex items-center justify-between gap-3">
                <Button variant="ghost" onClick={() => (step === 0 ? setPhase("intro") : setStep((s) => s - 1))}
                  className="text-[#032419]/70 hover:bg-[#032419]/5">
                  <ArrowLeft className="mr-1 h-4 w-4" /> Back
                </Button>
                {lastStep ? (
                  <Button onClick={runGenerate} disabled={!stepValid()} className="bg-[#e2ad44] text-[#032419] hover:bg-[#e2ad44]/90">
                    Write my statement
                  </Button>
                ) : (
                  <Button onClick={() => stepValid() && setStep((s) => s + 1)} disabled={!stepValid()}
                    className="bg-[#032419] text-[#f7f5ef] hover:bg-[#032419]/90">
                    Next
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* ---------- generating ---------- */}
          {phase === "generating" && (
            <div className="mx-auto flex max-w-sm flex-col items-center py-10 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-[#e2ad44]" />
              <p className="mt-4 font-display text-lg">Writing your statement…</p>
              <p className="mt-1 text-sm text-[#032419]/60">Putting your words in order. One moment.</p>
            </div>
          )}

          {/* ---------- results ---------- */}
          {phase === "results" && full && (
            <div className="mx-auto max-w-sm">
              <h2 className="font-display text-xl">Your artist statement!</h2>
              <p className="mt-2 text-sm leading-relaxed text-[#032419]/70">
                We made two versions for you, each valuable for the specific opportunities. Check your
                email to see the full version, or sign up for Allegory Art Studio to receive an editable
                version, right in the platform.
              </p>

              <PreviewCard title="First person" text={previewText(full.first_person)} />
              <PreviewCard title="Third person" text={previewText(full.third_person)} />

              <p className="mt-3 text-xs text-[#032419]/60">The full version is on its way to {email}.</p>

              <div className="mt-6 space-y-2">
                <Button asChild className="w-full bg-[#e2ad44] text-[#032419] hover:bg-[#e2ad44]/90">
                  <a href="/welcome">Sign up for Allegory Art Studio</a>
                </Button>
                <Button variant="outline" onClick={close} className="w-full border-[#032419]/20 text-[#032419] hover:bg-[#032419]/5">
                  Done
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-sm text-[#032419]/80">{label}</Label>
      {children}
    </div>
  );
}

function Chips({ options, value, onPick }: { options: string[]; value: string; onPick: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => {
        const active = value === o;
        return (
          <button key={o} type="button" onClick={() => onPick(active ? "" : o)}
            className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
              active ? "border-[#032419] bg-[#032419] text-[#f7f5ef]" : "border-[#032419]/20 bg-white/50 text-[#032419]/80 hover:border-[#032419]/40"
            }`}>
            {o}
          </button>
        );
      })}
    </div>
  );
}

function Teaser({ label, sentence }: { label: string; sentence: string }) {
  return (
    <div className="mt-4 rounded-xl border border-[#032419]/10 bg-white/60 p-4">
      <p className="text-[11px] uppercase tracking-wide text-[#032419]/50">{label}</p>
      <p className="mt-1 font-display text-[15px] leading-relaxed">{sentence}</p>
      <div className="mt-2 space-y-1.5" aria-hidden="true">
        <div className="h-3 w-full rounded bg-[#032419]/10 blur-[1.5px]" />
        <div className="h-3 w-11/12 rounded bg-[#032419]/10 blur-[1.5px]" />
        <div className="h-3 w-4/5 rounded bg-[#032419]/10 blur-[1.5px]" />
      </div>
    </div>
  );
}

// A short preview, about one and a half sentences; the full statement is emailed.
function previewText(s: string): string {
  const parts = s.match(/[^.!?]+[.!?]+/g);
  if (!parts || parts.length === 0) return s.trim();
  const first = parts[0].trim();
  if (parts.length < 2) return first;
  const words = parts[1].trim().replace(/[.!?]+$/, "").split(/\s+/);
  const half = words.slice(0, Math.max(3, Math.ceil(words.length / 2))).join(" ");
  return (first + " " + half).trim() + " …";
}

function PreviewCard({ title, text }: { title: string; text: string }) {
  return (
    <div className="mt-4 rounded-xl border border-[#032419]/10 bg-white/60 p-4">
      <p className="text-[11px] uppercase tracking-wide text-[#032419]/50">{title}</p>
      <p className="mt-1 font-display text-[15px] leading-relaxed">{text}</p>
      <p className="mt-2 text-xs text-[#032419]/45">Full version in your inbox.</p>
    </div>
  );
}

function StatementCard({ title, text, copied, onCopy }: { title: string; text: string; copied: boolean; onCopy: () => void }) {
  return (
    <div className="mt-4 rounded-xl border border-[#032419]/10 bg-white/60 p-4">
      <div className="flex items-center justify-between">
        <p className="text-[11px] uppercase tracking-wide text-[#032419]/50">{title}</p>
        <button onClick={onCopy} className="flex items-center gap-1 text-xs text-[#032419]/70 hover:text-[#032419]">
          {copied ? <><Check className="h-3.5 w-3.5 text-[#2c533f]" /> Copied</> : <><Copy className="h-3.5 w-3.5" /> Copy</>}
        </button>
      </div>
      <p className="mt-2 whitespace-pre-wrap font-display text-[15px] leading-relaxed">{text}</p>
    </div>
  );
}
