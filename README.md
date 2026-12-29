# Apiece

Split any tab in the same sitting. The person who paid snaps the receipt, everyone else opens a link,
taps their name and claims what they had, and pays back on Venmo with one tap. Tax, fees and tip are
split in proportion to what each person had. Friends never need an account or an app.

It started as a one-off for a dinner on October 17 (hence the repo name) and became a general-purpose
bill splitter: a no-build web page, three Netlify Functions, and Claude reading the receipt.

## How a tab goes

1. **The host snaps the receipt** (or types it). Claude reads the lines; the host checks them, taps the tip
   they left (or types what the card was charged), and adds who was there. Groups from earlier tabs are one
   tap, and names are optional: anyone with the link can add themselves. An **even split** is one tap away.
2. **Everyone scans the host's QR code or opens the link** (`/t/<tab id>`), taps their name and claims what they had. Shared
   items split evenly among whoever claimed them. In an even split, people mark only what they skipped.
3. **Everyone pays back.** Tapping your name opens your bill and nothing else: what you had, tax, tip, the
   total, and a Venmo button with the amount filled in. Cash App, PayPal, Zelle and (on Apple devices)
   Apple Cash are under "Pay another way"; Apple has no payment link, so that one opens Messages to the payer. "Something wrong?" leads to the items and the rest of the tab. Their total locks the moment they pay, so later changes
   on the tab can't move it. Closing a tab freezes the items, but anyone who still owes can still pay.
4. **The host tidies up.** Anything nobody claimed shows as "not covered" until the host assigns it,
   splits it across everyone who hasn't paid yet, or covers it. **Send their bill** shares a
   link that opens straight to their own bill (`?p=<person>`).

The host's controls sit behind a private host key in their link (`#h=<host key>`), saved on their
phone. Nobody else can change the receipt, the people or the split.

```mermaid
flowchart LR
  Host["Host's phone"] -->|receipt photo| Scan["/api/scan"]
  Scan -->|Haiku 5.5, Sonnet 5 if the items don't add up| Claude["Claude API"]
  Host -->|create tab, settle| API["/api/tab"]
  Friends["Friends' phones"] -->|claim, mark paid| API
  Friends -->|pay| Venmo
  API <-->|conditional writes| Blobs[("Netlify Blobs")]
  Host -->|Activity as raw data| Report["/api/report"]
  Report --> Blobs
```

## Under the hood

- **One source of truth for the math.** `public/split.mjs` is the split logic, imported by both the
  page and the server, so the total on your phone and the total the server stores always match. All
  amounts are whole cents, and everything beyond the items (tax, fees, tip) is "what the card was
  charged minus the items", shared in proportion.
- **Simultaneous taps don't clobber each other.** Each tab is one JSON document in Netlify Blobs,
  written with conditional (ETag) writes, so five people claiming at once from five phones all land.
- **Receipt reading that checks itself.** Claude Haiku 5.5 reads the photo through a forced tool call
  that returns structured lines. If the items don't add up to the receipt's subtotal, Claude Sonnet 5
  rereads it; if both miss, the result comes back flagged for the host to fix. Reading stops for the
  month at a credit cap (`SCAN_CREDIT_CAP`, default 30), so a busy month can't run up the bill.
- **Links that say what to do.** A shared link is just the link; Messages turns it into a card with a
  picture and a title like "Wild Tomato — pick your items, pay Nick" and everyone's name (up to 12, then "+N more"), or "Anna, pay Nick $23.70 for Wild
  Tomato". Link previews never run JavaScript, so a Netlify Edge Function writes the title and picture
  into the page as it's served. If that fails, the plain page goes out instead. Messages saves the card
  when it's sent, so an old message keeps its old title. The names are labels: a card is one link, so
  Messages can't open a different page for each.
- **Tax and tip apart.** Tax and fees come from the receipt (or are typed in), and the tip is whatever is
  left of the card charge, so every bill adds up. With no tax entered it stays one "Tax, fees and tip" line.
- **A report for the host.** Each tab keeps an event log that phones never receive. `/api/report`
  turns it into milestones and metrics (time to settled, share paid within 2 hours, and so on) behind
  the "activity as raw data" link in the tab's settings.
- **No framework, no build step.** The page is plain HTML and ES modules served from `public/`. The
  only dependencies are `@netlify/blobs` and `@resvg/resvg-wasm` (draws the link picture).

## Put it online (from your phone)

1. Go to app.netlify.com and sign in.
2. Tap **Add new project → Import an existing project → GitHub**, allow access, and pick this repo.
3. Leave every setting as it is (`netlify.toml` already has them) and tap **Deploy**.

Netlify provides the Claude API key to functions on its own (`ANTHROPIC_API_KEY`,
`ANTHROPIC_BASE_URL`); set them yourself to use your own key. Pushing to `main` redeploys to
production (15 credits each on the free plan). Pull requests get a free preview link instead, so test
there first. Deploy previews use their own storage, so trying a preview never changes live tabs.

## How it looks and moves

White, one typeface, and one wine red that only marks what's yours and what's next. Every screen has the same
parts in the same places: a title that says what this is, a line that says what to do, one number, and one
button that says what happens next. The number and the button hold still while the lines around them change,
so the list you pick from becomes your bill. `docs/design/brief.md` has the rules.

## Tests

```bash
npm test
```

Plays tabs through the server code: host-only actions, locks, leftovers, even split, to-the-cent checks
on 3,000 random tabs, receipt reading (with both models faked) and the monthly cap.

```bash
npm i --no-save jsdom && npm run test:page
```

Drives the real page through a whole tab on three simulated phones.

## What's where

| File | What it does |
| --- | --- |
| `public/index.html`, `public/app.mjs` | the page |
| `public/qr.mjs` | the tab's QR code, drawn on the phone (vendored `uqr`, MIT) |
| `public/page.mjs` | how one screen becomes the next: updates only what changed, and moves what stays |
| `public/motion.mjs` | the springs behind sheets and toasts |
| `public/fonts/` | Hanken Grotesk (OFL) |
| `public/split.mjs` | the split math, shared by the page and the server |
| `netlify/lib/core.mjs`, `netlify/functions/tab.mjs` | the tab API at `/api/tab` |
| `netlify/edge-functions/tab-link.mjs`, `netlify/lib/link-card.mjs` | the link preview card for `/t/<tab id>` |
| `netlify/functions/card.mjs`, `netlify/lib/names-card.mjs`, `netlify/card/` | the card picture with everyone's name, drawn at `/card/<tab id>/…png` |
| `design/link-cards/*.svg` | the card pictures, rendered at 1200×630 to `public/cards/*.jpg` |
| `netlify/lib/store.mjs` | Netlify Blobs storage (separate per deploy preview) |
| `netlify/lib/read-receipt.mjs`, `netlify/lib/scan.mjs`, `netlify/functions/scan.mjs` | receipt reading at `/api/scan` |
| `netlify/lib/report.mjs`, `netlify/functions/report.mjs` | the host's report at `/api/report` |
| `tests/run.mjs`, `tests/page.mjs`, `tests/fake-store.mjs` | the server tests and the three-phone page test |
