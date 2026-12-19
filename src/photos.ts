import { db, newId, type Photo } from "./db";
import { todayISO } from "./util";

/** Shrinks a phone photo so it stores and uploads quickly, keeping it readable. */
export async function compressImage(file: Blob, maxSide: number, quality = 0.82): Promise<Blob> {
  const bitmap = await loadBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap as CanvasImageSource, 0, 0, w, h);
  if ("close" in bitmap) (bitmap as ImageBitmap).close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("compress failed"))), "image/jpeg", quality),
  );
}

async function loadBitmap(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if ("createImageBitmap" in window) {
    try {
      return await createImageBitmap(file);
    } catch {
      /* fall back below */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export async function storePhoto(file: Blob, kind: Photo["kind"]): Promise<Photo> {
  const blob = await compressImage(file, kind === "notebook" ? 2000 : 1600);
  const photo: Photo = { id: newId(), blob, kind, createdAt: Date.now() };
  await db.photos.add(photo);
  return photo;
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

export function blobToDataURL(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

export interface NotebookLine {
  date: string;
  hours: number;
  description: string;
  unsure: boolean;
}
export interface ReceiptRead {
  merchant: string;
  date: string;
  total: number;
  currency: string;
  unsure: boolean;
  note: string;
}
export interface ReceiptsRead {
  receipts: ReceiptRead[];
  note: string;
}

export class ScanError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

export const scanErrorText: Record<string, string> = {
  wrong_code: "The photo reader needs the access code. Ask your helper to put it in Settings.",
  not_configured: "The photo reader isn't switched on yet. You can still type everything in.",
  unreadable: "Sorry, the photo couldn't be read. Try a clearer photo, or type it in.",
  busy: "The photo reader is busy. Please try again in a minute.",
  offline: "No internet connection. The photo is saved; you can type the details in.",
  too_big: "The photo is too large. Please try again.",
  bad_key: "The photo reader's API key is not valid. Your helper needs to fix it on Vercel.",
  upstream: "The photo reader is not answering right now. Please try again later.",
};

async function scan<T>(kind: "notebook" | "receipt", blob: Blob, accessCode: string): Promise<T> {
  if (!navigator.onLine) throw new ScanError("offline");
  const image = await blobToBase64(blob);
  let res: Response;
  try {
    res = await fetch("/api/scan", {
      method: "POST",
      headers: { "content-type": "application/json", "x-access-code": accessCode },
      body: JSON.stringify({ kind, image, mediaType: "image/jpeg", today: todayISO() }),
    });
  } catch {
    throw new ScanError("offline");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ScanError(data.error ?? "unreadable");
  return data.result as T;
}

export const scanNotebook = (blob: Blob, code: string) =>
  scan<{ entries: NotebookLine[]; note: string }>("notebook", blob, code);
export const scanReceipts = (blob: Blob, code: string) => scan<ReceiptsRead>("receipt", blob, code);

export async function emailStatus(code: string): Promise<{ configured: boolean; to?: string } | null> {
  try {
    const res = await fetch("/api/email", { headers: { "x-access-code": code }, cache: "no-store" });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function emailPdf(code: string, pdf: Blob, fileName: string, subject: string, text: string): Promise<string | null> {
  if (!navigator.onLine) return "No internet connection. Please try again later.";
  try {
    const res = await fetch("/api/email", {
      method: "POST",
      headers: { "content-type": "application/json", "x-access-code": code },
      body: JSON.stringify({ pdf: await blobToBase64(pdf), fileName, subject, text }),
    });
    if (res.ok) return null;
    const data = await res.json().catch(() => ({}));
    if (data.error === "too_big") return "This invoice is too large to email. Please use “Print or share” instead.";
    if (data.error === "not_configured") return "Email isn't set up yet. Please use “Print or share” instead.";
    return scanErrorText[data.error] ?? "The email could not be sent. Please try again, or use “Print or share”.";
  } catch {
    return "The email could not be sent. Please check the internet connection.";
  }
}

/** Checks that the server is set up and the access code is right. Returns null when all is well. */
export async function testPhotoReader(accessCode: string): Promise<string | null> {
  try {
    const res = await fetch("/api/scan", { headers: { "x-access-code": accessCode }, cache: "no-store" });
    if (res.ok) return null;
    if (res.status === 404) return "The photo reader is not installed on the server.";
    const data = await res.json().catch(() => ({}));
    return scanErrorText[data.error] ?? `The photo reader answered with error ${res.status}.`;
  } catch {
    return scanErrorText.offline;
  }
}
