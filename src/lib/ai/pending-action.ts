import type { PendingAction } from "@/types";

/**
 * Validates and normalizes LLM-produced pendingAction payloads so malformed
 * or partial fields never leak "undefined" or invalid types into the UI.
 */
export function normalizePendingAction(raw: unknown): PendingAction | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  if (obj.type === "transaction") {
    const rawTxType = obj.transactionType;
    const transactionType =
      rawTxType === "sale" || rawTxType === "expense" || rawTxType === "order"
        ? rawTxType
        : "sale";
    const parsedAmount =
      typeof obj.amount === "number" && Number.isFinite(obj.amount)
        ? obj.amount
        : typeof obj.amount === "string" &&
          obj.amount.trim() &&
          Number.isFinite(Number(obj.amount))
        ? Number(obj.amount)
        : null;

    return {
      type: "transaction",
      transactionType,
      amount: parsedAmount,
      item: typeof obj.item === "string" ? obj.item : "",
      customerName:
        typeof obj.customerName === "string" && obj.customerName.trim()
          ? obj.customerName.trim()
          : undefined,
      notes:
        typeof obj.notes === "string" && obj.notes.trim()
          ? obj.notes.trim()
          : undefined,
      needsClarification: Boolean(obj.needsClarification) || parsedAmount === null,
      clarificationPrompt:
        typeof obj.clarificationPrompt === "string"
          ? obj.clarificationPrompt
          : undefined,
    };
  }

  if (obj.type === "reminder") {
    const category = obj.category === "task" ? "task" : "reminder";
    const title = typeof obj.title === "string" ? obj.title : "";
    return {
      type: "reminder",
      title,
      dueAt: typeof obj.dueAt === "string" && obj.dueAt.trim() ? obj.dueAt.trim() : null,
      category,
      needsClarification: Boolean(obj.needsClarification) || !title.trim(),
      clarificationPrompt:
        typeof obj.clarificationPrompt === "string"
          ? obj.clarificationPrompt
          : undefined,
    };
  }

  return null;
}
