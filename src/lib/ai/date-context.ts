const WEEKDAY_NAMES_IN: Record<string, { hi: string; gu: string }> = {
  Sunday: { hi: "रविवार (Ravivar)", gu: "રવિવાર (Ravivar)" },
  Monday: { hi: "सोमवार (Somvar)", gu: "સોમવાર (Somvar)" },
  Tuesday: { hi: "मंगलवार (Mangalvar)", gu: "મંગળવાર (Mangalvar)" },
  Wednesday: { hi: "बुधवार (Budhvar)", gu: "બુધવાર (Budhvar)" },
  Thursday: { hi: "गुरुवार (Guruvar)", gu: "ગુરુવાર (Guruvar)" },
  Friday: { hi: "शुक्रवार (Shukravar)", gu: "શુક્રવાર (Shukravar)" },
  Saturday: { hi: "शनिवार (Shanivar)", gu: "શનિવાર (Shanivar)" },
};

/**
 * Formats the authoritative current Indian Standard Time (Asia/Kolkata) date,
 * English weekday, and Hindi/Gujarati weekday names so the LLM never guesses today's day.
 */
export function formatCurrentIstContext(now: Date = new Date()): string {
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
  }).format(now);

  const dateStr = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(now);

  const timeStr = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(now);

  const names = WEEKDAY_NAMES_IN[weekday];
  const regional = names ? ` | Hindi: ${names.hi} | Gujarati: ${names.gu}` : "";

  return `${weekday}, ${dateStr}, ${timeStr} IST${regional}`;
}
