// Serverless function (Vercel): emails a finished invoice PDF to the address
// set in EMAIL_TO, so it can be printed from a computer.
import nodemailer from "nodemailer";

const MAX_PDF_B64 = 4_200_000; // Vercel request bodies are limited to 4.5 MB

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

function config() {
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const to = process.env.EMAIL_TO || user;
  if (!user || !pass || !to) return null;
  return {
    to,
    user,
    transport: nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port: Number(process.env.SMTP_PORT || 465),
      secure: Number(process.env.SMTP_PORT || 465) === 465,
      auth: { user, pass },
    }),
  };
}

function authorised(request: Request) {
  const code = process.env.APP_ACCESS_CODE;
  return !code || request.headers.get("x-access-code") === code;
}

/** Tells the app whether email is set up, and to which address (partly hidden). */
export async function GET(request: Request): Promise<Response> {
  if (!authorised(request)) return json(401, { error: "wrong_code" });
  const c = config();
  if (!c) return json(200, { configured: false });
  const masked = c.to.replace(/^(.).*?(.)@/, "$1•••$2@");
  return json(200, { configured: true, to: masked });
}

export async function POST(request: Request): Promise<Response> {
  if (!authorised(request)) return json(401, { error: "wrong_code" });
  const c = config();
  if (!c) return json(500, { error: "not_configured" });

  let body: { pdf?: string; fileName?: string; subject?: string; text?: string };
  try {
    body = await request.json();
  } catch {
    return json(400, { error: "bad_request" });
  }
  const { pdf, fileName = "invoice.pdf", subject = "Invoice", text = "" } = body;
  if (typeof pdf !== "string" || !pdf) return json(400, { error: "bad_request" });
  if (pdf.length > MAX_PDF_B64) return json(413, { error: "too_big" });

  try {
    await c.transport.sendMail({
      from: `"My Hours" <${c.user}>`,
      to: c.to,
      subject: subject.slice(0, 200),
      text: `${text.slice(0, 2000)}\n\nThe invoice is attached as a PDF, ready to print.`,
      attachments: [{ filename: fileName.replace(/[^\w.\- ]/g, "_").slice(0, 120), content: pdf, encoding: "base64" }],
    });
    return json(200, { ok: true });
  } catch (err) {
    console.error("email failed", err);
    return json(502, { error: "send_failed" });
  }
}
