"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  FileText,
  Landmark,
  Mic,
  PhoneCall,
  Search,
  ShieldCheck,
} from "lucide-react";
import { GovScheme } from "@/types";

export function YojanaModule({
  onAskVoiceAssistant,
}: {
  onAskVoiceAssistant: (prompt: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [schemes, setSchemes] = useState<GovScheme[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>("pm-kisan");

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(
      `/api/schemes?q=${encodeURIComponent(query)}&category=${encodeURIComponent(
        category
      )}`
    )
      .then((r) => r.json())
      .then((data: { schemes?: GovScheme[] }) => {
        if (active) setSchemes(data.schemes ?? []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [query, category]);

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#12101E]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              VERIFIED OFFICIAL PORTAL LINKS (.GOV.IN / .NIC.IN)
            </span>
            <h2 className="mt-1.5 text-lg font-bold text-slate-900 dark:text-white">
              Yojana Saathi – Government Schemes Explorer
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Verified scheme summaries, required documents, and direct official links. AI explanations are clearly separated from official government sources.
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search schemes (PM-KISAN, Ayushman, Mudra, Pension, Housing)..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["all", "farmer", "business", "senior", "health", "housing"].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-xl px-3 py-2 text-xs font-semibold capitalize transition ${
                  category === cat
                    ? "bg-gradient-to-r from-violet-600 to-cyan-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-[#0C0A18] dark:text-slate-300"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-[#12101E]">
          Loading verified government schemes...
        </div>
      ) : schemes.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-[#12101E]">
          No matching schemes found in the verified database. Try asking Awaaz Saathi by voice.
        </div>
      ) : (
        <div className="space-y-3">
          {schemes.map((scheme) => {
            const isOpen = expandedId === scheme.id;
            return (
              <div
                key={scheme.id}
                className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm transition dark:border-white/10 dark:bg-[#12101E]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="max-w-2xl">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        <Landmark className="h-3 w-3" />
                        Verified Official Source
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600 dark:bg-white/10 dark:text-slate-300">
                        {scheme.category}
                      </span>
                    </div>
                    <h3 className="mt-2 text-base font-bold text-slate-900 dark:text-white">
                      {scheme.name}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {scheme.ministry}
                    </p>
                    <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">
                      {scheme.summary}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onAskVoiceAssistant(
                          `Can you explain ${scheme.shortName} eligibility and documents in simple language?`
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-violet-500/15 px-3 py-2 text-xs font-semibold text-violet-700 hover:bg-violet-500/25 dark:text-cyan-300"
                    >
                      <Mic className="h-3.5 w-3.5" />
                      Explain via AI
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : scheme.id)}
                      className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5"
                    >
                      {isOpen ? "Hide Details" : "Documents & Steps"}
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 dark:border-white/10 md:grid-cols-3">
                    <div>
                      <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                        Eligibility
                      </h4>
                      <ul className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                        {scheme.eligibility.map((e, i) => (
                          <li key={i}>• {e}</li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                        <FileText className="h-3.5 w-3.5 text-violet-500 dark:text-cyan-400" />
                        Required Documents
                      </h4>
                      <ul className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                        {scheme.documents.map((d, i) => (
                          <li key={i}>• {d}</li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                        How to Apply
                      </h4>
                      <ol className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                        {scheme.applicationSteps.map((s, i) => (
                          <li key={i}>
                            {i + 1}. {s}
                          </li>
                        ))}
                      </ol>
                      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                        <a
                          href={scheme.officialUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-bold text-emerald-700 underline dark:text-emerald-400"
                        >
                          Official Portal <ExternalLink className="h-3 w-3" />
                        </a>
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <PhoneCall className="h-3 w-3" />
                          {scheme.helpline}
                        </span>
                      </div>
                      <p className="mt-2 text-[10px] text-slate-400">
                        {scheme.lastVerifiedNote}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
