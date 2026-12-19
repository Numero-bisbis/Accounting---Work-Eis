import type { Expense, Rate, Settings, WorkEntry } from "./db";

export function todayISO(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseISO(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function fmtDate(s: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) {
  if (!s) return "—";
  return parseISO(s).toLocaleDateString(undefined, opts);
}

export function fmtDateLong(s: string) {
  return fmtDate(s, { day: "numeric", month: "long", year: "numeric" });
}

export function fmtMoney(n: number, currency: string) {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(n || 0);
  } catch {
    return `${(n || 0).toFixed(2)} ${currency}`;
  }
}

export function fmtHours(h: number) {
  const whole = Math.floor(h);
  const mins = Math.round((h - whole) * 60);
  if (mins === 0) return `${whole} h`;
  if (whole === 0) return `${mins} min`;
  return `${whole} h ${String(mins).padStart(2, "0")}`;
}

export function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export function rateFor(date: string, rates: Rate[]): number {
  const sorted = [...rates].sort((a, b) => a.from.localeCompare(b.from));
  let rate = sorted[0]?.perHour ?? 0;
  for (const r of sorted) if (r.from <= date) rate = r.perHour;
  return rate;
}

export function entryRate(e: WorkEntry, s: Settings) {
  return e.rate ?? rateFor(e.date, s.rates);
}

export function entryAmount(e: WorkEntry, s: Settings) {
  return round2(e.hours * entryRate(e, s));
}

export function totals(work: WorkEntry[], expenses: Expense[], s: Settings) {
  const hours = work.reduce((a, e) => a + e.hours, 0);
  const workTotal = round2(work.reduce((a, e) => a + entryAmount(e, s), 0));
  const expenseTotal = round2(expenses.reduce((a, e) => a + e.amount, 0));
  return { hours, workTotal, expenseTotal, grand: round2(workTotal + expenseTotal) };
}

export function byDate<T extends { date: string; createdAt: number }>(a: T, b: T) {
  return a.date.localeCompare(b.date) || a.createdAt - b.createdAt;
}

/** Parses "12,50" or "12.50" typed by hand. */
export function parseAmount(s: string): number {
  const n = Number(String(s).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
}

export function isIOS() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function isStandalone() {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}
