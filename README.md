# My Hours & Expenses

A simple phone app (installable web app) for logging hours worked and expenses paid in advance, then printing a statement to hand in.

Made for one person, with big buttons and plain words.

## What it does

- **Hours**: type in a day (date, hours, what was done) or take a **photo of the notebook page**; the app reads the handwriting and shows the lines to check before adding them. Lines that were hard to read are outlined in orange.
- **Receipts**: take a photo of one receipt, or of **several receipts laid side by side**; the app splits them into separate lines and reads each total, shop and date. The photo is kept and printed with the invoice.
- **Rates**: hourly rates by start date (set to 25 €/h, then 35 €/h from 1 January 2027). Change them in Settings. Invoices already made keep the rate they were printed with.
- **Invoices**: one invoice is always being filled in, and it can run over as many weeks or months as she likes. When she decides, **Make the invoice** freezes it, names it after its dates and makes a PDF (hours table, receipts table, totals, signature line, receipt photos). She can **email it to herself** to print from the computer, print or share it from the phone, or save the file. A new invoice starts automatically.
- **Paid / not paid**: each invoice has two switches, "Hours paid" and "Receipts refunded", to flip when the money arrives.
- **Totals**: year by year and month by month: earned from work, receipts, and what is paid, waiting, or not invoiced yet. The home screen shows what is still owed.
- **Backup**: everything is stored on the phone (IndexedDB). Settings has "Save a backup" and "Restore a backup".

## How it is built

- Vite + React + TypeScript, installable PWA (works offline, except photo reading).
- Data stays on the device; nothing is stored on a server.
- `api/scan.ts` is a small serverless function that sends a photo to Claude (`claude-opus-5-5`, structured JSON output, server-side refusal fallback enabled) and returns the lines or the receipts. The API key stays on the server.
- `api/email.ts` sends the invoice PDF by email (SMTP via nodemailer) to one fixed address.
- The iOS look uses [Puppertino](https://github.com/codedgar/Puppertino) by codedgar (MIT) and [Phosphor icons](https://phosphoricons.com) (MIT).

## Deploy (Vercel, free plan is enough)

1. Import this repo on [vercel.com](https://vercel.com/new). Framework preset: **Vite** (auto-detected).
2. In **Settings > Environment Variables** add:
   - `ANTHROPIC_API_KEY`: an API key from [platform.claude.com](https://platform.claude.com).
   - `APP_ACCESS_CODE`: any short code (e.g. `maman2026`). It stops strangers from using the photo reader and the email button.
   - For **Email it to me** (optional; the button only appears once these are set):
     - `EMAIL_TO`: the address the invoices go to (hers).
     - `SMTP_USER`: a Gmail address that sends them (can be the same one).
     - `SMTP_PASS`: a Gmail **app password** for that account (Google Account > Security > 2-Step Verification > App passwords). Not the normal password.
     - `SMTP_HOST` / `SMTP_PORT`: only for a provider other than Gmail (defaults `smtp.gmail.com` / `465`).
3. Deploy, open the URL on her iPhone in **Safari**, go to Settings (⚙️), enter her name, the employer's name and the access code.
4. Share button → **Add to Home Screen**.

Photo reading costs a few cents per photo on the Claude API.

## Develop

```bash
npm install
npm run dev        # app only (photo reading needs `vercel dev` for /api)
npm run build
```
