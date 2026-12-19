import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type Statement } from "../db";
import { useSettings, useStatementItems } from "../hooks";
import { fmtHours, fmtMoney, isIOS, isStandalone, totals } from "../util";
import type { Go } from "../App";

export function HomeScreen({ statement, go }: { statement: Statement; go: Go }) {
  const settings = useSettings();
  const { work, expenses } = useStatementItems(statement.id);
  const t = totals(work, expenses, settings);
  const owed =
    useLiveQuery(async () => {
      const sent = await db.statements.where("status").equals("sent").toArray();
      return sent.reduce((a, s) => a + (s.workPaid ? 0 : s.workTotal ?? 0) + (s.expensesPaid ? 0 : s.expenseTotal ?? 0), 0);
    }, []) ?? 0;
  const [hideInstall, setHideInstall] = useState(() => localStorage.getItem("hideInstall") === "1");
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div className="screen">
      <div className="home-head">
        <h1>
          {hello}
          {settings.workerName ? `, ${settings.workerName.split(" ")[0]}` : ""}
        </h1>
        <button className="btn btn-round btn-ghost" onClick={() => go("settings")} aria-label="Settings">
          ⚙️
        </button>
      </div>

      {!settings.workerName && (
        <button className="card card-setup" onClick={() => go("settings")}>
          👋 First time? Tap here to enter your name and who you work for.
        </button>
      )}

      {isIOS() && !isStandalone() && !hideInstall && (
        <div className="card card-install">
          <strong>Put this app on your Home Screen</strong>
          <p>
            Tap the Share button <span className="share-icon">⬆︎</span> at the bottom of Safari, then{" "}
            <strong>“Add to Home Screen”</strong>.
          </p>
          <button
            className="btn btn-small"
            onClick={() => {
              localStorage.setItem("hideInstall", "1");
              setHideInstall(true);
            }}
          >
            Done / hide this
          </button>
        </div>
      )}

      <button className="card card-current home-summary" onClick={() => go("statements")}>
        <div className="eyebrow">This statement · {statement.name}</div>
        <div className="split">
          <div>
            <div className="label">Work · {fmtHours(t.hours)}</div>
            <div className="amount">{fmtMoney(t.workTotal, settings.currency)}</div>
          </div>
          <div>
            <div className="label">Receipts · {expenses.length}</div>
            <div className="amount">{fmtMoney(t.expenseTotal, settings.currency)}</div>
          </div>
        </div>
        <div className="grand">
          Total: <strong>{fmtMoney(t.grand, settings.currency)}</strong>
        </div>
      </button>

      <div className="home-actions">
        <button className="btn btn-huge btn-primary" onClick={() => go("hours", "add")}>
          <span className="btn-icon">✍️</span>Add hours
        </button>
        <button className="btn btn-huge" onClick={() => go("hours")}>
          <span className="btn-icon">📒</span>Photo of my notebook
        </button>
        <button className="btn btn-huge btn-accent" onClick={() => go("receipts")}>
          <span className="btn-icon">🧾</span>Add a receipt
        </button>
        <button className="btn btn-huge" onClick={() => go("statements", "finish")} disabled={!work.length && !expenses.length}>
          <span className="btn-icon">🖨️</span>Finish & print
        </button>
      </div>

      {owed > 0 && (
        <button className="card card-waiting" onClick={() => go("totals")}>
          <div className="label">Still owed to you from earlier statements</div>
          <div className="amount">{fmtMoney(owed, settings.currency)}</div>
        </button>
      )}
    </div>
  );
}
