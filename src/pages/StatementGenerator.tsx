import { useState } from "react";
import { Link } from "react-router-dom";
import { Seo } from "@/components/Seo";
import FreeStatementGenerator from "@/components/FreeStatementGenerator";
import { statementGenLive } from "@/lib/statementGen";
import "@/styles/marketing.css";

/**
 * Standalone, indexable landing page for the free Artist Statement Generator
 * (/artist-statement-generator). The tool itself is the FreeStatementGenerator
 * modal; this page exists so the feature can rank for "artist statement
 * generator" search intent, which a homepage pop-up can't do on its own.
 *
 * While the feature is dark (no Turnstile key / flag off) the page is noindex
 * and the CTA points at the waitlist, so we don't index a dead tool. The moment
 * statementGenLive() is true, it indexes and the button opens the generator.
 */
export default function StatementGenerator() {
  const [open, setOpen] = useState(false);
  const live = statementGenLive();

  const steps = [
    ["The basics", "Your name, pronouns, and medium."],
    ["Where it'll go", "Website, a gallery, an application. This just sets the tone."],
    ["What you make", "Concrete and visual: what someone would see walking up to it."],
    ["How you make it", "A real detail of your process: a material, a tool, a habit."],
    ["Why you make it", "The honest reason. A place, a person, a memory. This is the heart of it."],
    ["What you hope people notice", "One plain thing to leave them with. Optional."],
  ];

  const faqs = [
    ["Is it really free?", "Yes. Answer six questions and get your statement, no account needed."],
    ["Will it sound like a robot wrote it?", "No. It follows a strict set of rules: plain language, no art-school jargon, and nothing invented. It only uses what you tell it, in your own words."],
    ["Do I get first and third person?", "Both, every time. First person (\"I make…\") for your website and social, third person for galleries, applications and press."],
    ["What if I want it tuned to a specific gallery or grant?", "That's the Pro version inside Allegory: it learns your voice, reads an open call, and writes a version for each opportunity, with length options and one-click revisions."],
  ];

  return (
    <div className="aas-mkt">
      <Seo
        title="Free Artist Statement Generator | Allegory Art Studio"
        description="Write a clear, honest artist statement in minutes. Answer six short questions and get a first- and third-person statement, free. No jargon, nothing made up."
        canonicalPath="/artist-statement-generator"
        noindex={!live}
      />

      <header className="mast">
        <div className="wrap">
          <Link className="brand" to="/" aria-label="Allegory Art Studio home">
            <img className="logo" src="/Allegory_Studio_Logo.png" alt="Allegory Art Studio" />
          </Link>
          <nav aria-label="Primary">
            <Link to="/">Home</Link>
            <Link to="/features">Features</Link>
            <Link to="/plans">Plans</Link>
            <Link to="/resources">Resources</Link>
          </nav>
          <span className="spacer" />
          <Link className="app" to="/#pricing">Start free trial →</Link>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="wrap">
            <div className="eyebrow">Free tool</div>
            <h1>Free Artist Statement Generator</h1>
            <p className="lead">
              Answer six short questions in your own words and get a clear, honest artist statement in
              both first and third person. No art-school jargon, nothing made up. Free to use.
            </p>
            <div style={{ marginTop: 22 }}>
              {live ? (
                <button className="btn btn-solid" type="button" onClick={() => setOpen(true)}>
                  Write my statement
                </button>
              ) : (
                <>
                  <a className="btn btn-solid" href="/#signup">Join the list for early access</a>
                  <p style={{ marginTop: 10, fontSize: 14, color: "#6b746d" }}>Launching soon.</p>
                </>
              )}
            </div>
            <div className="accent" />
          </div>
        </section>

        <section className="block">
          <div className="wrap">
            <h2>How it works</h2>
            <p>Six short questions, about three minutes. The more specific your answers, the better it reads.</p>
            <ol style={{ listStyle: "none", counterReset: "s", padding: 0, marginTop: 20, display: "grid", gap: 12 }}>
              {steps.map(([t, d], i) => (
                <li key={i} style={{ display: "flex", gap: 14, alignItems: "flex-start", background: "#fff", border: "1px solid #e6e1d5", borderRadius: 6, padding: "14px 16px" }}>
                  <span aria-hidden="true" style={{ flex: "none", width: 28, height: 28, borderRadius: "50%", background: "#032419", color: "#f7f5ef", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600, fontSize: 14 }}>{i + 1}</span>
                  <span><strong>{t}.</strong> {d}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="block" style={{ background: "#f1ede3" }}>
          <div className="wrap">
            <h2>What you get</h2>
            <p>Two versions of the same statement, ready to paste wherever you need them.</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16, marginTop: 20 }}>
              <div style={{ background: "#fff", border: "1px solid #e6e1d5", borderLeft: "3px solid #2c533f", borderRadius: 6, padding: "18px 20px" }}>
                <h3 style={{ margin: 0 }}>First person</h3>
                <p style={{ marginTop: 8 }}>"I make…" — the most natural version of your voice, for your website, social bios, and newsletters.</p>
              </div>
              <div style={{ background: "#fff", border: "1px solid #e6e1d5", borderLeft: "3px solid #7a98d3", borderRadius: 6, padding: "18px 20px" }}>
                <h3 style={{ margin: 0 }}>Third person</h3>
                <p style={{ marginTop: 8 }}>The same content, tidied for galleries, grant applications, wall labels and press.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="block">
          <div className="wrap">
            <h2>Written to sound like you, not a machine</h2>
            <p>Every statement follows the same rules a good editor would:</p>
            <ul style={{ marginTop: 10, lineHeight: 1.7 }}>
              <li>Plain language a non-art friend could follow, no "interrogate," "liminal," or "juxtapose."</li>
              <li>Specific nouns over abstractions: "my grandmother's quilts," not "familial memory."</li>
              <li>Nothing invented. It only uses the influences, materials and memories you actually give it.</li>
              <li>No grant-application voice, no praise for your own work, no em dashes.</li>
            </ul>
          </div>
        </section>

        <section className="block" style={{ background: "#f1ede3" }}>
          <div className="wrap">
            <h2>Questions</h2>
            <div style={{ display: "grid", gap: 14, marginTop: 18 }}>
              {faqs.map(([q, a], i) => (
                <div key={i}>
                  <h3 style={{ margin: 0, fontSize: "1.1rem" }}>{q}</h3>
                  <p style={{ marginTop: 6 }}>{a}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <div className="wrap">
          <section className="cta">
            <h2>Your statement is just the start.</h2>
            <p>Inside Allegory, your statement, bio, CV and images live in one Profile Vault, ready to tailor to every gallery and grant. Start your free trial.</p>
            <Link className="btn" to="/#pricing">Start your 7-day free trial</Link>
            <div className="sub">Card required · not charged until the trial ends · cancel anytime</div>
          </section>
        </div>

        <footer>
          <span>© Allegory Studio, LLC</span>
          <span className="spacer" />
          <Link to="/">Home</Link>
          <Link to="/features">Features</Link>
          <Link to="/plans">Plans</Link>
          <Link to="/resources">Resources</Link>
        </footer>
      </main>

      {live && <FreeStatementGenerator open={open} onClose={() => setOpen(false)} />}
    </div>
  );
}
