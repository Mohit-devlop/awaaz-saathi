"use client";

import { VoicePhase } from "@/lib/voice/useVoiceEngine";

export function VoiceWaveform({
  levels,
  phase,
}: {
  levels: number[];
  phase: VoicePhase;
}) {
  const isListening = phase === "listening";
  const isSpeaking = phase === "speaking";
  const isProcessing = phase === "processing";

  return (
    <div
      className="flex h-12 items-center justify-center gap-1 px-3"
      aria-label={`Voice activity: ${phase}`}
    >
      {levels.map((lvl, i) => {
        const heightPct = isListening
          ? Math.max(16, Math.round(lvl * 100))
          : isSpeaking
          ? 28 + Math.round(Math.abs(Math.sin(i * 0.7)) * 55)
          : isProcessing
          ? 22 + ((i % 4) * 14)
          : 14;

        const barColor = isListening
          ? i % 3 === 0
            ? "bg-violet-400"
            : i % 3 === 1
            ? "bg-fuchsia-400"
            : "bg-cyan-400"
          : isSpeaking
          ? "bg-cyan-400"
          : isProcessing
          ? "bg-violet-400 animate-pulse"
          : "bg-slate-400/50 dark:bg-slate-600";

        return (
          <span
            key={i}
            style={{ height: `${heightPct}%` }}
            className={`w-1 rounded-full transition-all duration-100 ${barColor}`}
          />
        );
      })}
    </div>
  );
}
