import { useEffect, useState } from "react";
import { Clock, Notebook, NotePencil, Trash, WarningCircle } from "@phosphor-icons/react";
import { db, invoiceTitle, newId, type Settings, type Statement, type WorkEntry } from "../db";
import { useSettings, useStatementItems } from "../hooks";
import { scanErrorText, scanNotebook, ScanError, storePhoto, type NotebookLine } from "../photos";
import { byDate, entryAmount, fmtDate, fmtHours, fmtMoney, parseAmount, rateFor, todayISO, totals } from "../util";
import { Alert, EmptyState, FieldRow, HoursInput, NavBar, PhotoViewer, Row, Section, Sheet, Spinner, Switch, GrowText, cleanDate, showLine, useToast, usePhotoPicker } from "../components/ui";

export function HoursScreen({ statement, action, files }: { statement: Statement; action?: string; files?: File[] }) {
  const settings = useSettings();
  const { work } = useStatementItems(statement.id);
  const [editing, setEditing] = useState<WorkEntry | "new" | null>(action === "add" ? "new" : null);
  const [scanFiles, setScanFiles] = useState<File[] | null>(action === "scan" && files?.length ? files : null);
  const toast = useToast();
  const picker = usePhotoPicker(setScanFiles);

  const sorted = [...work].sort(byDate);
  const t = totals(work, [], settings);
  const money = (n: number) => fmtMoney(n, settings.currency);

  // Group the lines by month, newest month first, so long invoices stay readable.
  const months = new Map<string, WorkEntry[]>();
  for (const e of [...sorted].reverse()) {
    const k = e.date.slice(0, 7);
    if (!months.has(k)) months.set(k, []);
    months.get(k)!.push(e);
  }

  return (
    <div className="screen">
      <NavBar title="Hours" subtitle={`Current invoice · ${invoiceTitle(statement, work.map((w) => w.date))}`} />

      <div className="button-pair">
        <button className="p-button p-button-touch p-button-touch-large p-button-primary" onClick={() => setEditing("new")}>
          <NotePencil size={22} weight="bold" /> Add hours
        </button>
        <button className="p-button p-button-touch p-button-touch-large p-button-secondary" onClick={picker.open}>
          <Notebook size={22} weight="bold" /> Notebook photo
        </button>
      </div>
      {picker.input}

      <div className="stat-card card">
        <div>
          <div className="stat-label">Hours</div>
          <div className="stat-value">{fmtHours(t.hours)}</div>
        </div>
        <div>
          <div className="stat-label">Earned</div>
          <div className="stat-value">{money(t.workTotal)}</div>
        </div>
      </div>

      {sorted.length === 0 ? (
        <EmptyState icon={<Clock size={44} />} title="No hours yet" message="Tap “Add hours”, or take a photo of your notebook page." />
      ) : (
        [...months.entries()].map(([month, entries]) => (
          <Section key={month} header={new Date(month + "-01T12:00").toLocaleDateString(undefined, { month: "long", year: "numeric" })}>
            {entries.map((e) => (
              <Row
                key={e.id}
                title={fmtDate(e.date, { weekday: "long", day: "numeric", month: "short" })}
                subtitle={e.description || "No description"}
                detail={
                  <span className="two-line">
                    <strong>{fmtHours(e.hours)}</strong>
                    <span>{money(entryAmount(e, settings))}</span>
                  </span>
                }
                chevron
                onClick={() => setEditing(e)}
              />
            ))}
          </Section>
        ))
      )}

      {editing && (
        <WorkForm
          entry={editing === "new" ? undefined : editing}
          statementId={statement.id}
          settings={settings}
          onClose={() => setEditing(null)}
          onSaved={toast.show}
        />
      )}
      {scanFiles && (
        <NotebookScan
          files={scanFiles}
          statementId={statement.id}
          settings={settings}
          onClose={() => setScanFiles(null)}
          onSaved={(n) => toast.show(`${n} line${n === 1 ? "" : "s"} added`)}
        />
      )}
      {toast.node}
    </div>
  );
}

function WorkForm({
  entry,
  statementId,
  settings,
  onClose,
  onSaved,
}: {
  entry?: WorkEntry;
  statementId: string;
  settings: Settings;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const [date, setDate] = useState(entry?.date ?? todayISO());
  const [hours, setHours] = useState(entry ? String(entry.hours) : "");
  const [desc, setDesc] = useState(entry?.description ?? "");
  const [error, setError] = useState("");
  const [askDelete, setAskDelete] = useState(false);

  const h = parseAmount(hours);
  const rate = entry?.rate ?? rateFor(date, settings.rates);

  async function save() {
    if (!date) return setError("Please choose the date.");
    if (!(h > 0) || h > 24) return setError("Please enter the number of hours, for example 3 or 2.5.");
    if (entry) {
      await db.work.update(entry.id, { date, hours: h, description: desc.trim() });
    } else {
      await db.work.add({ id: newId(), statementId, date, hours: h, description: desc.trim(), source: "typed", createdAt: Date.now() });
    }
    onSaved(entry ? "Saved" : "Hours added");
    onClose();
  }

  return (
    <Sheet title={entry ? "Edit hours" : "Add hours"} onClose={onClose} action={save} actionLabel={entry ? "Save" : "Add"}>
      <HoursInput value={hours} onChange={setHours} />
      <Section>
        <FieldRow label="Date">
          <input className="plain-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </FieldRow>
        <li className="p-list-row field-row field-stack">
          <span className="field-label">What did you do?</span>
          <GrowText rows={3} value={desc} onChange={setDesc} placeholder="e.g. cleaning, ironing, shopping" />
        </li>
      </Section>
      {h > 0 && (
        <p className="calc">
          {fmtHours(h)} × {fmtMoney(rate, settings.currency)} = <strong>{fmtMoney(h * rate, settings.currency)}</strong>
        </p>
      )}
      {error && <p className="error">{error}</p>}
      {entry && (
        <Section>
          <Row className="destructive-row" icon={<Trash size={18} weight="bold" />} iconColor="var(--p-sys-red)" title="Delete these hours" onClick={() => setAskDelete(true)} />
        </Section>
      )}
      {askDelete && entry && (
        <Alert
          title="Delete these hours?"
          message={`${fmtHours(entry.hours)} on ${fmtDate(entry.date)}`}
          yes="Delete"
          danger
          onNo={() => setAskDelete(false)}
          onYes={async () => {
            await db.work.delete(entry.id);
            onSaved("Deleted");
            onClose();
          }}
        />
      )}
    </Sheet>
  );
}

interface ReviewLine extends NotebookLine {
  key: string;
  keep: boolean;
  hoursText: string;
  photoId: string;
}

function NotebookScan({
  files,
  statementId,
  settings,
  onClose,
  onSaved,
}: {
  files: File[];
  statementId: string;
  settings: Settings;
  onClose: () => void;
  onSaved: (n: number) => void;
}) {
  const [progress, setProgress] = useState(0);
  const [lines, setLines] = useState<ReviewLine[] | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [photoIds, setPhotoIds] = useState<string[]>([]);
  const [viewing, setViewing] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const all: ReviewLine[] = [];
      const errs: string[] = [];
      const ids: string[] = [];
      for (let i = 0; i < files.length; i++) {
        if (cancelled) return;
        setProgress(i + 1);
        try {
          const photo = await storePhoto(files[i], "notebook");
          ids.push(photo.id);
          const res = await scanNotebook(photo.blob, settings.accessCode);
          if (res.entries.length === 0 && res.note) errs.push(`Page ${i + 1}: ${res.note}`);
          for (const e of res.entries) {
            const date = cleanDate(e.date);
            all.push({ ...e, date, unsure: e.unsure || !date || !(e.hours > 0), key: newId(), keep: true, hoursText: e.hours > 0 ? String(e.hours) : "", photoId: photo.id });
          }
        } catch (err) {
          const code = err instanceof ScanError ? err.code : "unreadable";
          errs.push(`Page ${i + 1}: ${scanErrorText[code] ?? scanErrorText.unreadable}`);
        }
      }
      if (cancelled) return;
      all.sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
      setPhotoIds(ids);
      setProblems(errs);
      setLines(all);
    })();
    return () => {
      cancelled = true;
    };
  }, [files, settings.accessCode]);

  const update = (key: string, patch: Partial<ReviewLine>) => setLines((ls) => ls!.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const kept = (lines ?? []).filter((l) => l.keep);
  const lineProblem = (l: ReviewLine) =>
    !l.date && !(parseAmount(l.hoursText) > 0)
      ? "Add the date and the hours, or switch this line off."
      : !l.date
        ? "Add the date, or switch this line off."
        : !(parseAmount(l.hoursText) > 0)
          ? "Add the hours, or switch this line off."
          : "";
  const blocked = kept.filter((l) => lineProblem(l));

  async function addAll() {
    if (blocked.length) {
      showLine(`line-${blocked[0].key}`);
      return;
    }
    const now = Date.now();
    await db.work.bulkAdd(
      kept.map((l, i) => ({
        id: newId(),
        statementId,
        date: l.date,
        hours: parseAmount(l.hoursText),
        description: l.description.trim(),
        source: "photo" as const,
        photoId: l.photoId,
        createdAt: now + i,
      })),
    );
    onSaved(kept.length);
    onClose();
  }

  async function cancel() {
    if (photoIds.length) await db.photos.bulkDelete(photoIds);
    onClose();
  }

  if (!lines) {
    return (
      <Sheet title="Reading notebook" onClose={cancel}>
        <Spinner text={files.length > 1 ? `Reading page ${progress} of ${files.length}…` : "Reading your page…"} />
        <p className="hint center">This can take up to a minute.</p>
      </Sheet>
    );
  }

  return (
    <Sheet title="Check the lines" onClose={cancel} action={addAll} actionLabel={`Add ${kept.length}`} actionDisabled={kept.length === 0}>
      {problems.map((p) => (
        <p key={p} className="error">
          {p}
        </p>
      ))}
      {blocked.length > 0 && (
        <button className="error error-btn" onClick={() => showLine(`line-${blocked[0].key}`)}>
          {blocked.length === 1 ? "1 line needs" : `${blocked.length} lines need`} a date or hours before you can add them. Tap to see {blocked.length === 1 ? "it" : "the first one"}.
        </button>
      )}
      {lines.length > 0 && (
        <p className="hint">
          Compare with your notebook. Lines marked <WarningCircle size={16} weight="fill" className="inline-icon warn-icon" /> were hard to read.
        </p>
      )}
      {photoIds.length > 0 && (
        <div className="photo-strip">
          {photoIds.map((id, i) => (
            <button key={id} className="p-button p-button-touch p-button-touch-small p-button-default" onClick={() => setViewing(id)}>
              See page {i + 1}
            </button>
          ))}
        </div>
      )}
      {lines.map((l) => {
        const h = parseAmount(l.hoursText);
        const problem = l.keep ? lineProblem(l) : "";
        return (
          <Section
            key={l.key}
            id={`line-${l.key}`}
            className={`${problem ? "bad" : l.unsure ? "unsure" : ""} ${l.keep ? "" : "off"}`}
            footer={problem ? <span className="bad-text">{problem}</span> : undefined}
          >
            <li className="p-list-row">
              <span className="p-list-label">
                <span className="p-list-title">
                  {l.unsure && <WarningCircle size={18} weight="fill" className="inline-icon warn-icon" />} {l.keep ? "Add this line" : "Left out"}
                </span>
              </span>
              <span className="push-right">
                <Switch checked={l.keep} onChange={(v) => update(l.key, { keep: v })} label="Keep this line" />
              </span>
            </li>
            <FieldRow label="Date">
              <input className="plain-input" type="date" value={l.date} onChange={(e) => update(l.key, { date: e.target.value })} />
            </FieldRow>
            <FieldRow label="Hours">
              <input className="plain-input" inputMode="decimal" value={l.hoursText} placeholder="Hours?" onChange={(e) => update(l.key, { hoursText: e.target.value })} />
            </FieldRow>
            <li className="p-list-row field-row field-stack">
              <span className="field-label">What was done</span>
              <GrowText value={l.description} onChange={(v) => update(l.key, { description: v })} />
            </li>
            {h > 0 && <Row title="Amount" detail={fmtMoney(h * rateFor(l.date, settings.rates), settings.currency)} />}
          </Section>
        );
      })}
      {lines.length === 0 && problems.length === 0 && <p className="hint center">No lines were found on this page.</p>}
      {viewing && <PhotoViewer photoId={viewing} onClose={() => setViewing(null)} />}
    </Sheet>
  );
}
