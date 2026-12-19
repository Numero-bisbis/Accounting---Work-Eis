import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowCounterClockwise, CheckCircle, DownloadSimple, EnvelopeSimple, Eye, FileText, PaperPlaneTilt, Printer } from "@phosphor-icons/react";
import { dateRangeName, db, ensureOpenStatement, type Settings, type Statement } from "../db";
import { useSettings, useStatementItems } from "../hooks";
import { emailPdf, emailStatus } from "../photos";
import { downloadBlob, openBlob, shareOrDownload } from "../share";
import { byDate, entryAmount, entryRate, fmtDate, fmtHours, fmtMoney, totals } from "../util";
import { Alert, EmptyState, FieldRow, NavBar, Row, Section, Sheet, Spinner, Switch, useToast } from "../components/ui";

export function InvoicesScreen({ statement, action }: { statement: Statement; action?: string }) {
  const settings = useSettings();
  const past = useLiveQuery(() => db.statements.where("status").equals("sent").reverse().sortBy("number"), []) ?? [];
  const [finishing, setFinishing] = useState(action === "finish");
  const [open, setOpen] = useState<{ st: Statement; justMade?: boolean } | null>(null);
  const toast = useToast();
  const money = (n: number) => fmtMoney(n, settings.currency);

  return (
    <div className="screen">
      <NavBar title="Invoices" subtitle="Make an invoice when you decide, then tick it when you're paid" />

      <CurrentInvoice statement={statement} settings={settings} onFinish={() => setFinishing(true)} />

      {past.length === 0 ? (
        <EmptyState icon={<FileText size={44} />} title="No invoices yet" message="Invoices you make will be kept here." />
      ) : (
        <Section header="Handed in">
          {past.map((st) => {
            const due = (st.workTotal ?? 0) + (st.expenseTotal ?? 0);
            const paid = st.workPaid && st.expensesPaid;
            const part = st.workPaid !== st.expensesPaid;
            return (
              <Row
                key={st.id}
                title={`No. ${st.number} · ${st.name}`}
                subtitle={`Made ${st.sentAt ? new Date(st.sentAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : ""} · ${money(due)}`}
                detail={<span className={`badge ${paid ? "badge-paid" : "badge-wait"}`}>{paid ? "Paid" : part ? "Part paid" : "Waiting"}</span>}
                chevron
                onClick={() => setOpen({ st })}
              />
            );
          })}
        </Section>
      )}

      {finishing && (
        <FinishFlow
          statement={statement}
          settings={settings}
          onClose={() => setFinishing(false)}
          onDone={(st) => {
            setFinishing(false);
            setOpen({ st, justMade: true });
          }}
        />
      )}
      {open && <InvoiceSheet id={open.st.id} justMade={open.justMade} settings={settings} onClose={() => setOpen(null)} onToast={toast.show} />}
      {toast.node}
    </div>
  );
}

function CurrentInvoice({ statement, settings, onFinish }: { statement: Statement; settings: Settings; onFinish: () => void }) {
  const { work, expenses } = useStatementItems(statement.id);
  const t = totals(work, expenses, settings);
  const empty = work.length === 0 && expenses.length === 0;
  const money = (n: number) => fmtMoney(n, settings.currency);
  const dates = [...work.map((w) => w.date), ...expenses.map((e) => e.date)];

  return (
    <>
      <Section header={`Current invoice · No. ${statement.number}`} footer="It can cover as many days or months as you like. Hours and receipts you add after making it go on the next one.">
        <Row title="Period" detail={dateRangeName(dates) || "Nothing yet"} />
        <Row title={`Work · ${fmtHours(t.hours)}`} detail={money(t.workTotal)} />
        <Row title={`Receipts · ${expenses.length}`} detail={money(t.expenseTotal)} />
        <Row title={<strong>Total</strong>} detail={<strong className="total-detail">{money(t.grand)}</strong>} />
      </Section>
      <button className="p-button p-button-touch p-button-touch-large p-button-primary wide green" disabled={empty} onClick={onFinish}>
        <PaperPlaneTilt size={22} weight="bold" /> Make the invoice
      </button>
      {empty && <p className="hint center">Add hours or receipts first.</p>}
    </>
  );
}

/** Freezes the current invoice (rates, totals, name), then starts the next one. */
function FinishFlow({ statement, settings, onClose, onDone }: { statement: Statement; settings: Settings; onClose: () => void; onDone: (st: Statement) => void }) {
  const { work, expenses } = useStatementItems(statement.id);
  const t = totals(work, expenses, settings);
  const [busy, setBusy] = useState(false);
  const money = (n: number) => fmtMoney(n, settings.currency);

  async function finish() {
    setBusy(true);
    await db.transaction("rw", [db.statements, db.work, db.expenses], async () => {
      const w = await db.work.where("statementId").equals(statement.id).toArray();
      const e = await db.expenses.where("statementId").equals(statement.id).toArray();
      for (const entry of w) await db.work.update(entry.id, { rate: entryRate(entry, settings) });
      const tt = totals(w, e, settings);
      const name = statement.name || dateRangeName([...w.map((x) => x.date), ...e.map((x) => x.date)]) || `Invoice ${statement.number}`;
      await db.statements.update(statement.id, {
        name,
        status: "sent",
        sentAt: Date.now(),
        hoursTotal: tt.hours,
        workTotal: tt.workTotal,
        expenseTotal: tt.expenseTotal,
      });
      await ensureOpenStatement(); // the next invoice starts straight away
    });
    onDone((await db.statements.get(statement.id))!);
  }

  if (busy) {
    return (
      <Sheet title="Making the invoice" onClose={() => {}}>
        <Spinner text="Preparing your invoice…" />
      </Sheet>
    );
  }
  return (
    <Alert
      title="Make the invoice now?"
      message={
        <>
          Work {fmtHours(t.hours)}: <strong>{money(t.workTotal)}</strong>
          <br />
          {expenses.length} receipt{expenses.length === 1 ? "" : "s"}: <strong>{money(t.expenseTotal)}</strong>
          <br />
          Total: <strong>{money(t.grand)}</strong>
          <br />
          <br />
          New hours and receipts will go on the next invoice.
        </>
      }
      yes="Make it"
      onYes={finish}
      onNo={onClose}
    />
  );
}

/** A handed-in invoice: print, email, and the paid / refunded switches. */
function InvoiceSheet({ id, justMade, settings, onClose, onToast }: { id: string; justMade?: boolean; settings: Settings; onClose: () => void; onToast: (s: string) => void }) {
  const st = useLiveQuery(() => db.statements.get(id), [id]);
  const { work, expenses } = useStatementItems(id);
  const [pdf, setPdf] = useState<Blob | null>(null);
  const [pdfError, setPdfError] = useState("");
  const [email, setEmail] = useState<{ configured: boolean; to?: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [emailMsg, setEmailMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [askReopen, setAskReopen] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const money = (n: number) => fmtMoney(n, settings.currency);

  useEffect(() => {
    emailStatus(settings.accessCode).then(setEmail);
  }, [settings.accessCode]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { buildStatementPdf, loadStatementData } = await import("../pdf");
        const data = await loadStatementData(id);
        const blob = await buildStatementPdf(data.statement, data.work, data.expenses, settings);
        if (!cancelled) setPdf(blob);
      } catch (e) {
        console.error(e);
        if (!cancelled) setPdfError("Sorry, the PDF could not be made. Please try again.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, settings]);

  if (!st) return null;
  const fileName = `Invoice-${st.number}-${st.name.replace(/[^\p{L}\p{N}]+/gu, "-")}.pdf`;
  const due = (st.workTotal ?? 0) + (st.expenseTotal ?? 0);

  async function sendEmail() {
    if (!pdf || !st) return;
    setSending(true);
    setEmailMsg(null);
    const err = await emailPdf(
      settings.accessCode,
      pdf,
      fileName,
      `Invoice no. ${st.number} · ${st.name}`,
      `Invoice no. ${st.number} (${st.name})\nWork: ${money(st.workTotal ?? 0)}\nReceipts: ${money(st.expenseTotal ?? 0)}\nTotal: ${money(due)}`,
    );
    setSending(false);
    setEmailMsg(err ? { ok: false, text: err } : { ok: true, text: `Sent to ${email?.to ?? "your email"}. Open it on the computer to print.` });
  }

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
    await db.statements.update(id, { status: "open" });
    onToast("You can change it now");
    onClose();
  }

  return (
    <Sheet title={`Invoice no. ${st.number}`} onClose={onClose} cancelLabel="Close">
      {justMade && (
        <div className="made">
          <CheckCircle size={52} weight="fill" />
          <div>Invoice made</div>
        </div>
      )}
      <div className="invoice-head">
        <div className="invoice-name">{st.name}</div>
        <div className="invoice-total">{money(due)}</div>
      </div>

      <Section header="Send it">
        {!pdf && !pdfError && <Row title="Making the PDF…" />}
        {pdfError && <Row title={<span className="error-text">{pdfError}</span>} />}
        {pdf && (
          <>
            {email?.configured && (
              <Row
                icon={<EnvelopeSimple size={18} weight="fill" />}
                iconColor="var(--p-sys-blue)"
                title={sending ? "Sending…" : "Email it to me"}
                subtitle={`To ${email.to}, to print from the computer`}
                onClick={sending ? undefined : sendEmail}
              />
            )}
            <Row icon={<Printer size={18} weight="fill" />} iconColor="var(--p-sys-green)" title="Print or share" subtitle="AirPrint, Mail, WhatsApp, Files…" onClick={() => shareOrDownload(pdf, fileName)} />
            <Row icon={<Eye size={18} weight="fill" />} iconColor="var(--p-sys-indigo)" title="Look at it" onClick={() => openBlob(pdf)} />
            <Row icon={<DownloadSimple size={18} weight="bold" />} iconColor="var(--p-sys-gray, #8e8e93)" title="Save the file" onClick={() => downloadBlob(pdf, fileName)} />
          </>
        )}
      </Section>
      {emailMsg && <p className={emailMsg.ok ? "success" : "error"}>{emailMsg.text}</p>}

      <Section header="Payment" footer="Switch on when the money has arrived.">
        <Row
          title="Hours paid"
          subtitle={`${fmtHours(st.hoursTotal ?? 0)} · ${money(st.workTotal ?? 0)}`}
          trailing={
            <span className="push-right">
              <Switch
                checked={st.workPaid}
                label="Hours paid"
                onChange={async (v) => {
                  await db.statements.update(id, { workPaid: v, workPaidAt: v ? Date.now() : undefined });
                  onToast(v ? "Marked as paid" : "Marked as not paid");
                }}
              />
            </span>
          }
        />
        <Row
          title="Receipts refunded"
          subtitle={`${expenses.length} receipt${expenses.length === 1 ? "" : "s"} · ${money(st.expenseTotal ?? 0)}`}
          trailing={
            <span className="push-right">
              <Switch
                checked={st.expensesPaid}
                label="Receipts refunded"
                onChange={async (v) => {
                  await db.statements.update(id, { expensesPaid: v, expensesPaidAt: v ? Date.now() : undefined });
                  onToast(v ? "Marked as refunded" : "Marked as not refunded");
                }}
              />
            </span>
          }
        />
      </Section>

      <Section header="Hours">
        {[...work].sort(byDate).map((w) => (
          <Row key={w.id} title={fmtDate(w.date)} subtitle={w.description} detail={`${fmtHours(w.hours)} · ${money(entryAmount(w, settings))}`} />
        ))}
        {!work.length && <Row title="No hours" />}
      </Section>
      <Section header="Receipts">
        {[...expenses].sort(byDate).map((e) => (
          <Row key={e.id} title={e.merchant || "Receipt"} subtitle={fmtDate(e.date)} detail={money(e.amount)} />
        ))}
        {!expenses.length && <Row title="No receipts" />}
      </Section>

      <Section>
        <Row icon={<ArrowCounterClockwise size={18} weight="bold" />} iconColor="var(--p-sys-orange)" title="Fix a mistake" subtitle="Open it again to change it" onClick={() => setAskReopen(true)} />
      </Section>

      <Section header="Name on the invoice">
        <FieldRow label="Name">
          <input className="plain-input" defaultValue={st.name} onBlur={(e) => e.target.value.trim() && db.statements.update(id, { name: e.target.value.trim() })} />
        </FieldRow>
      </Section>

      {askReopen && (
        <Alert
          title="Fix a mistake?"
          message="This invoice becomes the current one again, so you can change it and make it again."
          yes="Open it"
          onYes={reopen}
          onNo={() => setAskReopen(false)}
        />
      )}
      {blocked && (
        <Alert
          title="Not possible right now"
          message="You have already added things to the next invoice. Make that one first, or ask your helper."
          yes="OK"
          no={null}
          onYes={() => setBlocked(false)}
          onNo={() => setBlocked(false)}
        />
      )}
    </Sheet>
  );
}
