"use client";

import { useState } from "react";
import { Bell, CheckCircle2, Circle, Clock, Mic, Plus, Trash2 } from "lucide-react";
import { ReminderItem } from "@/types";

export function DailyModule({
  reminders,
  onRefresh,
  onAskVoiceAssistant,
}: {
  reminders: ReminderItem[];
  onRefresh: () => Promise<void>;
  onAskVoiceAssistant: (prompt: string) => void;
}) {
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<"reminder" | "task">("reminder");
  const [dueAt, setDueAt] = useState("");
  const [saving, setSaving] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    await fetch("/api/reminders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: title.trim(),
        kind,
        dueAt: dueAt.trim() || null,
      }),
    });
    setTitle("");
    setDueAt("");
    setSaving(false);
    await onRefresh();
  };

  const handleToggle = async (item: ReminderItem) => {
    await fetch("/api/reminders", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, completed: !item.completed }),
    });
    await onRefresh();
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/reminders?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#12101E]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Daily Saathi – Reminders & Tasks
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Set medicine reminders, bill payments, and daily tasks by voice or quick entry.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onAskVoiceAssistant("Raat 8 baje BP ki dawai khane ka reminder lagao.")
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-violet-500/15 px-3 py-2 text-xs font-semibold text-violet-700 hover:bg-violet-500/25 dark:text-cyan-300"
          >
            <Mic className="h-3.5 w-3.5" />
            Voice Reminder Example
          </button>
        </div>

        <form onSubmit={handleCreate} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as "reminder" | "task")}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
          >
            <option value="reminder">Reminder</option>
            <option value="task">Daily Task</option>
          </select>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Take evening medicine / Pay electricity bill"
            className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
          />
          <div className="flex gap-2">
            <input
              type="text"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
              placeholder="Time (e.g. 8:00 PM)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
            />
            <button
              type="submit"
              disabled={saving}
              className="inline-flex shrink-0 items-center justify-center rounded-xl bg-emerald-600 px-3.5 py-2.5 text-white hover:bg-emerald-700"
              aria-label="Add reminder"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>

      {/* Helpful Senior / Citizen Voice Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          {
            title: "Simple UPI Safety Guide",
            prompt: "UPI payment receive aur send karte samay fraud se kaise bachein?",
          },
          {
            title: "Explain for Students",
            prompt: "Photosynthesis ko aasaan Hindi aur English mein samjhao.",
          },
          {
            title: "Morning Checklist",
            prompt: "Aaj ke liye ek simple healthy morning routine suggest karo.",
          },
        ].map((card) => (
          <button
            key={card.title}
            type="button"
            onClick={() => onAskVoiceAssistant(card.prompt)}
            className="flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-violet-400 dark:border-white/10 dark:bg-[#12101E]"
          >
            <Bell className="mt-0.5 h-4 w-4 shrink-0 text-violet-500 dark:text-cyan-400" />
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                {card.title}
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                &ldquo;{card.prompt}&rdquo;
              </p>
            </div>
          </button>
        ))}
      </div>

      {/* List */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#12101E]">
        <h3 className="text-base font-bold text-slate-900 dark:text-white">
          Your Saved Reminders & Tasks ({reminders.length})
        </h3>
        {reminders.length === 0 ? (
          <p className="mt-4 rounded-2xl bg-slate-50 p-6 text-center text-xs text-slate-500 dark:bg-[#0C0A18] dark:text-slate-400">
            No reminders yet. Add one above or ask Awaaz Saathi by voice.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {reminders.map((rem) => (
              <div
                key={rem.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-white/10 dark:bg-[#0C0A18]"
              >
                <button
                  type="button"
                  onClick={() => handleToggle(rem)}
                  className="flex flex-1 items-center gap-3 text-left"
                >
                  {rem.completed ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" />
                  ) : (
                    <Circle className="h-5 w-5 shrink-0 text-slate-400" />
                  )}
                  <div>
                    <div
                      className={`text-sm font-semibold ${
                        rem.completed
                          ? "text-slate-400 line-through"
                          : "text-slate-900 dark:text-white"
                      }`}
                    >
                      {rem.title}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500">
                      <span className="uppercase font-semibold text-violet-600 dark:text-cyan-400">
                        {rem.kind}
                      </span>
                      {rem.dueAt && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" /> {rem.dueAt}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(rem.id)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"
                  aria-label="Delete reminder"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
