# KASA: Keep Accounting Sensible Always

Point of sale, inventory and accounting for a small retail store. It runs in the browser, keeps selling when the internet drops, and gives the owner a clear view of stock, debts and profit.

I built it for a pet shop that tracked everything on paper and in spreadsheets. The shop has used it for daily sales since 2025. The interface is in Turkish and amounts are in Turkish lira.

## Features

**Sales**
- Barcode-driven checkout with cash, card, store credit and split payments
- Online channel sales (marketplace and delivery apps) with per-channel commission
- Uber Eats Trendyol Go and Yemeksepeti orders matched by barcode or name, approved from a notification, with cancellations reversed
- Refunds and partial refunds with automatic stock and balance correction
- Weighed and split products, e.g. selling loose food from an opened bag
- Works offline. Sales are queued locally and sync when the connection returns

**Inventory**
- Products with barcodes, categories, units, weights and images
- Weighted average cost, updated on every purchase
- Stock adjustments, low-stock and depletion tracking
- Barcode label printing on A4 sheets (3 × 7)

**Suppliers and customers**
- Purchase entries, supplier balances and payments (cash, bank transfer, cheque)
- A reorder assistant that suggests quantities from recent net demand
- Customer accounts with store credit, payments and manual debt entries

**Reporting**
- Dashboard, daily cash report and income and expense reports
- Net cash flow, best sellers, stock value, and customer and supplier balances
- PDF and Excel export

**Administration**
- Admin and cashier roles, enforced in Firestore security rules
- PIN lock screen with an inactivity timeout for shared counters
- Activity log, in-app bug reports and diagnostics
- Maintenance tools: product inspector, duplicate merging, image checks and a profit optimizer

## Tech stack

| Layer | |
|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript |
| UI | Tailwind CSS 4, shadcn/ui (Radix), Recharts, Lucide |
| Data | Cloud Firestore with offline persistence, Firebase Authentication |
| Server | Next.js route handlers with the Firebase Admin SDK |
| Storage | Cloudflare R2 (S3-compatible) for product images |
| Offline | Serwist service worker, installable as a PWA |
| Documents | jsPDF, SheetJS, react-barcode, ZXing |

## How it works

- **Client-first.** Most reads and writes go straight from the browser to Firestore. Access control lives in [`firestore.rules`](firestore.rules), not in the UI. Firestore's IndexedDB cache keeps the POS working offline.
- **Precomputed daily stats.** Sales, refunds, expenses and payments write small deltas into per-day summary documents. Dashboards and reports read a few summaries instead of scanning the full transaction history. This keeps the app within Firestore's free-tier read limits.
- **Privileged work on the server.** Image uploads and the reorder statistics rebuild run in route handlers under `app/api`. They check the caller's Firebase ID token and admin role with the Admin SDK.

## Project structure

```
app/            Routes (App Router) and API route handlers
components/     Feature components and modals; components/ui holds shadcn/ui primitives
contexts/       Shared data providers (products, customers, auth, session lock)
hooks/          Data hooks on top of Firestore
lib/
  firebase/     Firestore data access: sales, purchases, refunds, stats
  reorder/      Reorder assistant logic
  search/       Turkish-aware product and entity search
  server/       Admin SDK and R2 clients (server only)
  stats/        Daily statistics core
  utils/        Calculations and PDF and Excel generators
scripts/        Operational scripts
tests/          Unit tests (node:test)
types/          Shared domain types
```

## Getting started

### Prerequisites

- Node.js 22 or later
- A Firebase project with Firestore and Email/Password authentication enabled
- A Cloudflare R2 bucket with a public URL, for product images
- The [Firebase CLI](https://firebase.google.com/docs/cli), to deploy rules and indexes

### Setup

```bash
git clone https://github.com/eesaydin/kasa.git
cd kasa
npm install
cp .env.example .env.local
cp .firebaserc.example .firebaserc
```

1. Fill in `.env.local`. The web app config comes from the Firebase console. The service account key comes from *Project settings › Service accounts*.
2. Set your project ID in `.firebaserc`. Then deploy the security rules and indexes:
   ```bash
   firebase deploy --only firestore
   ```
3. Create the first user in Firebase Authentication. Then add a matching document in the `users` collection, using the user's UID as the document ID:
   ```json
   { "email": "owner@example.com", "name": "Owner", "role": "admin", "isActive": true }
   ```
4. Start the development server and sign in:
   ```bash
   npm run dev
   ```

### Branding

The repository ships with a neutral default brand in `public/brand/`. To use your own, set `NEXT_PUBLIC_STORE_NAME` and point `BRAND_ASSETS_URL` to a folder with the same file names, for example on your CDN. The app proxies `/brand/*` to that folder, so no CORS setup is needed.

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Production build, including the service worker |
| `npm start` | Serve the production build |
| `npm test` | Run unit tests |
| `npm run typecheck` | Type-check the project |
| `npx tsx scripts/backfill-daily-stats.ts` | Rebuild daily summaries from raw data (dry run by default; pass `--write` to apply) |

## License

Copyright © 2025–2026 Enes Aydın. All rights reserved.

The source is public for reference only. It is not licensed for use, modification or redistribution. See [LICENSE](LICENSE).
