"use client";

import { useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Download,
  Mic,
  Package,
  Plus,
  Printer,
  Trash2,
} from "lucide-react";
import { BusinessTransaction } from "@/types";

export function BusinessModule({
  transactions,
  onRefresh,
  onAskVoiceAssistant,
}: {
  transactions: BusinessTransaction[];
  onRefresh: () => Promise<void>;
  onAskVoiceAssistant: (prompt: string) => void;
}) {
  const [type, setType] = useState<"sale" | "expense" | "order">("sale");
  const [amount, setAmount] = useState("");
  const [item, setItem] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [confirmChecked, setConfirmChecked] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalSales = transactions
    .filter((t) => t.type === "sale" && t.status !== "cancelled")
    .reduce((acc, t) => acc + t.amount, 0);
  const totalExpenses = transactions
    .filter((t) => t.type === "expense" && t.status !== "cancelled")
    .reduce((acc, t) => acc + t.amount, 0);
  const pendingOrders = transactions.filter(
    (t) => t.type === "order" && t.status === "pending"
  ).length;
  const netProfit = totalSales - totalExpenses;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!confirmChecked) {
      setError("Please confirm the amount before saving.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          amount: Number(amount),
          item,
          customerName: customerName.trim() || undefined,
          confirmedByUser: true,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Could not save transaction.");
      } else {
        setAmount("");
        setItem("");
        setCustomerName("");
        await onRefresh();
      }
    } catch {
      setError("Network error while saving.");
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (
    id: string,
    status: "completed" | "pending" | "cancelled"
  ) => {
    await fetch("/api/transactions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    await onRefresh();
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/transactions?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await onRefresh();
  };

  const handleExportCsv = () => {
    const header = "Date,Type,Item,Customer,Amount(INR),Status\n";
    const rows = transactions
      .map(
        (t) =>
          `"${new Date(t.createdAt).toLocaleString("en-IN")}","${t.type}","${t.item.replace(
            /"/g,
            '""'
          )}","${t.customerName || ""}",${t.amount},"${t.status}"`
      )
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `awaaz-saathi-business-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#12101E]">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Total Sales</span>
            <ArrowUpRight className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            ₹{totalSales.toLocaleString("en-IN")}
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#12101E]">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Total Expenses</span>
            <ArrowDownRight className="h-4 w-4 text-rose-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-600 dark:text-rose-400">
            ₹{totalExpenses.toLocaleString("en-IN")}
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#12101E]">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Net Balance
          </div>
          <div
            className={`mt-2 text-2xl font-bold ${
              netProfit >= 0
                ? "text-slate-900 dark:text-white"
                : "text-rose-600 dark:text-rose-400"
            }`}
          >
            ₹{netProfit.toLocaleString("en-IN")}
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#12101E]">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Pending Orders</span>
            <Package className="h-4 w-4 text-violet-500 dark:text-cyan-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-violet-600 dark:text-cyan-400">
            {pendingOrders}
          </div>
        </div>
      </div>

      {/* Quick Entry + Voice */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#12101E]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Add Sale, Expense, or Customer Order
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Speak naturally or enter below. Every transaction requires confirmation before saving.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onAskVoiceAssistant("Aaj 2500 rupaye ki sale hui.")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-violet-500/15 px-3 py-2 text-xs font-semibold text-violet-700 hover:bg-violet-500/25 dark:text-cyan-300"
          >
            <Mic className="h-3.5 w-3.5" />
            Try Voice Sale: &ldquo;Aaj 2500 rupaye ki sale hui&rdquo;
          </button>
        </div>

        <form onSubmit={handleAdd} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <select
            value={type}
            onChange={(e) => setType(e.target.value as "sale" | "expense" | "order")}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
          >
            <option value="sale">Sale (+ Income)</option>
            <option value="expense">Expense (- Cost)</option>
            <option value="order">Customer Order</option>
          </select>
          <input
            type="number"
            min="1"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Amount (₹) *"
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
          />
          <input
            type="text"
            required
            value={item}
            onChange={(e) => setItem(e.target.value)}
            placeholder="Item / Description *"
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
          />
          <input
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="Customer Name (optional)"
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
          />

          <div className="sm:col-span-4 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={confirmChecked}
                onChange={(e) => setConfirmChecked(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
              I confirm this ₹ amount and entry details are accurate
            </label>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              {saving ? "Saving..." : "Confirm & Save Entry"}
            </button>
          </div>
        </form>

        {error && (
          <p className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
      </div>

      {/* Ledger & Report Export */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#12101E]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Business Ledger & Orders ({transactions.length})
          </h3>
          <div className="flex items-center gap-2 no-print">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={transactions.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Report
            </button>
          </div>
        </div>

        {transactions.length === 0 ? (
          <p className="mt-4 rounded-2xl bg-slate-50 p-6 text-center text-xs text-slate-500 dark:bg-[#0C0A18] dark:text-slate-400">
            No transactions saved yet. Tap the microphone and say &ldquo;Aaj 2500 rupaye ki sale hui&rdquo; or add an entry above.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-white/10 dark:text-slate-400">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Item / Customer</th>
                  <th className="py-2 pr-3">Amount</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right no-print">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {transactions.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2.5 pr-3 text-slate-500">
                      {new Date(t.createdAt).toLocaleDateString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          t.type === "sale"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : t.type === "expense"
                            ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                            : "bg-violet-500/15 text-violet-700 dark:text-cyan-300"
                        }`}
                      >
                        {t.type}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-white">
                      {t.item}
                      {t.customerName && (
                        <span className="block text-[11px] text-slate-500">
                          Customer: {t.customerName}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 font-bold">
                      ₹{t.amount.toLocaleString("en-IN")}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`text-[11px] font-semibold capitalize ${
                          t.status === "completed"
                            ? "text-emerald-600"
                            : t.status === "pending"
                            ? "text-amber-600"
                            : "text-slate-400 line-through"
                        }`}
                      >
                        {t.status}
                      </span>
                    </td>
                    <td className="py-2.5 text-right no-print">
                      <div className="inline-flex items-center gap-1.5">
                        {t.status === "pending" && (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(t.id, "completed")}
                            className="rounded-lg p-1 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-500/10"
                            title="Mark Completed"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(t.id)}
                          className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"
                          title="Delete"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
