import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Camera, Export, GearSix, NotePencil, Receipt, Notebook } from "@phosphor-icons/react";
import { db, invoiceTitle, type Statement } from "../db";
import { useSettings, useStatementItems } from "../hooks";
import { fmtHours, fmtMoney, isIOS, isStandalone, totals } from "../util";
import { Row, Section, Tile, usePhotoPicker } from "../components/ui";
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
  const firstName = settings.workerName.split(" ")[0];
  const money = (n: number) => fmtMoney(n, settings.currency);
  const title = invoiceTitle(statement, [...work.map((w) => w.date), ...expenses.map((e) => e.date)]);
  const empty = !work.length && !expenses.length;
  // The photo picker must open straight from the tap, so it lives here and hands the photos on.
  const notebookPicker = usePhotoPicker((files) => go("hours", "scan", files));
  const receiptPicker = usePhotoPicker((files) => go("receipts", "scan", files));

  return (
    <div className="screen">
      <header className="home-head">
        <div>
          <div className="home-date">{new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</div>
          <h1 className="home-hello">
            {hello}
            {firstName ? `, ${firstName}` : ""}
          </h1>
        </div>
        <button className="glass-btn" onClick={() => go("settings")} aria-label="Settings">
          <GearSix size={24} />
        </button>
      </header>

      {!settings.workerName && (
        <Section>
          <Row icon={<GearSix size={18} weight="fill" />} iconColor="var(--p-sys-gray, #8e8e93)" title="Set up the app" subtitle="Your name and who you work for" chevron onClick={() => go("settings")} />
        </Section>
      )}

      {isIOS() && !isStandalone() && !hideInstall && (
        <div className="card install">
          <div className="install-title">Add to Home Screen</div>
          <p>
            Tap <Export size={18} weight="bold" className="inline-icon" /> at the bottom of Safari, then <strong>Add to Home Screen</strong>.
          </p>
          <button
            className="p-button p-button-touch p-button-touch-small p-button-default"
            onClick={() => {
              localStorage.setItem("hideInstall", "1");
              setHideInstall(true);
            }}
          >
            Done
          </button>
        </div>
      )}

      <button className="card summary" onClick={() => go("invoices")}>
        <div className="summary-top">
          <span className="eyebrow">Current invoice</span>
          <span className="summary-name">{title}</span>
        </div>
        <div className="summary-grand">{money(t.grand)}</div>
        <div className="summary-split">
          <div>
            <span className="dot" style={{ background: "var(--p-sys-blue)" }} />
            Work · {fmtHours(t.hours)}
            <strong>{money(t.workTotal)}</strong>
          </div>
          <div>
            <span className="dot" style={{ background: "var(--p-sys-orange)" }} />
            Receipts · {expenses.length}
            <strong>{money(t.expenseTotal)}</strong>
          </div>
        </div>
      </button>

      <div className="tiles">
        <Tile icon={<NotePencil size={30} weight="fill" />} color="var(--p-sys-blue)" label="Add hours" onClick={() => go("hours", "add")} />
        <Tile icon={<Notebook size={30} weight="fill" />} color="var(--p-sys-indigo)" label="Photo of notebook" onClick={notebookPicker.open} />
        <Tile icon={<Camera size={30} weight="fill" />} color="var(--p-sys-orange)" label="Photo of receipts" onClick={receiptPicker.open} />
        <Tile icon={<Receipt size={30} weight="fill" />} color="var(--p-sys-green)" label="Make the invoice" onClick={() => go("invoices", "finish")} disabled={empty} />
      </div>

      {notebookPicker.input}
      {receiptPicker.input}

      {owed > 0 && (
        <Section>
          <Row
            title="Still owed to you"
            subtitle="Invoices handed in, not paid yet"
            detail={<strong className="owed">{money(owed)}</strong>}
            chevron
            onClick={() => go("invoices")}
          />
        </Section>
      )}
    </div>
  );
}
