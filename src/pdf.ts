import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { db, type Expense, type Settings, type Statement, type WorkEntry } from "./db";
import { blobToDataURL, compressImage } from "./photos";

const shrink = (b: Blob, side: number, q: number) => compressImage(b, side, q);
import { byDate, entryAmount, entryRate, fmtDate, fmtHours, fmtMoney, totals } from "./util";

// Standard PDF fonts can't draw the special spaces some locales use in numbers.
const clean = (s: string) => s.replace(/[\u202f\u00a0\u2009]/g, " ").replace(/[’]/g, "'");

export async function loadStatementData(statementId: string) {
  const [statement, work, expenses] = await Promise.all([
    db.statements.get(statementId),
    db.work.where("statementId").equals(statementId).toArray(),
    db.expenses.where("statementId").equals(statementId).toArray(),
  ]);
  return { statement: statement!, work: work.sort(byDate), expenses: expenses.sort(byDate) };
}


export async function buildStatementPdf(
  st: Statement,
  work: WorkEntry[],
  expenses: Expense[],
  settings: Settings,
): Promise<Blob> {
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const money = (n: number) => clean(fmtMoney(n, settings.currency));
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const M = 16;
  const t = totals(work, expenses, settings);
  const dates = [...work.map((w) => w.date), ...expenses.map((e) => e.date)].filter(Boolean).sort();
  const longDate = (s: string) => clean(fmtDate(s, { day: "numeric", month: "long", year: "numeric" }));
  const shortDate = (s: string) => clean(fmtDate(s, { day: "2-digit", month: "2-digit", year: "numeric" }));
  const issued = clean(new Date(st.sentAt ?? Date.now()).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }));

  // ---- Header
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text("Invoice: hours worked & expenses", M, 22);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(90);
  doc.text(clean(`Invoice no. ${st.number} · ${st.name}`), M, 29);
  doc.setTextColor(0);

  let y = 40;
  doc.setFontSize(11);
  const info: [string, string][] = [
    ["From", settings.workerName || "—"],
    ["To", settings.employerName || "—"],
    ["Period", dates.length ? `${longDate(dates[0])} to ${longDate(dates[dates.length - 1])}` : "—"],
    ["Date", issued],
  ];
  for (const [k, v] of info) {
    doc.setFont("helvetica", "bold");
    doc.text(k, M, y);
    doc.setFont("helvetica", "normal");
    doc.text(clean(v), M + 22, y);
    y += 6;
  }

  // ---- Summary box
  y += 3;
  doc.setDrawColor(31, 95, 139);
  doc.setFillColor(238, 244, 249);
  doc.roundedRect(M, y, pageW - 2 * M, 30, 2, 2, "FD");
  doc.setFontSize(11);
  const col = (pageW - 2 * M) / 3;
  const summary: [string, string][] = [
    [`Work (${clean(fmtHours(t.hours))})`, money(t.workTotal)],
    [`Expenses (${expenses.length})`, money(t.expenseTotal)],
    ["Total due", money(t.grand)],
  ];
  summary.forEach(([label, val], i) => {
    const x = M + col * i + 6;
    doc.setFont("helvetica", "normal");
    doc.text(label, x, y + 10);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(i === 2 ? 16 : 14);
    doc.text(val, x, y + 21);
    doc.setFontSize(11);
  });
  y += 40;

  // ---- Hours table
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("1. Hours worked", M, y);
  autoTable(doc, {
    startY: y + 3,
    margin: { left: M, right: M },
    head: [["Date", "What was done", "Hours", "Rate", "Amount"]],
    body: work.length
      ? work.map((w) => [
          shortDate(w.date),
          clean(w.description || ""),
          clean(fmtHours(w.hours)),
          money(entryRate(w, settings)),
          money(entryAmount(w, settings)),
        ])
      : [["", "No hours in this invoice", "", "", ""]],
    foot: [["", "Total", clean(fmtHours(t.hours)), "", money(t.workTotal)]],
    styles: { fontSize: 10, cellPadding: 2, valign: "top" },
    headStyles: { fillColor: [31, 95, 139] },
    footStyles: { fillColor: [230, 230, 230], textColor: 0, fontStyle: "bold" },
    columnStyles: {
      0: { cellWidth: 24 },
      2: { halign: "right", cellWidth: 20 },
      3: { halign: "right", cellWidth: 22 },
      4: { halign: "right", cellWidth: 26 },
    },
    showFoot: "lastPage",
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;

  // ---- Expenses table
  if (y > pageH - 50) {
    doc.addPage();
    y = 20;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("2. Expenses paid in advance (to be refunded)", M, y);
  autoTable(doc, {
    startY: y + 3,
    margin: { left: M, right: M },
    head: [["No.", "Date", "Shop / business", "Details", "Amount"]],
    body: expenses.length
      ? expenses.map((e, i) => [String(i + 1), shortDate(e.date), clean(e.merchant), clean(e.note), money(e.amount)])
      : [["", "", "No expenses in this invoice", "", ""]],
    foot: [["", "", "Total", "", money(t.expenseTotal)]],
    styles: { fontSize: 10, cellPadding: 2, valign: "top" },
    headStyles: { fillColor: [31, 95, 139] },
    footStyles: { fillColor: [230, 230, 230], textColor: 0, fontStyle: "bold" },
    columnStyles: { 0: { cellWidth: 12 }, 1: { cellWidth: 24 }, 4: { halign: "right", cellWidth: 26 } },
    showFoot: "lastPage",
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 14;

  // ---- Total + signature
  if (y > pageH - 45) {
    doc.addPage();
    y = 24;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(`Total due: ${money(t.workTotal)} + ${money(t.expenseTotal)} = ${money(t.grand)}`, M, y);
  y += 18;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.line(M, y, M + 70, y);
  doc.line(pageW - M - 70, y, pageW - M, y);
  doc.text("Signature", M, y + 5);
  doc.text("Received / paid on", pageW - M - 70, y + 5);

  // ---- Receipt photos, two per page. One photo can hold several receipts.
  const byPhoto = new Map<string, number[]>();
  expenses.forEach((e, i) => {
    if (!e.photoId) return;
    if (!byPhoto.has(e.photoId)) byPhoto.set(e.photoId, []);
    byPhoto.get(e.photoId)!.push(i + 1);
  });
  let k = 0;
  for (const [photoId, numbers] of byPhoto) {
    const photo = await db.photos.get(photoId);
    if (!photo) continue;
    const slotH = (pageH - 2 * M - 10) / 2;
    if (k % 2 === 0) doc.addPage();
    const top = M + (k % 2) * (slotH + 10);
    const first = expenses[numbers[0] - 1];
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    const label =
      numbers.length === 1
        ? `Receipt no. ${numbers[0]} · ${first.merchant || ""} · ${shortDate(first.date)} · ${money(first.amount)}`
        : `Receipts no. ${numbers.join(", ")} · ${money(numbers.reduce((a, n) => a + expenses[n - 1].amount, 0))}`;
    doc.text(clean(label), M, top + 4);
    // Smaller copy for the PDF so it stays light enough to email.
    const small = await shrink(photo.blob, 1400, 0.72);
    const dataUrl = await blobToDataURL(small);
    const { width, height } = await imageSize(dataUrl);
    const maxW = pageW - 2 * M;
    const maxH = slotH - 8;
    const scale = Math.min(maxW / width, maxH / height);
    const w = width * scale;
    const h = height * scale;
    doc.addImage(dataUrl, "JPEG", M + (maxW - w) / 2, top + 7, w, h, undefined, "FAST");
    k++;
  }

  // Page numbers
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(120);
    doc.text(`Invoice no. ${st.number} · page ${p} of ${pages}`, pageW - M, pageH - 8, { align: "right" });
    doc.setTextColor(0);
  }

  return doc.output("blob");
}

function imageSize(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = reject;
    img.src = src;
  });
}

