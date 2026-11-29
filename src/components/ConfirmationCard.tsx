"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Edit3, X } from "lucide-react";
import { PendingAction } from "@/types";

export function ConfirmationCard({
  action,
  confirmed,
  messageId,
  onSaved,
}: {
  action: PendingAction;
  confirmed?: boolean;
  messageId: string;
  onSaved: (summary: string) => void;
}) {
  const [isDone, setIsDone] = useState(Boolean(confirmed));
  const [dismissed, setDismissed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Editable fields for Transaction
  const [txType, setTxType] = useState<"sale" | "expense" | "order">(
    action.type === "transaction" &&
      (action.transactionType === "sale" ||
        action.transactionType === "expense" ||
        action.transactionType === "order")
      ? action.transactionType
      : "sale"
  );
  const [amount, setAmount] = useState<string>(
    action.type === "transaction" &&
      action.amount != null &&
      Number.isFinite(Number(action.amount))
      ? String(action.amount)
      : ""
  );
  const [item, setItem] = useState<string>(
    action.type === "transaction" ? action.item || "" : ""
  );
  const [customerName, setCustomerName] = useState<string>(
    action.type === "transaction" ? action.customerName || "" : ""
  );

  // Editable fields for Reminder
  const [remTitle, setRemTitle] = useState<string>(
    action.type === "reminder" ? action.title || "" : ""
  );
  const [dueAt, setDueAt] = useState<string>(
    action.type === "reminder" ? action.dueAt || "" : ""
  );

  if (action.type !== "transaction" && action.type !== "reminder") {
    return null;
  }

  if (dismissed) {
    return (
      <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
        Action cancelled — nothing was saved.
      </div>
    );
  }

  if (isDone) {
    return (
      <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        <span>Confirmed and saved safely to your Awaaz Saathi records.</span>
      </div>
    );
  }

  const handleConfirmSave = async () => {
    setError(null);
    setSaving(true);
    try {
      if (action.type === "transaction") {
        const numericAmount = Number(amount);
        if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
          setError("Please enter a valid amount in ₹ before saving.");
          setSaving(false);
          return;
        }
        const res = await fetch("/api/transactions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: txType,
            amount: numericAmount,
            item: item.trim() || `${txType} entry`,
            customerName: customerName.trim() || undefined,
            confirmedByUser: true,
            messageId,
          }),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          setError(data.error || "Could not save transaction.");
          setSaving(false);
          return;
        }
        setIsDone(true);
        onSaved(`Saved ${txType} of ₹${numericAmount.toLocaleString("en-IN")} (${item || txType}).`);
      } else {
        if (!remTitle.trim()) {
          setError("Please enter a reminder or task title.");
          setSaving(false);
          return;
        }
        const res = await fetch("/api/reminders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: remTitle.trim(),
            kind: action.category,
            dueAt: dueAt.trim() || null,
            messageId,
          }),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          setError(data.error || "Could not save reminder.");
          setSaving(false);
          return;
        }
        setIsDone(true);
        onSaved(`Saved ${action.category}: "${remTitle.trim()}".`);
      }
    } catch {
      setError("Network error while saving.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-3 rounded-2xl border border-orange-300/80 bg-orange-50/70 p-3.5 dark:border-orange-500/35 dark:bg-orange-500/10">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-orange-700 dark:text-orange-300">
          <AlertTriangle className="h-4 w-4" />
          <span>Verify & Confirm Before Saving</span>
        </div>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="rounded-lg p-1 text-slate-500 hover:bg-black/5 dark:text-slate-400"
          aria-label="Cancel pending action"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {action.needsClarification && action.clarificationPrompt && (
        <p className="mt-1.5 text-xs font-medium text-orange-800 dark:text-orange-200">
          {action.clarificationPrompt}
        </p>
      )}

      {action.type === "transaction" ? (
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div>
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Type
            </label>
            <select
              value={txType}
              onChange={(e) => setTxType(e.target.value as "sale" | "expense" | "order")}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium dark:border-white/15 dark:bg-[#081226] dark:text-white"
            >
              <option value="sale">Daily Sale (+)</option>
              <option value="expense">Expense (-)</option>
              <option value="order">Customer Order</option>
            </select>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Amount (₹) *
            </label>
            <input
              type="number"
              min="1"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Enter ₹ amount"
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold dark:border-white/15 dark:bg-[#081226] dark:text-white"
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Item / Description
            </label>
            <input
              type="text"
              value={item}
              onChange={(e) => setItem(e.target.value)}
              placeholder="e.g. Grocery sale"
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-white/15 dark:bg-[#081226] dark:text-white"
            />
          </div>
          {txType === "order" && (
            <div className="sm:col-span-3">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Customer Name
              </label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Customer name"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-white/15 dark:bg-[#081226] dark:text-white"
              />
            </div>
          )}
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div>
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Reminder / Task *
            </label>
            <input
              type="text"
              value={remTitle}
              onChange={(e) => setRemTitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium dark:border-white/15 dark:bg-[#081226] dark:text-white"
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Time / Date (optional)
            </label>
            <input
              type="text"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
              placeholder="e.g. Tonight 8:00 PM"
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-white/15 dark:bg-[#081226] dark:text-white"
            />
          </div>
        </div>
      )}

      {error && (
        <p className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">
          {error}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={handleConfirmSave}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          {saving ? "Saving..." : "Confirm & Save"}
        </button>
        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
          <Edit3 className="h-3 w-3" /> Edit fields above if speech misheard anything
        </span>
      </div>
    </div>
  );
}
