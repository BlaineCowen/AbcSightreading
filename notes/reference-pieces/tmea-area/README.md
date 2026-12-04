# TMEA Area sight-reading, 2014-2024

The soprano line of every past Area round melody in TMEA's
PastAreaSightreading20142024.pdf (2014-2020, 2022-2024 and two 3/4
examples; there is no 2021). Each year's four parts are one melody in four
keys. Transcribed 4 December 2026 with music-ocr's Transcoda engine as the
draft, every note checked against the page; then each melody's steps and
rhythm matched the OMR reading of at least three of its four parts.

Compare our TMEA Level IV Soprano with them:

    bun run notes/reference-pieces/tmea-area/ours.ts > /tmp/ours.abc   # LEVEL=4 N=25
    python3 notes/reference-pieces/tmea-area/compare.py notes/reference-pieces/tmea-area/tmea-area-2014-2024.abc /tmp/ours.abc

What came of it is in docs/claude/unison-and-levels.md (TMEA section).
