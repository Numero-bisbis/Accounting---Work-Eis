import { useEffect, useState } from "react";
import { Camera, NotePencil, Receipt, Trash, WarningCircle } from "@phosphor-icons/react";
import { db, invoiceTitle, newId, type Expense, type Settings, type Statement } from "../db";
import { useBlobURL, useSettings, useStatementItems } from "../hooks";
import { scanErrorText, scanReceipts, ScanError, storePhoto, type ReceiptRead } from "../photos";
import { byDate, fmtDate, fmtMoney, parseAmount, round2, todayISO, totals } from "../util";
import { Alert, EmptyState, FieldRow, NavBar, PhotoThumb, PhotoViewer, Row, Section, Sheet, Spinner, Switch, cleanDate, showLine, useToast, usePhotoPicker } from "../components/ui";

export function ReceiptsScreen({ statement, action, files }: { statement: Statement; action?: string; files?: File[] }) {
  const settings = useSettings();
  const { expenses } = useStatementItems(statement.id);
  const [queue, setQueue] = useState<File[]>(action === "scan" && files?.length ? files : []);
  const [editing, setEditing] = useState<Expense | "new" | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const toast = useToast();
  const picker = usePhotoPicker((f) => setQueue((q) => [...q, ...f]));

  const sorted = [...expenses].sort(byDate);
  const number = new Map(sorted.map((e, i) => [e.id, i + 1]));
  const t = totals([], expenses, settings);
  const money = (n: number) => fmtMoney(n, settings.currency);

  return (
    <div className="screen">
      <NavBar title="Receipts" subtitle={`Money you paid and need back · ${invoiceTitle(statement, expenses.map((e) => e.date))}`} />

      <div className="button-pair">
        <button className="p-button p-button-touch p-button-touch-large p-button-primary orange" onClick={picker.open}>
          <Camera size={22} weight="bold" /> Take a photo
        </button>
        <button className="p-button p-button-touch p-button-touch-large p-button-secondary" onClick={() => setEditing("new")}>
          <NotePencil size={22} weight="bold" /> Type it in
        </button>
      </div>
      <p className="hint center">Several receipts in one photo is fine: lay them side by side.</p>
      {picker.input}

      <div className="stat-card card">
        <div>
          <div className="stat-label">Receipts</div>
          <div className="stat-value">{expenses.length}</div>
        </div>
        <div>
          <div className="stat-label">To be refunded</div>
          <div className="stat-value">{money(t.expenseTotal)}</div>
        </div>
      </div>

      {sorted.length === 0 ? (
        <EmptyState icon={<Receipt size={44} />} title="No receipts yet" message="Tap “Take a photo” and photograph your receipts." />
      ) : (
        <Section header="In this invoice">
          {[...sorted].reverse().map((e) => (
            <li key={e.id} className="p-list-row receipt-row" role="button" tabIndex={0} onClick={() => setEditing(e)}>
              <PhotoThumb photoId={e.photoId} alt={`Receipt ${number.get(e.id)}`} onClick={() => e.photoId && setViewing(e.photoId)} />
              <span className="p-list-label">
                <span className="p-list-title">{e.merchant || "Receipt"}</span>
                <span className="p-list-subtitle">
                  No. {number.get(e.id)} · {fmtDate(e.date)}
                  {e.note ? ` · ${e.note}` : ""}
                </span>
              </span>
              <span className="p-list-detail amount-detail">{money(e.amount)}</span>
              <span className="p-list-chevron chev" aria-hidden>
                ›
              </span>
            </li>
          ))}
        </Section>
      )}

      {queue.length > 0 && (
        <ReceiptScan
          key={queue.length + queue[0].name + queue[0].lastModified}
          file={queue[0]}
          remaining={queue.length - 1}
          statementId={statement.id}
          settings={settings}
          onDone={(n) => {
            if (n) toast.show(n === 1 ? "Receipt added" : `${n} receipts added`);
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

interface Found extends ReceiptRead {
  key: string;
  keep: boolean;
  amountText: string;
}

const blank = (): Found => ({ key: newId(), keep: true, merchant: "", date: todayISO(), total: 0, currency: "", unsure: false, note: "", amountText: "" });

/** Reads one photo (which may hold several receipts) and lets her check each one. */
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
  onDone: (added: number) => void;
}) {
  const [photoId, setPhotoId] = useState<string>();
  const [blob, setBlob] = useState<Blob>();
  const [found, setFound] = useState<Found[] | null>(null);
  const [problem, setProblem] = useState("");
  const [viewing, setViewing] = useState(false);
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
          const r = await scanReceipts(photo.blob, settings.accessCode);
          if (cancelled) return;
          if (!r.receipts.length) {
            setProblem(r.note || "No receipt was found in this photo. You can type it in below.");
            setFound([blank()]);
          } else {
            setFound(
              r.receipts.map((x) => ({
                ...x,
                key: newId(),
                keep: true,
                date: cleanDate(x.date) || todayISO(),
                amountText: x.total > 0 ? x.total.toFixed(2) : "",
              })),
            );
          }
        } catch (err) {
          const code = err instanceof ScanError ? err.code : "unreadable";
          if (!cancelled) {
            setProblem(scanErrorText[code] ?? scanErrorText.unreadable);
            setFound([blank()]);
          }
        }
      } catch {
        if (!cancelled) {
          setProblem("This photo couldn't be opened. Please try another one.");
          setFound([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [file, settings.accessCode]);

  async function cancel() {
    if (photoId) await db.photos.delete(photoId);
    onDone(0);
  }

  const update = (key: string, patch: Partial<Found>) => setFound((fs) => fs!.map((f) => (f.key === key ? { ...f, ...patch } : f)));
  const kept = (found ?? []).filter((f) => f.keep);
  const receiptProblem = (f: Found) =>
    !(parseAmount(f.amountText) > 0) ? "Type the amount, or switch this receipt off." : !f.date ? "Add the date, or switch this receipt off." : "";
  const blocked = kept.filter((f) => receiptProblem(f));
  const sum = round2(kept.reduce((a, f) => a + (parseAmount(f.amountText) || 0), 0));

  async function save() {
    if (blocked.length) {
      showLine(`receipt-${blocked[0].key}`);
      return;
    }
    const now = Date.now();
    await db.expenses.bulkAdd(
      kept.map((f, i) => ({
        id: newId(),
        statementId,
        photoId,
        createdAt: now + i,
        date: f.date,
        merchant: f.merchant.trim(),
        note: f.note.trim(),
        amount: round2(parseAmount(f.amountText)),
      })),
    );
    if (!kept.length && photoId) await db.photos.delete(photoId);
    onDone(kept.length);
  }

  const more = remaining > 0 ? ` (${remaining} more photo${remaining === 1 ? "" : "s"} after)` : "";

  if (!found) {
    return (
      <Sheet title="Reading receipts" onClose={cancel}>
        {url && <img className="receipt-preview" src={url} alt="Receipt photo" />}
        <Spinner text="Reading the amounts…" />
      </Sheet>
    );
  }

  return (
    <Sheet title="Check receipts" onClose={cancel} action={save} actionLabel={`Add ${kept.length}`} actionDisabled={kept.length === 0}>
      {url && <img className="receipt-preview" src={url} alt="Receipt photo" onClick={() => setViewing(true)} />}
      {problem && <p className="error">{problem}</p>}
      {blocked.length > 0 && found.length > 1 && (
        <button className="error error-btn" onClick={() => showLine(`receipt-${blocked[0].key}`)}>
          {blocked.length === 1 ? "1 receipt needs" : `${blocked.length} receipts need`} an amount before you can add them. Tap to see {blocked.length === 1 ? "it" : "the first one"}.
        </button>
      )}
      {found.length > 1 && (
        <p className="hint center">
          {found.length} receipts found in this photo{more}. Total: <strong>{fmtMoney(sum, settings.currency)}</strong>
        </p>
      )}
      {found.length === 1 && more && <p className="hint center">{more.trim()}</p>}
      {found.map((f, i) => {
        const foreign = f.currency && f.currency !== settings.currency;
        return (
          <Section
            key={f.key}
            id={`receipt-${f.key}`}
            header={found.length > 1 ? `Receipt ${i + 1}` : undefined}
            className={`${f.keep && receiptProblem(f) ? "bad" : f.unsure ? "unsure" : ""} ${f.keep ? "" : "off"}`}
            footer={
              f.keep && receiptProblem(f) && found.length > 1 ? (
                <span className="bad-text">{receiptProblem(f)}</span>
              ) : f.unsure ? (
                <span className="warn-text">
                  <WarningCircle size={16} weight="fill" className="inline-icon" /> Please check the amount: it was hard to read.
                </span>
              ) : foreign ? (
                <span className="warn-text">This receipt seems to be in {f.currency}. Please check the amount.</span>
              ) : undefined
            }
          >
            {found.length > 1 && (
              <li className="p-list-row">
                <span className="p-list-label">
                  <span className="p-list-title">{f.keep ? "Add this receipt" : "Left out"}</span>
                </span>
                <span className="push-right">
                  <Switch checked={f.keep} onChange={(v) => update(f.key, { keep: v })} label="Keep this receipt" />
                </span>
              </li>
            )}
            <FieldRow label="Amount">
              <span className="amount-input">
                <input className="plain-input big-num" inputMode="decimal" value={f.amountText} onChange={(e) => update(f.key, { amountText: e.target.value })} placeholder="0.00" />
                <span className="unit">{settings.currency === "EUR" ? "€" : settings.currency}</span>
              </span>
            </FieldRow>
            <FieldRow label="Shop">
              <input className="plain-input" value={f.merchant} onChange={(e) => update(f.key, { merchant: e.target.value })} placeholder="e.g. Carrefour" />
            </FieldRow>
            <FieldRow label="Date">
              <input className="plain-input" type="date" value={f.date} onChange={(e) => update(f.key, { date: e.target.value })} />
            </FieldRow>
            <FieldRow label="For">
              <input className="plain-input" value={f.note} onChange={(e) => update(f.key, { note: e.target.value })} placeholder="e.g. groceries (optional)" />
            </FieldRow>
          </Section>
        );
      })}
      <button className="p-button p-button-touch p-button-default wide" onClick={() => setFound((fs) => [...(fs ?? []), blank()])}>
        + Another receipt from this photo
      </button>
      {viewing && photoId && <PhotoViewer photoId={photoId} onClose={() => setViewing(false)} />}
    </Sheet>
  );
}

function ExpenseForm({
  expense,
  statementId,
  settings,
  onClose,
  onSaved,
}: {
  expense?: Expense;
  statementId: string;
  settings: Settings;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const [amount, setAmount] = useState(expense ? expense.amount.toFixed(2) : "");
  const [merchant, setMerchant] = useState(expense?.merchant ?? "");
  const [date, setDate] = useState(expense?.date ?? todayISO());
  const [note, setNote] = useState(expense?.note ?? "");
  const [error, setError] = useState("");
  const [askDelete, setAskDelete] = useState(false);
  const [viewing, setViewing] = useState(false);

  async function save() {
    const a = parseAmount(amount);
    if (!(a > 0)) return setError("Please enter the amount, for example 12.50.");
    if (!date) return setError("Please choose the date.");
    const data = { amount: round2(a), merchant: merchant.trim(), date, note: note.trim() };
    if (expense) await db.expenses.update(expense.id, data);
    else await db.expenses.add({ id: newId(), statementId, createdAt: Date.now(), ...data });
    onSaved(expense ? "Saved" : "Receipt added");
    onClose();
  }

  async function remove() {
    if (!expense) return;
    await db.expenses.delete(expense.id);
    // The photo may hold other receipts too: only delete it when nothing uses it any more.
    if (expense.photoId) {
      const others = await db.expenses.filter((e) => e.photoId === expense.photoId).count();
      if (!others) await db.photos.delete(expense.photoId);
    }
    onSaved("Deleted");
    onClose();
  }

  return (
    <Sheet title={expense ? "Edit receipt" : "Add a receipt"} onClose={onClose} action={save} actionLabel={expense ? "Save" : "Add"}>
      {expense?.photoId && (
        <div className="center">
          <button className="p-button p-button-touch p-button-touch-small p-button-default" onClick={() => setViewing(true)}>
            See the photo
          </button>
        </div>
      )}
      <Section>
        <FieldRow label="Amount">
          <span className="amount-input">
            <input className="plain-input big-num" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" autoFocus={!expense} />
            <span className="unit">{settings.currency === "EUR" ? "€" : settings.currency}</span>
          </span>
        </FieldRow>
        <FieldRow label="Shop">
          <input className="plain-input" value={merchant} onChange={(e) => setMerchant(e.target.value)} placeholder="e.g. Carrefour" />
        </FieldRow>
        <FieldRow label="Date">
          <input className="plain-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </FieldRow>
        <FieldRow label="For">
          <input className="plain-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. groceries (optional)" />
        </FieldRow>
      </Section>
      {error && <p className="error">{error}</p>}
      {expense && (
        <Section>
          <Row className="destructive-row" icon={<Trash size={18} weight="bold" />} iconColor="var(--p-sys-red)" title="Delete this receipt" onClick={() => setAskDelete(true)} />
        </Section>
      )}
      {askDelete && expense && (
        <Alert title="Delete this receipt?" message={fmtMoney(expense.amount, settings.currency)} yes="Delete" danger onNo={() => setAskDelete(false)} onYes={remove} />
      )}
      {viewing && expense?.photoId && <PhotoViewer photoId={expense.photoId} onClose={() => setViewing(false)} />}
    </Sheet>
  );
}
