import Dexie, { type Table } from "dexie";

export type StatementStatus = "open" | "sent";

export interface Statement {
  id: string;
  number: number; // 1, 2, 3 ... printed on the statement
  name: string; // custom name; empty = named after its dates
  createdAt: number;
  status: StatementStatus;
  sentAt?: number;
  // Snapshot of totals taken when the statement is finished
  hoursTotal?: number;
  workTotal?: number;
  expenseTotal?: number;
  workPaid: boolean;
  workPaidAt?: number;
  expensesPaid: boolean;
  expensesPaidAt?: number;
}

export interface WorkEntry {
  id: string;
  statementId: string;
  date: string; // YYYY-MM-DD
  hours: number;
  description: string;
  rate?: number; // frozen €/h once the statement is finished; otherwise from the rate schedule
  source: "typed" | "photo";
  photoId?: string;
  createdAt: number;
}

export interface Expense {
  id: string;
  statementId: string;
  date: string; // YYYY-MM-DD
  merchant: string;
  amount: number;
  note: string;
  photoId?: string;
  createdAt: number;
}

export interface Photo {
  id: string;
  blob: Blob;
  kind: "notebook" | "receipt";
  createdAt: number;
}

export interface Rate {
  id: string;
  from: string; // YYYY-MM-DD, applies from this date onward
  perHour: number;
}

export interface Settings {
  workerName: string;
  employerName: string;
  currency: string;
  rates: Rate[];
  accessCode: string;
}

export const DEFAULT_SETTINGS: Settings = {
  workerName: "",
  employerName: "",
  currency: "EUR",
  rates: [
    { id: "r1", from: "2000-01-01", perHour: 25 },
    { id: "r2", from: "2027-01-01", perHour: 35 },
  ],
  accessCode: "",
};

class AppDB extends Dexie {
  statements!: Table<Statement, string>;
  work!: Table<WorkEntry, string>;
  expenses!: Table<Expense, string>;
  photos!: Table<Photo, string>;
  kv!: Table<{ key: string; value: unknown }, string>;

  constructor() {
    super("hours-and-expenses");
    this.version(1).stores({
      statements: "id, number, status, createdAt",
      work: "id, statementId, date",
      expenses: "id, statementId, date",
      photos: "id",
      kv: "key",
    });
    // v2: invoices can run across months, so open ones are named after their dates.
    this.version(2)
      .stores({})
      .upgrade((tx) =>
        tx
          .table("statements")
          .toCollection()
          .modify((st: Statement) => {
            if (st.status === "open") st.name = "";
          }),
      );
  }
}

export const db = new AppDB();

export const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

export async function getSettings(): Promise<Settings> {
  const row = await db.kv.get("settings");
  return { ...DEFAULT_SETTINGS, ...((row?.value as Partial<Settings>) ?? {}) };
}

export async function saveSettings(s: Settings) {
  await db.kv.put({ key: "settings", value: s });
}

/** There is always exactly one open statement. Creates it if missing. */
export async function ensureOpenStatement(): Promise<Statement> {
  return db.transaction("rw", db.statements, async () => {
    const open = await db.statements.where("status").equals("open").first();
    if (open) return open;
    const last = await db.statements.orderBy("number").last();
    const st: Statement = {
      id: newId(),
      number: (last?.number ?? 0) + 1,
      name: "",
      createdAt: Date.now(),
      status: "open",
      workPaid: false,
      expensesPaid: false,
    };
    await db.statements.add(st);
    return st;
  });
}

/** Ask the browser not to clear our data when the phone is low on space. */
export async function askPersistentStorage() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch {
    /* not supported */
  }
}

/** "3 Dec 2026 – 15 Jan 2027", from the dates of an invoice's hours and receipts. */
export function dateRangeName(dates: string[]): string {
  const ds = dates.filter(Boolean).sort();
  if (!ds.length) return "";
  const f = (s: string, withYear: boolean) => {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, withYear ? { day: "numeric", month: "short", year: "numeric" } : { day: "numeric", month: "short" });
  };
  const a = ds[0], b = ds[ds.length - 1];
  if (a === b) return f(a, true);
  return `${f(a, a.slice(0, 4) !== b.slice(0, 4))} – ${f(b, true)}`;
}

export function invoiceTitle(st: Statement, dates: string[]): string {
  return st.name || dateRangeName(dates) || "New invoice";
}
