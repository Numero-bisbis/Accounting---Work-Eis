// Serverless function (Vercel): reads a photo of the notebook or of a receipt
// with Claude and returns structured data. The API key never reaches the phone.
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

const MODEL = "claude-opus-5-5";
const MAX_IMAGE_BYTES = 4_000_000; // base64 length guard (Vercel body limit is 4.5 MB)

const NotebookResult = z.object({
  entries: z.array(
    z.object({
      date: z.string(),
      hours: z.number(),
      description: z.string(),
      unsure: z.boolean(),
    }),
  ),
  note: z.string(),
});

const ReceiptResult = z.object({
  receipts: z.array(
    z.object({
      merchant: z.string(),
      date: z.string(),
      total: z.number(),
      currency: z.string(),
      unsure: z.boolean(),
      note: z.string(),
    }),
  ),
  note: z.string(),
});

const notebookSchema = {
  type: "object",
  additionalProperties: false,
  required: ["entries", "note"],
  properties: {
    entries: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["date", "hours", "description", "unsure"],
        properties: {
          date: { type: "string", description: "YYYY-MM-DD" },
          hours: { type: "number", description: "Decimal hours, e.g. 2.5 for 2h30" },
          description: { type: "string" },
          unsure: { type: "boolean", description: "true if any part of this line was hard to read" },
        },
      },
    },
    note: { type: "string", description: "Short remark for the user, or empty string" },
  },
};

const receiptSchema = {
  type: "object",
  additionalProperties: false,
  required: ["receipts", "note"],
  properties: {
    receipts: {
      type: "array",
      description: "One entry per separate receipt visible in the photo, left to right, top to bottom",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["merchant", "date", "total", "currency", "unsure", "note"],
        properties: {
          merchant: { type: "string" },
          date: { type: "string", description: "YYYY-MM-DD, or empty string if not visible" },
          total: { type: "number", description: "Total amount paid" },
          currency: { type: "string", description: "ISO code, e.g. EUR" },
          unsure: { type: "boolean" },
          note: { type: "string", description: "What was bought, in a few words" },
        },
      },
    },
    note: { type: "string", description: "Short remark for the user, or empty string" },
  },
};

function notebookPrompt(today: string) {
  return `This is a photo of a handwritten notebook page where a person logs the work she did for her employer.
Each line or block usually has a date, what she did, and how many hours.

Extract every work entry you can see. Rules:
- Today's date is ${today}. Write dates as YYYY-MM-DD. If the year is missing, use the most recent past date that matches (never a future date). Dates are usually written day first (European style, e.g. 3/12 = 3 December).
- If a date applies to several lines below it, repeat it for each entry.
- Convert hours to decimal: "2h30" = 2.5, "1h15" = 1.25, "45 min" = 0.75. If she wrote a time range like "9h-12h30", compute the hours (3.5).
- Keep the description short and faithful to what she wrote; fix obvious spelling but don't invent details. Keep it in the language she wrote it in.
- Ignore totals, sums and crossed-out lines.
- Set "unsure" to true for any entry where the date, hours or text was hard to read.
- If the page has no work entries, return an empty list and explain briefly in "note".`;
}

function receiptPrompt(today: string) {
  return `This is a photo of one or more shop receipts or bills that a person paid and needs to be refunded for.
Several receipts may be laid out side by side in the same photo: return one entry for EACH separate receipt, in reading order (left to right, top to bottom). Never merge two receipts, and never split one receipt into several.
Today's date is ${today}.
For each receipt, extract the shop or business name, the purchase date (YYYY-MM-DD, empty string if not visible), and the TOTAL amount actually paid (the final total, after discounts, including tax; not a subtotal, not the amount tendered, not the change). Give the currency as an ISO code (EUR if it shows €).
In "note", say in a few words what was bought (e.g. "groceries", "pharmacy", "fuel").
Set "unsure" to true if that receipt's total or date was hard to read.
If the photo shows no receipt, return an empty list and explain briefly in the top-level "note".`;
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

/** Health check used by the "Test the photo reader" button in Settings. */
export async function GET(request: Request): Promise<Response> {
  const expectedCode = process.env.APP_ACCESS_CODE;
  if (expectedCode && request.headers.get("x-access-code") !== expectedCode) {
    return json(401, { error: "wrong_code" });
  }
  if (!process.env.ANTHROPIC_API_KEY) return json(500, { error: "not_configured" });
  try {
    await new Anthropic().models.retrieve(MODEL);
    return json(200, { ok: true });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) return json(500, { error: "bad_key" });
    if (err instanceof Anthropic.APIError) return json(502, { error: "upstream" });
    return json(500, { error: "server" });
  }
}

export async function POST(request: Request): Promise<Response> {
  const expectedCode = process.env.APP_ACCESS_CODE;
  if (expectedCode && request.headers.get("x-access-code") !== expectedCode) {
    return json(401, { error: "wrong_code" });
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return json(500, { error: "not_configured" });
  }

  let body: { kind?: string; image?: string; mediaType?: string; today?: string };
  try {
    body = await request.json();
  } catch {
    return json(400, { error: "bad_request" });
  }
  const { kind, image, mediaType = "image/jpeg" } = body;
  const today = /^\d{4}-\d{2}-\d{2}$/.test(body.today ?? "") ? body.today! : new Date().toISOString().slice(0, 10);
  if ((kind !== "notebook" && kind !== "receipt") || typeof image !== "string" || !image) {
    return json(400, { error: "bad_request" });
  }
  if (image.length > MAX_IMAGE_BYTES) return json(413, { error: "too_big" });
  if (!["image/jpeg", "image/png", "image/webp"].includes(mediaType)) {
    return json(400, { error: "bad_image_type" });
  }

  const client = new Anthropic();
  const isNotebook = kind === "notebook";

  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      thinking: { type: "adaptive" },
      output_config: {
        effort: isNotebook ? "medium" : "low",
        format: { type: "json_schema", schema: isNotebook ? notebookSchema : receiptSchema },
      },
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: { type: "base64", media_type: mediaType as "image/jpeg", data: image },
            },
            { type: "text", text: isNotebook ? notebookPrompt(today) : receiptPrompt(today) },
          ],
        },
      ],
    });

    if (response.stop_reason === "refusal") return json(422, { error: "unreadable" });
    const text = response.content
      .map((b) => (b.type === "text" ? b.text : ""))
      .join("")
      .trim();
    const parsed = (isNotebook ? NotebookResult : ReceiptResult).safeParse(JSON.parse(text));
    if (!parsed.success) return json(422, { error: "unreadable" });
    return json(200, { kind, result: parsed.data });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return json(429, { error: "busy" });
    if (err instanceof Anthropic.APIError) {
      console.error("Claude API error", err.status, err.message);
      return json(502, { error: "upstream" });
    }
    if (err instanceof SyntaxError) return json(422, { error: "unreadable" });
    console.error(err);
    return json(500, { error: "server" });
  }
}
