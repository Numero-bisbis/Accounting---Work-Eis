import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type Statement } from "../db";
import { useSettings } from "../hooks";
import { entryAmount, fmtHours, fmtMoney, round2 } from "../util";
import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import { NavBar, Row, Section } from "../components/ui";

type Bucket = { paid: number; waiting: number; notYet: number };
const empty = (): Bucket => ({ paid: 0, waiting: 0, notYet: 0 });
const sum = (b: Bucket) => round2(b.paid + b.waiting + b.notYet);

export function TotalsScreen() {
  const settings = useSettings();
  const data = useLiveQuery(async () => {
    const [statements, work, expenses] = await Promise.all([db.statements.toArray(), db.work.toArray(), db.expenses.toArray()]);
    return { statements, work, expenses };
  }, []);
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);

  const view = useMemo(() => {
    if (!data) return null;
    const stById = new Map<string, Statement>(data.statements.map((s) => [s.id, s]));
    const state = (stId: string, paidKey: "workPaid" | "expensesPaid"): keyof Bucket => {
      const st = stById.get(stId);
      if (!st || st.status === "open") return "notYet";
      return st[paidKey] ? "paid" : "waiting";
    };
    const months = Array.from({ length: 12 }, () => ({ hours: 0, work: 0, expenses: 0 }));
    const work = empty();
    const exp = empty();
    let hours = 0;
    const years = new Set<number>([thisYear]);
    for (const w of data.work) {
      const y = Number(w.date.slice(0, 4));
      years.add(y);
      if (y !== year) continue;
      const amt = entryAmount(w, settings);
      const m = Number(w.date.slice(5, 7)) - 1;
      months[m].hours += w.hours;
      months[m].work += amt;
      hours += w.hours;
      work[state(w.statementId, "workPaid")] += amt;
    }
    for (const e of data.expenses) {
      const y = Number(e.date.slice(0, 4));
      years.add(y);
      if (y !== year) continue;
      const m = Number(e.date.slice(5, 7)) - 1;
      months[m].expenses += e.amount;
      exp[state(e.statementId, "expensesPaid")] += e.amount;
    }
    const owed = data.statements
      .filter((s) => s.status === "sent")
      .reduce((a, s) => a + (s.workPaid ? 0 : s.workTotal ?? 0) + (s.expensesPaid ? 0 : s.expenseTotal ?? 0), 0);
    return { months, work, exp, hours, years: [...years].sort(), owed: round2(owed) };
  }, [data, year, settings, thisYear]);

  if (!view) return <div className="screen" />;
  const money = (n: number) => fmtMoney(n, settings.currency);
  const minYear = view.years[0];
  const maxYear = Math.max(view.years[view.years.length - 1], thisYear);
  const active = view.months.map((m, i) => ({ ...m, i })).filter((m) => m.hours > 0 || m.expenses > 0).reverse();

  return (
    <div className="screen">
      <NavBar title="Totals" />

      {view.owed > 0 && (
        <div className="card owed-card">
          <div className="stat-label">Still owed to you</div>
          <div className="owed-value">{money(view.owed)}</div>
          <div className="hint">Invoices handed in and not paid yet</div>
        </div>
      )}

      <div className="year-nav">
        <button className="glass-btn" disabled={year <= minYear} onClick={() => setYear(year - 1)} aria-label="Previous year">
          <CaretLeft size={22} weight="bold" />
        </button>
        <span className="year">{year}</span>
        <button className="glass-btn" disabled={year >= maxYear} onClick={() => setYear(year + 1)} aria-label="Next year">
          <CaretRight size={22} weight="bold" />
        </button>
      </div>

      <div className="two-col">
        <div className="card big-stat">
          <div className="stat-label">Earned from work</div>
          <div className="stat-value big">{money(sum(view.work))}</div>
          <div className="hint">{fmtHours(view.hours)} worked</div>
          <Breakdown b={view.work} money={money} paidWord="Paid" />
        </div>
        <div className="card big-stat">
          <div className="stat-label">Receipts</div>
          <div className="stat-value big">{money(sum(view.exp))}</div>
          <div className="hint">&nbsp;</div>
          <Breakdown b={view.exp} money={money} paidWord="Refunded" />
        </div>
      </div>

      {active.length ? (
        <Section header="Month by month">
          {active.map((m) => (
            <Row
              key={m.i}
              title={new Date(year, m.i, 1).toLocaleDateString(undefined, { month: "long" })}
              subtitle={`${fmtHours(m.hours)} · receipts ${money(m.expenses)}`}
              detail={<strong>{money(m.work)}</strong>}
            />
          ))}
        </Section>
      ) : (
        <p className="hint center">Nothing in {year}.</p>
      )}
    </div>
  );
}

function Breakdown({ b, money, paidWord }: { b: Bucket; money: (n: number) => string; paidWord: string }) {
  return (
    <ul className="breakdown">
      <li>
        <span className="dot" style={{ background: "var(--p-sys-green)" }} />
        {paidWord}: <strong>{money(b.paid)}</strong>
      </li>
      <li>
        <span className="dot" style={{ background: "var(--p-sys-orange)" }} />
        Waiting: <strong>{money(b.waiting)}</strong>
      </li>
      <li>
        <span className="dot" style={{ background: "var(--p-sys-gray, #8e8e93)" }} />
        Not invoiced yet: <strong>{money(b.notYet)}</strong>
      </li>
    </ul>
  );
}
