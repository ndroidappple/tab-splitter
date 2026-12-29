# Design brief

_Last updated: 2026-12-28 · Status: direction set by Nick (minimal and elegant, memorably smooth). he approved the prototype, `design/quiet.html`, and it's built into the app._

## Product
- **Purpose:** the person who paid gets paid back without working out who had what.
- **Pitch:** send one link, and everyone claims their own.
- **Primary user:** the host, a few times a month. **Secondary:** friends, once per dinner, who have never seen it.
- **Platform:** phone browser. No app and no account, for anyone.

## Where it wins and where it doesn't
Venmo (receipt scanning, Nov 2026) and Splitwise (Itemize, Oct 2026) both read receipts for free. Reading the receipt isn't the product.

| | Decision |
|---|---|
| Tables of 6 or more, shared plates, mixed payment apps | Compete here. The host's effort stays flat as the table grows; Venmo's grows with every item. |
| Two or three people who all use Venmo | Don't chase it. |
| Friends' photos, pushed payment requests, knowing a payment landed | Can't match. It would take accounts or a payments partner. |

## Core journeys
1. **Host:** photo → tip → who was there → QR code. At most 4 taps after the photo with a group seen before.
2. **Friend:** open → tap a name → claim → pay. No instructions needed.
3. **Host, later:** see who hasn't paid and nudge them.

## How it should feel
The host: "it's off my plate". A friend: "that was painless, and a bit fun".

- minimal, not bare
- elegant, not precious
- smooth, not showy

Three themed directions (a diner guest check, full-color blocks, a matchbook) were tried first and turned down as overstimulating. No props, no themes, no celebrations.

## The look
- **Type:** Hanken Grotesk, one family. One light number at 60px, everything else 15 to 30px.
- **Color:** white (near-black at night), ink, one grey, and one wine red. The red marks only what's yours and what's next.
- **Shape:** lines and space. No cards, shadows, avatars or icons beyond the tick.

## Every screen says what to do
Each screen answers three questions, always in the same places:

1. **What is this?** The title: "What did you have?", "Phil owes you".
2. **What do I do?** The line under it: "Tap everything you had."
3. **What happens next?** The button: "Review and pay", "Send Phil their bill". Never "Continue" or "OK".

**Say exactly what the tap does.** If it opens a menu, copies something or only makes a note, the words say so: "Add a photo" (camera, library or files), "Copy Nick's Zelle", "Unmark as paid". What a friend has told the app isn't a fact until the payer confirms it, so it reads "says they paid". Before adding a label, read what its handler does.

The number always has a label under it, and never counts something that might not be true yet (what nobody has
picked isn't "owed"). When there's nothing left to do, the screen says that too. The host's screen changes with
the tab: show the code, wait, deal with what nobody picked, collect, close.

## How it moves
1. **The number never leaves its place.** It rolls digit by digit. Once you've paid, it settles down the page.
2. **The button never moves or changes shape.** Only its words change.
3. **Finished things fade first, then what's left travels.** Nothing crosses anything else on the way.
4. One curve and about half a second for everything. Reduce Motion turns it all off.

## Rules
- A new tab never opens on a list of chores. What's unclaimed stays folded while people are still picking.
- Ask about the exception and offer the action: someone else paid, an even split, tax shown separately.
- The memorable part is that the list you picked from becomes your bill, without a new screen.

## The receipt in the bow tie
The app icon and the general link preview: a white receipt on the wine red, with round glasses, a bow tie and a small smile. He's composed: no open mouth, no waving, no blush. He stays off the picking and paying screens, where nothing should compete with the number and the button. `design/icon.svg` is the original.

## Out of bounds
- Cream grounds, floating receipt cards and round colored initials: that's the look of the App Store's "splitty".
- Venmo's grey pills on white, or its blue anywhere but the pay button.

## Name
Apiece, picked by Nick on 2026-12-28: it means what the app works out. It was Splitty before, which clashed with an App Store app that has used that name since 2020. A quick search found no App Store app called Apiece; do a trademark check before any launch.
