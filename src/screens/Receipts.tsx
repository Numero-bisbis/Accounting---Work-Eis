import { useEffect, useState } from "react";
import { db, newId, type Expense, type Settings, type Statement } from "../db";
import { useBlobURL, useSettings, useStatementItems } from "../hooks";
import { scanErrorText, scanReceipt, ScanError, storePhoto, type ReceiptRead } from "../photos";
import { byDate, fmtDate, fmtMoney, parseAmount, todayISO, totals } from "../util";
import { Confirm, Modal, PhotoButton, PhotoThumb, PhotoViewer, Spinner, useToast } from "../components/ui";

export function ReceiptsScreen({ statement, action }: { statement: Statement; action?: string }) {
  const settings = useSettings();
  const { expenses } = useStatementItems(statement.id);
  const [queue, setQueue] = useState<File[]>([]);
  const [editing, setEditing] = useState<Expense | "new" | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const toast = useToast();
  const locked = statement.status !== "open";

  useEffect(() => {
    if (action === "manual") setEditing("new");
  }, [action]);

  const sorted = [...expenses].sort(byDate);
  const t = totals([], expenses, settings);

  return (
    <div className="screen">
      <h1>Receipts</h1>
      <p className="sub">Money you paid and need back · {statement.name}</p>

      {!locked && (
        <div className="action-grid">
          <PhotoButton
            label="Photo of a receipt"
            icon="📷"
            multiple
            className="btn btn-big btn-primary"
            onFiles={(f) => setQueue((q) => [...q, ...f])}
          />
          <button className="btn btn-big" onClick={() => setEditing("new")}>
            <span className="btn-icon">✍️</span>Type in a receipt
          </button>
        </div>
      )}

      <div className="total-bar">
        <span>
          {expenses.length} receipt{expenses.length === 1 ? "" : "s"}
        </span>
        <strong>{fmtMoney(t.expenseTotal, settings.currency)}</strong>
      </div>

      {sorted.length === 0 ? (
        <p className="empty">No receipts yet. Tap “Photo of a receipt” and take a picture of it.</p>
      ) : (
        <ul className="list">
          {sorted.map((e, i) => (
            <li key={e.id} className="row receipt-row">
              <PhotoThumb photoId={e.photoId} alt={`Receipt ${i + 1}`} onClick={() => e.photoId && setViewing(e.photoId)} />
              <button className="row-btn" onClick={() => !locked && setEditing(e)} disabled={locked}>
                <div className="row-main">
                  <div className="row-title">
                    #{i + 1} {e.merchant || "Receipt"}
                  </div>
                  <div className="row-desc">
                    {fmtDate(e.date)}
                    {e.note ? ` · ${e.note}` : ""}
                  </div>
                </div>
                <div className="row-side">
                  <div className="row-amount big">{fmtMoney(e.amount, settings.currency)}</div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      {queue.length > 0 && (
        <ReceiptScan
          key={queue.length + queue[0].name + queue[0].lastModified}
          file={queue[0]}
          remaining={queue.length - 1}
          statementId={statement.id}
          settings={settings}
          onDone={(saved) => {
            if (saved) toast.show("Receipt saved ✓");
            setQueue((q) => q.slice(1));
          }}
        />
      )}
      {editing && (
        <ExpenseForm
          expense={editing === "new" ? undefined : editing}
          statementId={statement.id}
          settings={settings}
          onClose={() => setEditing(null)}
          onSaved={toast.show}
        />
      )}
      {viewing && <PhotoViewer photoId={viewing} onClose={() => setViewing(null)} />}
      {toast.node}
    </div>
  );
}

function ReceiptScan({
  file,
  remaining,
  statementId,
  settings,
  onDone,
}: {
  file: File;
  remaining: number;
  statementId: string;
  settings: Settings;
  onDone: (saved: boolean) => void;
}) {
  const [photoId, setPhotoId] = useState<string>();
  const [blob, setBlob] = useState<Blob>();
  const [read, setRead] = useState<ReceiptRead | null>(null);
  const [problem, setProblem] = useState("");
  const [loading, setLoading] = useState(true);
  const url = useBlobURL(blob);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const photo = await storePhoto(file, "receipt");
        if (cancelled) return;
        setPhotoId(photo.id);
        setBlob(photo.blob);
        try {
          const r = await scanReceipt(photo.blob, settings.accessCode);
          if (!cancelled) setRead(r);
        } catch (err) {
          const code = err instanceof ScanError ? err.code : "unreadable";
          if (!cancelled) setProblem(scanErrorText[code] ?? scanErrorText.unreadable);
        }
      } catch {
        if (!cancelled) setProblem("This photo couldn't be opened. Please try another one.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [file, settings.accessCode]);

  async function cancel() {
    if (photoId) await db.photos.delete(photoId);
    onDone(false);
  }

  if (loading) {
    return (
      <Modal title="Reading the receipt" onClose={cancel}>
        {url && <img className="receipt-preview" src={url} alt="Receipt" />}
        <Spinner text="Reading the amount… a few seconds." />
      </Modal>
    );
  }

  return (
    <ExpenseForm
      statementId={statementId}
      settings={settings}
      photoId={photoId}
      previewUrl={url}
      initial={read ?? undefined}
      problem={problem}
      title={remaining > 0 ? `Check this receipt (${remaining} more after)` : "Check this receipt"}
      onClose={cancel}
      onSaved={() => onDone(true)}
    />
  );
}

function ExpenseForm({
  expense,
  statementId,
  settings,
  photoId,
  previewUrl,
  initial,
  problem,
  title,
  onClose,
  onSaved,
}: {
  expense?: Expense;
  statementId: string;
  settings: Settings;
  photoId?: string;
  previewUrl?: string;
  initial?: ReceiptRead;
  problem?: string;
  title?: string;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const [amount, setAmount] = useState(
    expense ? String(expense.amount) : initial && initial.total > 0 ? initial.total.toFixed(2) : "",
  );
  const [merchant, setMerchant] = useState(expense?.merchant ?? initial?.merchant ?? "");
  const [date, setDate] = useState(expense?.date ?? (initial?.date || todayISO()));
  const [note, setNote] = useState(expense?.note ?? initial?.note ?? "");
  const [error, setError] = useState("");
  const [askDelete, setAskDelete] = useState(false);
  const [viewing, setViewing] = useState(false);

  const foreign = initial && initial.currency && initial.currency !== settings.currency;

  async function save() {
    const a = parseAmount(amount);
    if (!(a > 0)) return setError("Please enter the amount (for example 12.50).");
    if (!date) return setError("Please choose the date.");
    const data = { amount: Math.round(a * 100) / 100, merchant: merchant.trim(), date, note: note.trim() };
    if (expense) await db.expenses.update(expense.id, data);
    else await db.expenses.add({ id: newId(), statementId, photoId, createdAt: Date.now(), ...data });
    onSaved("Saved ✓");
    if (!photoId) onClose(); // scanned receipts are closed by the scan queue
  }

  return (
    <Modal
      title={title ?? (expense ? "Change receipt" : "Add a receipt")}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={save}>
            Save
          </button>
        </>
      }
    >
      {previewUrl && <img className="receipt-preview" src={previewUrl} alt="Receipt" />}
      {expense?.photoId && (
        <button className="btn btn-small" onClick={() => setViewing(true)}>
          See the photo
        </button>
      )}
      {problem && <p className="error">{problem}</p>}
      {initial?.unsure && <p className="warn">Please check the amount. The photo was hard to read.</p>}
      {foreign && <p className="warn">This receipt seems to be in {initial!.currency}. Please check the amount.</p>}
      <label className="field">
        <span>Amount paid</span>
        <div className="amount-wrap">
          <input
            className="input input-amount"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
          />
          <span className="unit">{settings.currency === "EUR" ? "€" : settings.currency}</span>
        </div>
      </label>
      <label className="field">
        <span>Shop / business</span>
        <input className="input" value={merchant} onChange={(e) => setMerchant(e.target.value)} placeholder="e.g. Carrefour" />
      </label>
      <label className="field">
        <span>Date</span>
        <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label className="field">
        <span>What was it for? (optional)</span>
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. groceries" />
      </label>
      {error && <p className="error">{error}</p>}
      {expense && (
        <button className="btn btn-danger-ghost" onClick={() => setAskDelete(true)}>
          Delete this receipt
        </button>
      )}
      {askDelete && expense && (
        <Confirm
          title="Delete?"
          message={`Delete the receipt of ${fmtMoney(expense.amount, settings.currency)}?`}
          yes="Delete"
          danger
          onNo={() => setAskDelete(false)}
          onYes={async () => {
            await db.expenses.delete(expense.id);
            if (expense.photoId) await db.photos.delete(expense.photoId);
            onSaved("Deleted");
            onClose();
          }}
        />
      )}
      {viewing && expense?.photoId && <PhotoViewer photoId={expense.photoId} onClose={() => setViewing(false)} />}
    </Modal>
  );
}
