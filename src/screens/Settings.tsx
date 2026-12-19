import { useEffect, useRef, useState } from "react";
import { db, newId, saveSettings, type Rate, type Settings } from "../db";
import { useSettings } from "../hooks";
import { blobToDataURL, testPhotoReader } from "../photos";
import { downloadBlob } from "../share";
import { fmtMoney, parseAmount, todayISO } from "../util";
import { CaretLeft, ClockCounterClockwise, CloudArrowUp, MinusCircle, Plus, Sparkle } from "@phosphor-icons/react";
import { Alert, FieldRow, NavBar, Row, Section, useToast } from "../components/ui";

const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "CAD"];

export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const saved = useSettings();
  const [s, setS] = useState<Settings>(saved);
  const [dirty, setDirty] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (!dirty) setS(saved);
  }, [saved, dirty]);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => {
    setS((x) => ({ ...x, [k]: v }));
    setDirty(true);
  };

  async function save() {
    const rates = s.rates
      .filter((r) => r.from && r.perHour > 0)
      .sort((a, b) => a.from.localeCompare(b.from));
    if (!rates.length) return toast.show("Please keep at least one hourly rate");
    await saveSettings({ ...s, rates, workerName: s.workerName.trim(), employerName: s.employerName.trim() });
    setDirty(false);
    toast.show("Saved");
  }

  return (
    <div className="screen">
      <NavBar
        title="Settings"
        leading={
          <button className="glass-btn" onClick={onBack} aria-label="Back">
            <CaretLeft size={22} weight="bold" />
          </button>
        }
        trailing={
          dirty ? (
            <button className="p-button p-button-touch p-button-primary" onClick={save}>
              Save
            </button>
          ) : undefined
        }
      />

      <Section header="On the invoice">
        <FieldRow label="Your name">
          <input className="plain-input" value={s.workerName} onChange={(e) => set("workerName", e.target.value)} placeholder="Your name" />
        </FieldRow>
        <FieldRow label="Work for">
          <input className="plain-input" value={s.employerName} onChange={(e) => set("employerName", e.target.value)} placeholder="Her name" />
        </FieldRow>
        <FieldRow label="Currency">
          <select className="plain-input" value={s.currency} onChange={(e) => set("currency", e.target.value)}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </FieldRow>
      </Section>

      <Section header="Hourly rate" footer="Each rate counts from its date on. Invoices already made keep their rate.">
        {s.rates.map((r, i) => (
          <RateRow
            key={r.id}
            rate={r}
            first={i === 0}
            currency={s.currency}
            onChange={(nr) => set("rates", s.rates.map((x) => (x.id === r.id ? nr : x)))}
            onRemove={i > 0 ? () => set("rates", s.rates.filter((x) => x.id !== r.id)) : undefined}
          />
        ))}
        <Row
          icon={<Plus size={18} weight="bold" />}
          iconColor="var(--p-sys-green)"
          title="Add a new rate"
          subtitle="For example after a raise"
          onClick={() => set("rates", [...s.rates, { id: newId(), from: todayISO(), perHour: s.rates[s.rates.length - 1]?.perHour ?? 0 }])}
        />
      </Section>

      <Section header="Photo reader" footer="Your helper gives you this code once. It lets the app read your photos and send emails.">
        <FieldRow label="Access code">
          <input className="plain-input" value={s.accessCode} onChange={(e) => set("accessCode", e.target.value)} autoCapitalize="off" autoCorrect="off" placeholder="Code" />
        </FieldRow>
        <TestReader code={s.accessCode} />
      </Section>

      {dirty && (
        <div className="sticky-save">
          <button className="p-button p-button-touch p-button-touch-large p-button-primary wide" onClick={save}>
            Save changes
          </button>
        </div>
      )}

      <Backup onToast={toast.show} />
      {toast.node}
    </div>
  );
}

function TestReader({ code }: { code: string }) {
  const [state, setState] = useState<"idle" | "busy" | "ok" | string>("idle");
  const detail = state === "ok" ? <span className="ok-text">Works ✓</span> : state === "busy" ? "Checking…" : undefined;
  return (
    <>
      <Row
        icon={<Sparkle size={18} weight="fill" />}
        iconColor="var(--p-sys-indigo)"
        title="Test the photo reader"
        detail={detail}
        onClick={async () => {
          setState("busy");
          setState((await testPhotoReader(code)) ?? "ok");
        }}
      />
      {state !== "idle" && state !== "busy" && state !== "ok" && <Row title={<span className="error-text">{state}</span>} />}
    </>
  );
}

function RateRow({
  rate,
  first,
  currency,
  onChange,
  onRemove,
}: {
  rate: Rate;
  first: boolean;
  currency: string;
  onChange: (r: Rate) => void;
  onRemove?: () => void;
}) {
  const [text, setText] = useState(String(rate.perHour));
  return (
    <li className="p-list-row rate-row">
      <span className="p-list-label">
        <span className="p-list-title">{first ? "Starting rate" : "From"}</span>
        {first ? (
          <span className="p-list-subtitle">until the next date</span>
        ) : (
          <input className="plain-input date-left" type="date" value={rate.from} onChange={(e) => onChange({ ...rate, from: e.target.value })} />
        )}
      </span>
      <span className="amount-input push-right">
        <input
          className="plain-input rate-input"
          inputMode="decimal"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const n = parseAmount(e.target.value);
            if (n >= 0) onChange({ ...rate, perHour: n });
          }}
          aria-label="Rate per hour"
        />
        <span className="unit">{currency === "EUR" ? "€" : currency}/h</span>
      </span>
      {onRemove && (
        <button className="icon-btn danger" onClick={onRemove} aria-label="Remove rate">
          <MinusCircle size={24} weight="fill" />
        </button>
      )}
    </li>
  );
}

interface BackupFile {
  app: "hours-and-expenses";
  version: 1;
  createdAt: string;
  statements: unknown[];
  work: unknown[];
  expenses: unknown[];
  kv: unknown[];
  photos: { id: string; kind: string; createdAt: number; data: string }[];
}

function Backup({ onToast }: { onToast: (s: string) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<BackupFile | null>(null);
  const [busy, setBusy] = useState(false);

  async function makeBackup() {
    setBusy(true);
    try {
      const [statements, work, expenses, kv, photos] = await Promise.all([
        db.statements.toArray(),
        db.work.toArray(),
        db.expenses.toArray(),
        db.kv.toArray(),
        db.photos.toArray(),
      ]);
      const file: BackupFile = {
        app: "hours-and-expenses",
        version: 1,
        createdAt: new Date().toISOString(),
        statements,
        work,
        expenses,
        kv,
        photos: await Promise.all(
          photos.map(async (p) => ({ id: p.id, kind: p.kind, createdAt: p.createdAt, data: await blobToDataURL(p.blob) })),
        ),
      };
      const blob = new Blob([JSON.stringify(file)], { type: "application/json" });
      const name = `hours-backup-${todayISO()}.json`;
      const f = new File([blob], name, { type: "application/json" });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.share && nav.canShare?.({ files: [f] })) {
        try {
          await nav.share({ files: [f], title: name });
        } catch {
          /* cancelled */
        }
      } else downloadBlob(blob, name);
      localStorage.setItem("lastBackup", new Date().toISOString());
    } finally {
      setBusy(false);
    }
  }

  async function restore(b: BackupFile) {
    const photos = await Promise.all(
      b.photos.map(async (p) => ({ id: p.id, kind: p.kind, createdAt: p.createdAt, blob: await (await fetch(p.data)).blob() })),
    );
    await db.transaction("rw", [db.statements, db.work, db.expenses, db.kv, db.photos], async () => {
      await Promise.all([db.statements.clear(), db.work.clear(), db.expenses.clear(), db.kv.clear(), db.photos.clear()]);
      await db.statements.bulkAdd(b.statements as never[]);
      await db.work.bulkAdd(b.work as never[]);
      await db.expenses.bulkAdd(b.expenses as never[]);
      await db.kv.bulkAdd(b.kv as never[]);
      await db.photos.bulkAdd(photos as never[]);
    });
    setPending(null);
    onToast("Everything was restored ✓");
  }

  const last = localStorage.getItem("lastBackup");
  return (
    <Section
      header="Keep your data safe"
      footer={`Everything is kept on this phone only. Once a month, save a backup (for example to iCloud Drive or by email).${last ? ` Last backup: ${new Date(last).toLocaleDateString()}.` : ""}`}
    >
      <Row icon={<CloudArrowUp size={18} weight="fill" />} iconColor="var(--p-sys-blue)" title={busy ? "Preparing…" : "Save a backup"} onClick={busy ? undefined : makeBackup} />
      <Row icon={<ClockCounterClockwise size={18} weight="bold" />} iconColor="var(--p-sys-gray, #8e8e93)" title="Restore a backup" onClick={() => fileRef.current?.click()} />
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          try {
            const b = JSON.parse(await f.text()) as BackupFile;
            if (b.app !== "hours-and-expenses") throw new Error("not ours");
            setPending(b);
          } catch {
            onToast("That file is not a backup from this app");
          }
        }}
      />
      {pending && (
        <Alert
          title="Restore this backup?"
          message={`This replaces everything in the app with the backup from ${new Date(pending.createdAt).toLocaleDateString()}.`}
          yes="Restore"
          danger
          onYes={() => restore(pending)}
          onNo={() => setPending(null)}
        />
      )}
    </Section>
  );
}
