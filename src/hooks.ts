import { useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, DEFAULT_SETTINGS, ensureOpenStatement, type Settings } from "./db";

export function useSettings(): Settings {
  const row = useLiveQuery(() => db.kv.get("settings"), []);
  return useMemo(() => ({ ...DEFAULT_SETTINGS, ...((row?.value as Partial<Settings>) ?? {}) }), [row]);
}

export function useOpenStatement() {
  const open = useLiveQuery(() => db.statements.where("status").equals("open").first(), []);
  // Keep showing the previous one for the instant between finishing a statement and starting the next.
  const last = useRef(open);
  if (open) last.current = open;
  useEffect(() => {
    if (open === undefined) ensureOpenStatement();
  }, [open]);
  return open ?? last.current;
}

export function useStatementItems(statementId: string | undefined) {
  const work = useLiveQuery(
    () => (statementId ? db.work.where("statementId").equals(statementId).toArray() : []),
    [statementId],
  );
  const expenses = useLiveQuery(
    () => (statementId ? db.expenses.where("statementId").equals(statementId).toArray() : []),
    [statementId],
  );
  return { work: work ?? [], expenses: expenses ?? [], loaded: work !== undefined && expenses !== undefined };
}

/** Object URL for a stored photo, cleaned up automatically. */
export function usePhotoURL(photoId: string | undefined) {
  const photo = useLiveQuery(() => (photoId ? db.photos.get(photoId) : undefined), [photoId]);
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!photo) {
      setUrl(undefined);
      return;
    }
    const u = URL.createObjectURL(photo.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [photo]);
  return url;
}

export function useBlobURL(blob: Blob | undefined) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) return setUrl(undefined);
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}
