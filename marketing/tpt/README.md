# Teachers Pay Teachers worksheet sets

Made by `scripts/worksheets-pdf.ts` from `/worksheets` (docs/claude/practice-page-ui.md, Worksheets).

    bun run scripts/worksheets-pdf.ts      # APP=<dev server> OUT=marketing/tpt/sets ONLY=<slug part> OFFER=1

Each set: `<slug>.pdf` (cover, then 10 exercises with nothing under the notes
and a QR code on each sheet), four square thumbnails (`-1-cover`, `-2-sheet`,
`-3-last`, `-4-more`), and `<slug>.json` with the listing's title,
description, grades and price. `sets-v2/products.md` lists all 56 (24 choir,
24 band, 8 orchestra). `UNDER=solfege` or `UNDER=names` makes those editions. The PDFs are
not committed (about 44 MB). `out/` and `sets/` are earlier runs (answer keys,
an offer page) and can be deleted.

Before listing:
- The QR codes open level and step links on https://abc-sightreading.com;
  the NYSSMA links' `range=` and the accidental fix (3 December 2026) must be
  on main first.
- No offer page or code in what goes on TpT (its seller guidelines forbid
  steering buyers to another business); `/tpt` is for use elsewhere.
- Listings are made as drafts and published only when Blaine says so.
