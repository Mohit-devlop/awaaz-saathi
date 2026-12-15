"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Languages,
  Play,
  Sparkles,
  Volume2,
} from "lucide-react";
import { ConfirmationCard } from "@/components/ConfirmationCard";
import { HACKATHON_DEMO_SCENARIOS } from "@/lib/constants/demo-scenarios";
import { DemoScenario, WeatherResult } from "@/types";

const PIPELINE_STEPS = [
  "1. Mic Triggered",
  "2. Audio Stream Active",
  "3. Live Waveform Captured",
  "4. Speech-to-Text Transcript",
  "5. Language & Code-Switch Detected",
  "6. Intent Understood",
  "7. Context-Aware Response Generated",
  "8. Text-to-Speech Playback",
  "9. Transcript & Answer Displayed",
  "10. Ready for Continuous Follow-up",
];

export function HackathonDemoPanel({
  onSpeak,
  onTransactionSaved,
}: {
  onSpeak: (text: string, lang: string) => void;
  onTransactionSaved: () => Promise<void>;
}) {
  const [activeScenario, setActiveScenario] = useState<DemoScenario | null>(null);
  const [currentStep, setCurrentStep] = useState<number>(0);
  const [liveWeather, setLiveWeather] = useState<WeatherResult | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const runScenario = async (scenario: DemoScenario) => {
    setActiveScenario(scenario);
    setLiveWeather(null);
    setSavedNotice(null);
    setCurrentStep(1);

    for (let step = 2; step <= 10; step++) {
      await new Promise((r) => setTimeout(r, 170));
      setCurrentStep(step);
      if (step === 6 && scenario.useLiveWeatherLocation) {
        fetch(
          `/api/weather?location=${encodeURIComponent(
            scenario.useLiveWeatherLocation
          )}`
        )
          .then((r) => (r.ok ? r.json() : null))
          .then((wx: WeatherResult | null) => {
            if (wx) setLiveWeather(wx);
          })
          .catch(() => undefined);
      }
    }

    onSpeak(scenario.assistantResponse, scenario.responseSpeechLang);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-amber-300/80 bg-amber-50/80 p-5 dark:border-amber-500/35 dark:bg-amber-500/10">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
              Hackathon Demonstration Mode (Clearly Labelled Simulation)
            </div>
            <p className="mt-1 text-xs text-amber-900 dark:text-amber-100">
              These 4 scenarios walk through the complete 10-step voice-to-AI journey using realistic sample transcripts and simulated AI replies (with real browser TTS voice output and real Open-Meteo live weather lookup where applicable). Demo scenarios are never presented as live LLM output.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {HACKATHON_DEMO_SCENARIOS.map((sc) => {
          const isSelected = activeScenario?.id === sc.id;
          return (
            <div
              key={sc.id}
              className={`rounded-3xl border p-5 transition ${
                isSelected
                  ? "border-violet-500 bg-white shadow-md ring-2 ring-violet-500/20 dark:border-cyan-400/60 dark:bg-[#12101E]"
                  : "border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#12101E]"
              }`}
            >
              <span className="inline-block rounded-full bg-violet-500/15 px-2.5 py-0.5 text-[10px] font-bold text-violet-700 dark:text-cyan-300">
                {sc.badge}
              </span>
              <h3 className="mt-2 text-base font-bold text-slate-900 dark:text-white">
                {sc.title}
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Language: {sc.languageLabel}
              </p>
              <div className="mt-3 rounded-2xl bg-slate-50 p-3 text-xs font-medium text-slate-800 dark:bg-[#0C0A18] dark:text-slate-200">
                &ldquo;{sc.userTranscript}&rdquo;
              </div>
              <button
                type="button"
                onClick={() => runScenario(sc)}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:brightness-110"
              >
                <Play className="h-3.5 w-3.5 text-cyan-200" />
                Run Voice Journey Demo
              </button>
            </div>
          );
        })}
      </div>

      {activeScenario && (
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#12101E]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-white/10">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                DEMO SIMULATION JOURNEY
              </span>
              <h3 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                {activeScenario.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={() =>
                onSpeak(
                  activeScenario.assistantResponse,
                  activeScenario.responseSpeechLang
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Volume2 className="h-4 w-4" />
              Replay Voice Output
            </button>
          </div>

          {/* 10-step progress pills */}
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {PIPELINE_STEPS.map((label, idx) => {
              const stepNum = idx + 1;
              const done = currentStep >= stepNum;
              return (
                <div
                  key={label}
                  className={`flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-[11px] font-medium transition ${
                    done
                      ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
                      : "bg-slate-100 text-slate-400 dark:bg-white/5"
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </div>
              );
            })}
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-[#0C0A18]">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400">
                <Languages className="h-4 w-4 text-violet-500 dark:text-cyan-400" />
                User Speech Transcript & Detection
              </div>
              <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
                {activeScenario.userTranscript}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {activeScenario.detectedLanguages.map((l) => (
                  <span
                    key={l}
                    className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-bold text-violet-700 dark:text-cyan-300"
                  >
                    Detected: {l}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Intent: {activeScenario.intentSummary}
              </p>
            </div>

            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-500/25 dark:bg-emerald-500/5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                <Sparkles className="h-4 w-4" />
                Assistant Response (Demo Output + Voice TTS)
              </div>
              <p className="mt-2 text-sm text-slate-800 dark:text-slate-100">
                {activeScenario.assistantResponse}
              </p>
            </div>
          </div>

          {liveWeather && (
            <div className="mt-4 rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200">
              <strong>Live Open-Meteo Data for {liveWeather.locationName}:</strong>{" "}
              Current {liveWeather.current.temperature}°C ({liveWeather.current.condition}) • Tomorrow:{" "}
              {liveWeather.daily[1]?.tempMax}°C / {liveWeather.daily[1]?.tempMin}°C, Rain chance{" "}
              {liveWeather.daily[1]?.precipitationProb}%
            </div>
          )}

          {activeScenario.pendingAction && (
            <ConfirmationCard
              key={activeScenario.id}
              action={activeScenario.pendingAction}
              messageId={`demo-${activeScenario.id}`}
              onSaved={async (summary) => {
                setSavedNotice(summary);
                await onTransactionSaved();
              }}
            />
          )}

          {savedNotice && (
            <p className="mt-3 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              {savedNotice} (Check Business Saathi tab to view saved record!)
            </p>
          )}
        </div>
      )}
    </div>
  );
}
