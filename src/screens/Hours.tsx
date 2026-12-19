import { useEffect, useState } from "react";
import { db, newId, type Settings, type Statement, type WorkEntry } from "../db";
import { useSettings, useStatementItems } from "../hooks";
import { scanErrorText, scanNotebook, ScanError, storePhoto, type NotebookLine } from "../photos";
import { byDate, entryAmount, fmtDate, fmtHours, fmtMoney, parseAmount, rateFor, todayISO, totals } from "../util";
import { Confirm, HoursInput, Modal, PhotoButton, PhotoViewer, Spinner, useToast } from "../components/ui";

export function HoursScreen({ statement, action }: { statement: Statement; action?: string }) {
  const settings = useSettings();
  const { work } = useStatementItems(statement.id);
  const [editing, setEditing] = useState<WorkEntry | "new" | null>(null);
  const [scanFiles, setScanFiles] = useState<File[] | null>(null);
  const toast = useToast();
  const locked = statement.status !== "open";

  useEffect(() => {
    if (action === "add") setEditing("new");
  }, [action]);

  const sorted = [...work].sort(byDate);
  const t = totals(work, [], settings);

  return (
    <div className="screen">
      <h1>Hours worked</h1>
      <p className="sub">{statement.name}</p>

      {!locked && (
        <div className="action-grid">
          <button className="btn btn-big btn-primary" onClick={() => setEditing("new")}>
            <span className="btn-icon">✍️</span>Type in hours
          </button>
          <PhotoButton label="Photo of notebook" icon="📷" multiple onFiles={setScanFiles} />
        </div>
      )}

      <div className="total-bar">
        <span>{fmtHours(t.hours)}</span>
        <strong>{fmtMoney(t.workTotal, settings.currency)}</strong>
      </div>

      {sorted.length === 0 ? (
        <p className="empty">No hours yet. Tap “Type in hours” or take a photo of your notebook.</p>
      ) : (
        <ul className="list">
          {sorted.map((e) => (
            <li key={e.id}>
              <button className="row" onClick={() => !locked && setEditing(e)} disabled={locked}>
                <div className="row-main">
                  <div className="row-title">{fmtDate(e.date)}</div>
                  <div className="row-desc">{e.description || <em>No description</em>}</div>
                </div>
                <div className="row-side">
                  <div className="row-hours">{fmtHours(e.hours)}</div>
                  <div className="row-amount">{fmtMoney(entryAmount(e, settings), settings.currency)}</div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <WorkForm
          entry={editing === "new" ? undefined : editing}
          statementId={statement.id}
          settings={settings}
          onClose={() => setEditing(null)}
          onSaved={(msg) => toast.show(msg)}
        />
      )}
      {scanFiles && (
        <NotebookScan
          files={scanFiles}
          statementId={statement.id}
          settings={settings}
          onClose={() => setScanFiles(null)}
          onSaved={(n) => toast.show(`${n} line${n === 1 ? "" : "s"} added ✓`)}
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

  async function save(another: boolean) {
    if (!date) return setError("Please choose the date.");
    if (!(h > 0) || h > 24) return setError("Please enter the number of hours (for example 3 or 2.5).");
    if (entry) {
      await db.work.update(entry.id, { date, hours: h, description: desc.trim() });
    } else {
      await db.work.add({
        id: newId(),
        statementId,
        date,
        hours: h,
        description: desc.trim(),
        source: "typed",
        createdAt: Date.now(),
      });
    }
    onSaved("Saved ✓");
    if (another) {
      setHours("");
      setDesc("");
      setError("");
    } else onClose();
  }

  return (
    <Modal
      title={entry ? "Change hours" : "Add hours"}
      onClose={onClose}
      footer={
        <>
          {!entry && (
            <button className="btn btn-ghost" onClick={() => save(true)}>
              Save & add another
            </button>
          )}
          <button className="btn btn-primary" onClick={() => save(false)}>
            Save
          </button>
        </>
      }
    >
      <label className="field">
        <span>Date</span>
        <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <div className="field">
        <span>Number of hours</span>
        <HoursInput value={hours} onChange={setHours} />
      </div>
      <label className="field">
        <span>What did you do?</span>
        <textarea
          className="input"
          rows={3}
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          placeholder="e.g. Cleaning, ironing, shopping"
        />
      </label>
      {h > 0 && (
        <p className="hint">
          {fmtHours(h)} × {fmtMoney(rate, settings.currency)} = <strong>{fmtMoney(h * rate, settings.currency)}</strong>
        </p>
      )}
      {error && <p className="error">{error}</p>}
      {entry && (
        <button className="btn btn-danger-ghost" onClick={() => setAskDelete(true)}>
          Delete this line
        </button>
      )}
      {askDelete && entry && (
        <Confirm
          title="Delete?"
          message={`Delete ${fmtHours(entry.hours)} on ${fmtDate(entry.date)}?`}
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
    </Modal>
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
          for (const e of res.entries)
            all.push({ ...e, key: newId(), keep: true, hoursText: String(e.hours), photoId: photo.id });
        } catch (err) {
          const code = err instanceof ScanError ? err.code : "unreadable";
          errs.push(`Page ${i + 1}: ${scanErrorText[code] ?? scanErrorText.unreadable}`);
        }
      }
      if (cancelled) return;
      all.sort((a, b) => a.date.localeCompare(b.date));
      setPhotoIds(ids);
      setProblems(errs);
      setLines(all);
    })();
    return () => {
      cancelled = true;
    };
  }, [files, settings.accessCode]);

  const update = (key: string, patch: Partial<ReviewLine>) =>
    setLines((ls) => ls!.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const kept = (lines ?? []).filter((l) => l.keep);
  const invalid = kept.some((l) => !l.date || !(parseAmount(l.hoursText) > 0));

  async function addAll() {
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
    // Nothing was added: don't keep the photos.
    if (photoIds.length) await db.photos.bulkDelete(photoIds);
    onClose();
  }

  if (!lines) {
    return (
      <Modal title="Reading your notebook" onClose={cancel}>
        <Spinner
          text={
            files.length > 1
              ? `Reading page ${progress} of ${files.length}… This can take up to a minute per page.`
              : "Reading your page… This can take up to a minute."
          }
        />
      </Modal>
    );
  }

  return (
    <Modal
      title="Check the lines"
      onClose={cancel}
      footer={
        <>
          <button className="btn btn-ghost" onClick={cancel}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={kept.length === 0 || invalid} onClick={addAll}>
            Add {kept.length} line{kept.length === 1 ? "" : "s"}
          </button>
        </>
      }
    >
      {problems.map((p) => (
        <p key={p} className="error">
          {p}
        </p>
      ))}
      {lines.length > 0 && (
        <p className="hint">
          Please compare with your notebook. Lines in <span className="unsure-tag">yellow</span> were hard to read.
          Untick a line to leave it out.
        </p>
      )}
      <div className="photo-strip">
        {photoIds.map((id, i) => (
          <button key={id} className="btn btn-small" onClick={() => setViewing(id)}>
            See page {i + 1}
          </button>
        ))}
      </div>
      <div className="review-list">
        {lines.map((l) => {
          const h = parseAmount(l.hoursText);
          const rate = rateFor(l.date, settings.rates);
          return (
            <div key={l.key} className={`review ${l.unsure ? "review-unsure" : ""} ${l.keep ? "" : "review-off"}`}>
              <label className="review-keep">
                <input type="checkbox" checked={l.keep} onChange={(e) => update(l.key, { keep: e.target.checked })} />
                <span>Keep</span>
              </label>
              <div className="review-fields">
                <div className="review-top">
                  <input
                    className="input"
                    type="date"
                    value={l.date}
                    onChange={(e) => update(l.key, { date: e.target.value })}
                  />
                  <input
                    className="input input-small"
                    inputMode="decimal"
                    value={l.hoursText}
                    onChange={(e) => update(l.key, { hoursText: e.target.value })}
                    aria-label="Hours"
                  />
                  <span className="unit">h</span>
                </div>
                <textarea
                  className="input"
                  rows={2}
                  value={l.description}
                  onChange={(e) => update(l.key, { description: e.target.value })}
                />
                {h > 0 && <div className="hint">{fmtMoney(h * rate, settings.currency)}</div>}
              </div>
            </div>
          );
        })}
      </div>
      {lines.length === 0 && problems.length === 0 && <p className="empty">No lines were found on this page.</p>}
      {viewing && <PhotoViewer photoId={viewing} onClose={() => setViewing(null)} />}
    </Modal>
  );
}

