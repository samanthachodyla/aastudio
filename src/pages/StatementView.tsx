// Public page for a saved free statement: /statement/:token
// The token is the unguessable link we email after the lead gate. It shows the
// finished statement (first + third person) with copy buttons and a soft CTA.
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Copy, Check, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Seo } from "@/components/Seo";
import { viewStatement } from "@/lib/statementGen";

export default function StatementView() {
  const { token } = useParams();
  const [state, setState] = useState<"loading" | "ok" | "missing">("loading");
  const [data, setData] = useState<{ first_person: string; third_person: string; name: string } | null>(null);
  const [copied, setCopied] = useState("");

  useEffect(() => {
    let active = true;
    if (!token) { setState("missing"); return; }
    viewStatement(token)
      .then((d) => { if (active) { setData(d); setState("ok"); } })
      .catch(() => { if (active) setState("missing"); });
    return () => { active = false; };
  }, [token]);

  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? "" : c)), 1800);
    } catch { /* ignore */ }
  };

  return (
    <div className="min-h-screen bg-[#f7f5ef] text-[#032419]">
      {/* Personal, shareable-by-link deliverable: keep it out of search. */}
      <Seo title="Your artist statement | Allegory Art Studio" canonicalPath="/statement" noindex />
      <header className="border-b border-[#032419]/10">
        <div className="mx-auto flex max-w-2xl items-center gap-2 px-5 py-4">
          <Sparkles className="h-4 w-4 text-[#e2ad44]" />
          <a href="/" className="font-display text-lg">Allegory Art Studio</a>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-5 py-12">
        {state === "loading" && (
          <div className="flex items-center gap-2 text-[#032419]/60">
            <Loader2 className="h-5 w-5 animate-spin" /> Loading your statement…
          </div>
        )}

        {state === "missing" && (
          <div className="text-center">
            <h1 className="font-display text-3xl">We couldn't find that statement</h1>
            <p className="mt-3 text-[#032419]/70">The link may be incomplete or expired.</p>
            <Button asChild className="mt-6 bg-[#032419] text-[#f7f5ef] hover:bg-[#032419]/90">
              <a href="/">Make a new one</a>
            </Button>
          </div>
        )}

        {state === "ok" && data && (
          <>
            <h1 className="font-display text-3xl">
              {data.name ? `${data.name}'s artist statement` : "Your artist statement"}
            </h1>

            <Card title="First person" text={data.first_person} copied={copied === "fp"} onCopy={() => copy("fp", data.first_person)} />
            <Card title="Third person" text={data.third_person} copied={copied === "tp"} onCopy={() => copy("tp", data.third_person)} />

            <div className="mt-10 rounded-2xl border border-[#e2ad44]/40 bg-[#e2ad44]/10 p-6">
              <p className="font-display text-xl">Statements tuned to every opportunity</p>
              <p className="mt-2 text-[#032419]/70">
                Inside Allegory, the full generator learns your voice, reads an open call, and writes a
                version for each gallery and grant, with length options and one-click revisions.
              </p>
              <Button asChild className="mt-4 bg-[#e2ad44] text-[#032419] hover:bg-[#e2ad44]/90">
                <a href="/welcome">See it in Allegory</a>
              </Button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function Card({ title, text, copied, onCopy }: { title: string; text: string; copied: boolean; onCopy: () => void }) {
  return (
    <div className="mt-6 rounded-2xl border border-[#032419]/10 bg-white/60 p-6">
      <div className="flex items-center justify-between">
        <p className="text-xs uppercase tracking-wide text-[#032419]/50">{title}</p>
        <button onClick={onCopy} className="flex items-center gap-1 text-sm text-[#032419]/70 hover:text-[#032419]">
          {copied ? <><Check className="h-4 w-4 text-[#2c533f]" /> Copied</> : <><Copy className="h-4 w-4" /> Copy</>}
        </button>
      </div>
      <p className="mt-3 whitespace-pre-wrap font-display text-lg leading-relaxed">{text}</p>
    </div>
  );
}
