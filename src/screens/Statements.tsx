import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, ensureOpenStatement, type Settings, type Statement } from "../db";
import { useSettings, useStatementItems } from "../hooks";
import { downloadBlob, openBlob, shareOrDownload } from "../share";
import { byDate, entryAmount, entryRate, fmtDate, fmtHours, fmtMoney, totals } from "../util";
import { Confirm, Modal, Spinner, useToast } from "../components/ui";

export function StatementsScreen({ statement, action }: { statement: Statement; action?: string }) {
  const settings = useSettings();
  const past = useLiveQuery(() => db.statements.where("status").equals("sent").reverse().sortBy("number"), []) ?? [];
  const [finishing, setFinishing] = useState(action === "finish");
  const [ready, setReady] = useState<Statement | null>(null);
  const [details, setDetails] = useState<Statement | null>(null);
  const toast = useToast();

  return (
    <div className="screen">
      <h1>Statements</h1>
      <p className="sub">What you hand in, and whether it has been paid</p>

      <CurrentCard statement={statement} settings={settings} onFinish={() => setFinishing(true)} />

      <h2 className="section">Handed in</h2>
      {past.length === 0 && <p className="empty">Nothing handed in yet.</p>}
      <ul className="cards">
        {past.map((st) => (
          <PastCard key={st.id} st={st} settings={settings} onOpen={() => setDetails(st)} onToast={toast.show} />
        ))}
      </ul>

      {finishing && (
        <FinishFlow
          statement={statement}
          settings={settings}
          onClose={() => setFinishing(false)}
          onDone={(st) => {
            setFinishing(false);
            setReady(st);
          }}
        />
      )}
      {ready && <PrintReady statement={ready} settings={settings} onClose={() => setReady(null)} />}
      {details && (
        <StatementDetails
          st={details}
          settings={settings}
          onClose={() => setDetails(null)}
          onPrint={() => {
            setReady(details);
            setDetails(null);
          }}
          onToast={toast.show}
        />
      )}
      {toast.node}
    </div>
  );
}

function CurrentCard({ statement, settings, onFinish }: { statement: Statement; settings: Settings; onFinish: () => void }) {
  const { work, expenses } = useStatementItems(statement.id);
  const t = totals(work, expenses, settings);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(statement.name);
  const empty = work.length === 0 && expenses.length === 0;

  return (
    <div className="card card-current">
      <div className="card-head">
        <div>
          <div className="eyebrow">Being filled in now · No. {statement.number}</div>
          {renaming ? (
            <div className="rename">
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
              <button
                className="btn btn-small btn-primary"
                onClick={async () => {
                  await db.statements.update(statement.id, { name: name.trim() || statement.name });
                  setRenaming(false);
                }}
              >
                OK
              </button>
            </div>
          ) : (
            <h3 onClick={() => setRenaming(true)}>
              {statement.name} <span className="edit-pen">✎</span>
            </h3>
          )}
        </div>
      </div>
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
        Total to ask for: <strong>{fmtMoney(t.grand, settings.currency)}</strong>
      </div>
      <button className="btn btn-big btn-primary" disabled={empty} onClick={onFinish}>
        <span className="btn-icon">🖨️</span>Finish & print
      </button>
      {empty && <p className="hint">Add hours or receipts first.</p>}
    </div>
  );
}

function PaidToggle({ on, label, onLabel, onClick }: { on: boolean; label: string; onLabel: string; onClick: () => void }) {
  return (
    <button className={`paid ${on ? "paid-on" : ""}`} onClick={onClick} aria-pressed={on}>
      <span className="paid-box">{on ? "✓" : ""}</span>
      {on ? onLabel : label}
    </button>
  );
}

function PastCard({
  st,
  settings,
  onOpen,
  onToast,
}: {
  st: Statement;
  settings: Settings;
  onOpen: () => void;
  onToast: (s: string) => void;
}) {
  const allPaid = st.workPaid && st.expensesPaid;
  return (
    <li className={`card ${allPaid ? "card-paid" : "card-waiting"}`}>
      <button className="card-head card-open" onClick={onOpen}>
        <div>
          <div className="eyebrow">
            No. {st.number} · handed in {st.sentAt ? new Date(st.sentAt).toLocaleDateString() : ""}
          </div>
          <h3>{st.name}</h3>
        </div>
        <span className={`badge ${allPaid ? "badge-paid" : "badge-wait"}`}>{allPaid ? "Paid" : "Waiting"}</span>
      </button>
      <div className="paid-rows">
        <div className="paid-row">
          <div>
            <div className="label">Work · {fmtHours(st.hoursTotal ?? 0)}</div>
            <div className="amount">{fmtMoney(st.workTotal ?? 0, settings.currency)}</div>
          </div>
          <PaidToggle
            on={st.workPaid}
            label="Not paid yet"
            onLabel="Paid"
            onClick={async () => {
              await db.statements.update(st.id, { workPaid: !st.workPaid, workPaidAt: !st.workPaid ? Date.now() : undefined });
              onToast(!st.workPaid ? "Marked as paid ✓" : "Marked as not paid");
            }}
          />
        </div>
        <div className="paid-row">
          <div>
            <div className="label">Receipts</div>
            <div className="amount">{fmtMoney(st.expenseTotal ?? 0, settings.currency)}</div>
          </div>
          <PaidToggle
            on={st.expensesPaid}
            label="Not refunded yet"
            onLabel="Refunded"
            onClick={async () => {
              await db.statements.update(st.id, {
                expensesPaid: !st.expensesPaid,
                expensesPaidAt: !st.expensesPaid ? Date.now() : undefined,
              });
              onToast(!st.expensesPaid ? "Marked as refunded ✓" : "Marked as not refunded");
            }}
          />
        </div>
      </div>
    </li>
  );
}

/** Freezes the current statement, starts a new one, and builds the PDF. */
function FinishFlow({
  statement,
  settings,
  onClose,
  onDone,
}: {
  statement: Statement;
  settings: Settings;
  onClose: () => void;
  onDone: (st: Statement) => void;
}) {
  const { work, expenses } = useStatementItems(statement.id);
  const t = totals(work, expenses, settings);
  const [busy, setBusy] = useState(false);

  async function finish() {
    setBusy(true);
    await db.transaction("rw", [db.statements, db.work, db.expenses], async () => {
      const w = await db.work.where("statementId").equals(statement.id).toArray();
      const e = await db.expenses.where("statementId").equals(statement.id).toArray();
      for (const entry of w) await db.work.update(entry.id, { rate: entryRate(entry, settings) });
      const tt = totals(w, e, settings);
      await db.statements.update(statement.id, {
        status: "sent",
        sentAt: Date.now(),
        hoursTotal: tt.hours,
        workTotal: tt.workTotal,
        expenseTotal: tt.expenseTotal,
      });
      await ensureOpenStatement(); // start the next one in the same step
    });
    onDone((await db.statements.get(statement.id))!);
  }

  if (busy) {
    return (
      <Modal title="Finishing" onClose={() => {}}>
        <Spinner text="Preparing your statement…" />
      </Modal>
    );
  }
  return (
    <Confirm
      title="Finish this statement?"
      message={
        <>
          <p>
            <strong>{statement.name}</strong>
          </p>
          <p>
            Work: {fmtHours(t.hours)} = <strong>{fmtMoney(t.workTotal, settings.currency)}</strong>
            <br />
            Receipts: {expenses.length} = <strong>{fmtMoney(t.expenseTotal, settings.currency)}</strong>
            <br />
            Total: <strong>{fmtMoney(t.grand, settings.currency)}</strong>
          </p>
          <p>It will be ready to print, and a new empty statement will start for your next hours.</p>
        </>
      }
      yes="Yes, finish"
      onYes={finish}
      onNo={onClose}
    />
  );
}

function PrintReady({ statement, settings, onClose }: { statement: Statement; settings: Settings; onClose: () => void }) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState("");
  const name = `Statement-${statement.number}-${statement.name.replace(/[^\p{L}\p{N}]+/gu, "-")}.pdf`;

  useEffect(() => {
    (async () => {
      try {
        const { buildStatementPdf, loadStatementData } = await import("../pdf");
        const { statement: st, work, expenses } = await loadStatementData(statement.id);
        setBlob(await buildStatementPdf(st, work, expenses, settings));
      } catch (e) {
        console.error(e);
        setError("Sorry, something went wrong making the PDF. Please try again.");
      }
    })();
  }, [statement.id, settings]);

  return (
    <Modal title="Your statement is ready" onClose={onClose}>
      {!blob && !error && <Spinner text="Making the PDF…" />}
      {error && <p className="error">{error}</p>}
      {blob && (
        <div className="stack">
          <p>
            Tap <strong>Print or email</strong>, then choose <em>Print</em> to print it, or <em>Mail</em> to send it to
            yourself.
          </p>
          <button className="btn btn-big btn-primary" onClick={() => shareOrDownload(blob, name)}>
            <span className="btn-icon">🖨️</span>Print or email
          </button>
          <button className="btn btn-big" onClick={() => openBlob(blob)}>
            <span className="btn-icon">👀</span>Look at it
          </button>
          <button className="btn" onClick={() => downloadBlob(blob, name)}>
            Save the file
          </button>
        </div>
      )}
    </Modal>
  );
}

function StatementDetails({
  st,
  settings,
  onClose,
  onPrint,
  onToast,
}: {
  st: Statement;
  settings: Settings;
  onClose: () => void;
  onPrint: () => void;
  onToast: (s: string) => void;
}) {
  const { work, expenses } = useStatementItems(st.id);
  const [askReopen, setAskReopen] = useState(false);
  const [blocked, setBlocked] = useState(false);

  async function reopen() {
    const open = await db.statements.where("status").equals("open").first();
    if (open) {
      const n = (await db.work.where("statementId").equals(open.id).count()) + (await db.expenses.where("statementId").equals(open.id).count());
      if (n > 0) {
        setAskReopen(false);
        setBlocked(true);
        return;
      }
      await db.statements.delete(open.id);
    }
    await db.statements.update(st.id, { status: "open" });
    onToast("You can now change it");
    onClose();
  }

  return (
    <Modal
      title={`No. ${st.number} · ${st.name}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={() => setAskReopen(true)}>
            Fix a mistake
          </button>
          <button className="btn btn-primary" onClick={onPrint}>
            🖨️ Print again
          </button>
        </>
      }
    >
      <h3 className="section">Hours</h3>
      <table className="table">
        <tbody>
          {[...work].sort(byDate).map((w) => (
            <tr key={w.id}>
              <td>{fmtDate(w.date)}</td>
              <td>{w.description}</td>
              <td className="num">{fmtHours(w.hours)}</td>
              <td className="num">{fmtMoney(entryAmount(w, settings), settings.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 className="section">Receipts</h3>
      <table className="table">
        <tbody>
          {[...expenses].sort(byDate).map((e) => (
            <tr key={e.id}>
              <td>{fmtDate(e.date)}</td>
              <td>{e.merchant}</td>
              <td className="num">{fmtMoney(e.amount, settings.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {askReopen && (
        <Confirm
          title="Fix a mistake?"
          message="This statement will become the one you are filling in again, so you can change it and print it again."
          yes="Yes, change it"
          onYes={reopen}
          onNo={() => setAskReopen(false)}
        />
      )}
      {blocked && (
        <Confirm
          title="Not possible right now"
          message="You have already started adding things to the new statement. Finish that one first, or ask your helper."
          yes="OK"
          onYes={() => setBlocked(false)}
          onNo={() => setBlocked(false)}
        />
      )}
    </Modal>
  );
}
