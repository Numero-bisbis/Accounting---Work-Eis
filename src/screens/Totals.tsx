import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type Statement } from "../db";
import { useSettings } from "../hooks";
import { entryAmount, fmtHours, fmtMoney, round2 } from "../util";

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

  return (
    <div className="screen">
      <h1>My totals</h1>

      {view.owed > 0 && (
        <div className="card card-waiting owed">
          <div className="label">Still owed to you (handed in, not paid yet)</div>
          <div className="amount big">{money(view.owed)}</div>
        </div>
      )}

      <div className="year-nav">
        <button className="btn btn-round" disabled={year <= minYear} onClick={() => setYear(year - 1)} aria-label="Previous year">
          ‹
        </button>
        <span className="year">{year}</span>
        <button className="btn btn-round" disabled={year >= maxYear} onClick={() => setYear(year + 1)} aria-label="Next year">
          ›
        </button>
      </div>

      <div className="two-col">
        <div className="card">
          <div className="label">Earned from work</div>
          <div className="amount big">{money(sum(view.work))}</div>
          <div className="hint">{fmtHours(view.hours)} worked</div>
          <Breakdown b={view.work} money={money} paidWord="Paid" />
        </div>
        <div className="card">
          <div className="label">Receipts to be refunded</div>
          <div className="amount big">{money(sum(view.exp))}</div>
          <Breakdown b={view.exp} money={money} paidWord="Refunded" />
        </div>
      </div>

      <h2 className="section">Month by month</h2>
      <table className="table months">
        <thead>
          <tr>
            <th>Month</th>
            <th className="num">Hours</th>
            <th className="num">Work</th>
            <th className="num">Receipts</th>
          </tr>
        </thead>
        <tbody>
          {view.months.map((m, i) =>
            m.hours === 0 && m.expenses === 0 ? null : (
              <tr key={i}>
                <td>{new Date(year, i, 1).toLocaleDateString(undefined, { month: "long" })}</td>
                <td className="num">{fmtHours(m.hours)}</td>
                <td className="num">{money(m.work)}</td>
                <td className="num">{money(m.expenses)}</td>
              </tr>
            ),
          )}
        </tbody>
      </table>
      {view.months.every((m) => m.hours === 0 && m.expenses === 0) && <p className="empty">Nothing in {year}.</p>}
    </div>
  );
}

function Breakdown({ b, money, paidWord }: { b: Bucket; money: (n: number) => string; paidWord: string }) {
  return (
    <ul className="breakdown">
      <li>
        <span className="dot dot-paid" />
        {paidWord}: <strong>{money(b.paid)}</strong>
      </li>
      <li>
        <span className="dot dot-wait" />
        Handed in, waiting: <strong>{money(b.waiting)}</strong>
      </li>
      <li>
        <span className="dot dot-open" />
        Not handed in yet: <strong>{money(b.notYet)}</strong>
      </li>
    </ul>
  );
}
