# My Hours & Expenses

A simple phone app (installable web app) for logging hours worked and expenses paid in advance, then printing a statement to hand in.

Made for one person, with big buttons and plain words.

## What it does

- **Hours**: type in a day (date, hours, what was done) or take a **photo of the notebook page**; the app reads the handwriting and shows the lines to check before adding them. Lines that were hard to read are shown in yellow.
- **Receipts**: take a photo of each receipt; the app reads the total, shop and date. The photo is kept and printed with the statement.
- **Rates**: hourly rates by start date (set to 25 €/h, then 35 €/h from 1 January 2027). Change them in Settings. Hours already handed in keep the rate they were printed with.
- **Statements**: one statement is always being filled in. **Finish & print** freezes it, makes a PDF (hours table, receipts table, totals, signature line, receipt photos) and opens the phone's share sheet to **Print** (AirPrint) or **Mail** it. A new statement starts automatically.
- **Paid / not paid**: each handed-in statement has two big ticks, "Paid" for the work and "Refunded" for the receipts.
- **Totals**: year by year and month by month: earned from work, receipts, and what is paid, waiting, or not handed in yet. The home screen shows what is still owed.
- **Backup**: everything is stored on the phone (IndexedDB). Settings has "Save a backup file" and "Restore".

## How it is built

- Vite + React + TypeScript, installable PWA (works offline, except photo reading).
- Data stays on the device; nothing is stored on a server.
- `api/scan.ts` is a small serverless function that sends a photo to Claude (`claude-opus-5-5`, structured JSON output, server-side refusal fallback enabled) and returns the lines or the receipt total. The API key stays on the server.

## Deploy (Vercel, free plan is enough)

1. Import this repo on [vercel.com](https://vercel.com/new). Framework preset: **Vite** (auto-detected).
2. In **Settings > Environment Variables** add:
   - `ANTHROPIC_API_KEY`: an API key from [platform.claude.com](https://platform.claude.com).
   - `APP_ACCESS_CODE`: any short code (e.g. `maman2026`). It stops strangers from using the photo reader.
3. Deploy, open the URL on her iPhone in **Safari**, go to Settings (⚙️), enter her name, the employer's name and the access code.
4. Share button → **Add to Home Screen**.

Photo reading costs a few cents per photo on the Claude API.

## Develop

```bash
npm install
npm run dev        # app only (photo reading needs `vercel dev` for /api)
npm run build
```
