import { useEffect, useRef, useState } from "react";
import { db, newId, saveSettings, type Rate, type Settings } from "../db";
import { useSettings } from "../hooks";
import { blobToDataURL, testPhotoReader } from "../photos";
import { downloadBlob } from "../share";
import { fmtMoney, parseAmount, todayISO } from "../util";
import { Confirm, useToast } from "../components/ui";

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
    toast.show("Saved ✓");
  }

  return (
    <div className="screen">
      <div className="home-head">
        <h1>Settings</h1>
        <button className="btn btn-ghost" onClick={onBack}>
          ‹ Back
        </button>
      </div>

      <section className="card stack">
        <label className="field">
          <span>Your name (printed on the statement)</span>
          <input className="input" value={s.workerName} onChange={(e) => set("workerName", e.target.value)} />
        </label>
        <label className="field">
          <span>Who you work for</span>
          <input className="input" value={s.employerName} onChange={(e) => set("employerName", e.target.value)} />
        </label>
        <label className="field">
          <span>Currency</span>
          <select className="input" value={s.currency} onChange={(e) => set("currency", e.target.value)}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      </section>

      <h2 className="section">Hourly rate</h2>
      <section className="card stack">
        <p className="hint">Each rate applies to hours worked from its start date on. Hours already handed in keep the rate they were printed with.</p>
        {s.rates.map((r, i) => (
          <RateRow
            key={r.id}
            rate={r}
            first={i === 0}
            currency={s.currency}
            onChange={(nr) => set("rates", s.rates.map((x) => (x.id === r.id ? nr : x)))}
            onRemove={s.rates.length > 1 ? () => set("rates", s.rates.filter((x) => x.id !== r.id)) : undefined}
          />
        ))}
        <button
          className="btn"
          onClick={() => set("rates", [...s.rates, { id: newId(), from: todayISO(), perHour: s.rates[s.rates.length - 1]?.perHour ?? 0 }])}
        >
          + Add a new rate (for example a raise)
        </button>
      </section>

      <h2 className="section">Photo reader</h2>
      <section className="card stack">
        <label className="field">
          <span>Access code</span>
          <input
            className="input"
            value={s.accessCode}
            onChange={(e) => set("accessCode", e.target.value)}
            autoCapitalize="off"
            autoCorrect="off"
          />
        </label>
        <p className="hint">Your helper gives you this code once. It lets the app read your photos.</p>
        <TestReader code={s.accessCode} />
      </section>

      {dirty && (
        <div className="sticky-save">
          <button className="btn btn-big btn-primary" onClick={save}>
            Save changes
          </button>
        </div>
      )}

      <h2 className="section">Keep your data safe</h2>
      <Backup onToast={toast.show} />
      {toast.node}
    </div>
  );
}

function TestReader({ code }: { code: string }) {
  const [state, setState] = useState<"idle" | "busy" | "ok" | string>("idle");
  return (
    <div>
      <button
        className="btn"
        disabled={state === "busy"}
        onClick={async () => {
          setState("busy");
          setState((await testPhotoReader(code)) ?? "ok");
        }}
      >
        {state === "busy" ? "Checking…" : "Test the photo reader"}
      </button>
      {state === "ok" && <p className="hint" style={{ color: "var(--good)", fontWeight: 700 }}>✓ The photo reader works.</p>}
      {state !== "idle" && state !== "busy" && state !== "ok" && <p className="error">{state}</p>}
    </div>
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
    <div className="rate-row">
      <div className="rate-from">
        <span className="label">{first ? "Starting rate" : "From"}</span>
        {first ? (
          <span>until the next date below</span>
        ) : (
          <input className="input" type="date" value={rate.from} onChange={(e) => onChange({ ...rate, from: e.target.value })} />
        )}
      </div>
      <div className="rate-amount">
        <input
          className="input input-small"
          inputMode="decimal"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const n = parseAmount(e.target.value);
            if (n >= 0) onChange({ ...rate, perHour: n });
          }}
        />
        <span className="unit">{currency === "EUR" ? "€" : currency} / hour</span>
      </div>
      {onRemove && !first && (
        <button className="btn btn-small btn-danger-ghost" onClick={onRemove} aria-label="Remove rate">
          ✕
        </button>
      )}
      <div className="hint rate-hint">{fmtMoney(rate.perHour, currency)} per hour</div>
    </div>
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
    <section className="card stack">
      <p className="hint">
        Everything is kept on this phone only. Once a month, save a backup file (for example to iCloud Drive or by email)
        so nothing is lost if the phone breaks.
      </p>
      {last && <p className="hint">Last backup: {new Date(last).toLocaleDateString()}</p>}
      <button className="btn btn-big" onClick={makeBackup} disabled={busy}>
        💾 {busy ? "Preparing…" : "Save a backup file"}
      </button>
      <button className="btn" onClick={() => fileRef.current?.click()}>
        Restore from a backup file
      </button>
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
        <Confirm
          title="Restore this backup?"
          message={`This replaces everything in the app with the backup from ${new Date(pending.createdAt).toLocaleDateString()}.`}
          yes="Restore"
          danger
          onYes={() => restore(pending)}
          onNo={() => setPending(null)}
        />
      )}
    </section>
  );
}
