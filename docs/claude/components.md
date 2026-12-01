# Building components (behaviour, keyboard, state)

How a new interactive component should behave, adapted for Svelte 4 from the
components.build specification (Hayden Bleasel and shadcn,
https://components.build), which is the standard Radix and shadcn/ui follow.
That spec is written for React; only its principles are kept here. Written
22 November 2026. The look (tokens, `sr-tok`, `sr-btn`, cards) is in
CLAUDE.md under "Look"; this file is about behaviour.

## Where we stand (22 November 2026)

- Svelte **4.2.19**. Bits UI 1.x (the Svelte port of Radix behind
  shadcn-svelte) needs Svelte 5, so it is not an option until Svelte is
  upgraded. Build the behaviour by hand with the patterns below.
- Pop-ups over the page: native `<dialog>` with `use:modal`
  (`src/lib/modal.ts`). Settings popovers on the practice pages (`set-pop`,
  `role="dialog"` with an `aria-label`) are non-modal and stay as they are.
- Pills and toggles: `sr-tok` with `sr-on` and `aria-pressed` (about 240
  uses). That is right for an on/off button.
- About 15 files have a `role="tablist"` or `role="radiogroup"`; only
  `PresetDropdown`, `EducatorStudents` and `GameLevels` have arrow keys.
  The others are still reachable with Tab (they do not set `tabindex="-1"`
  on the unselected items), so nothing is locked out, but they do not
  behave as a screen reader user expects a tab list to. Fix one when you are
  in its file anyway; there is no need for a sweep.

## 1. Pick the right element and role first

Use the HTML element that already does the job, and ARIA only where HTML
has nothing.

| What it is | Use | Not |
|---|---|---|
| Does something | `<button type="button">` | a `div` with on:click |
| Goes somewhere | `<a href>` | a button that sets `location` |
| One on/off setting | `<button aria-pressed>` (`sr-tok`), or `<input type="checkbox">` | `role="switch"` unless it reads as a switch |
| One choice from a few, no panels | `role="radiogroup"` + `role="radio"` + `aria-checked`, or real radio inputs | a row of `aria-pressed` buttons when only one can be on |
| Views that swap a panel | `role="tablist"` / `tab` / `tabpanel`, `aria-selected`, `aria-controls` | radios |
| Shows and hides a section | `<button aria-expanded aria-controls>`, or `<details>` | |
| Pop-up over the page | `<dialog class="sr-modal">` + `use:modal` | `role="dialog"` on a div |
| A number in a range | `<input type="range">` with a label | a custom drag handle |
| Text that changes by itself (scores, "Saved") | `role="status"`; errors `role="alert"` | |

A row of pills where exactly one is on (Meter, Key, Voice) is a radio group,
even when it looks like toggles. A row where several can be on (Rhythms) is
a group of `aria-pressed` buttons in `role="group"` with an `aria-label`.

## 2. Keyboard

Every control works with the keyboard alone, the way the WAI-ARIA Authoring
Practices pattern for its role says:

- **Tabs and radio groups:** one Tab stop for the whole group (roving
  tabindex: the selected item has `tabindex="0"`, the rest `-1`); Left/Right
  (and Up/Down for radios) move and select; Home/End go to the ends; wrap
  around. Only set `tabindex="-1"` on items if the arrow keys are there too,
  or they become unreachable. `onTabKey` in `PresetDropdown.svelte` is the
  model.
- **Menus and popovers:** Esc closes and puts focus back on the button that
  opened it. A non-modal popover also closes on a click outside.
- **Dialogs:** `use:modal` already does focus, Esc and the hand-back; add
  nothing.
- **Practice page shortcuts** (Space plays, F full screen) must not fire
  while focus is in a text field, and Space must never scroll the page
  (the Tap the rhythm fix, f9f4c3a).
- Never remove the focus ring without a replacement: use `focus-visible`
  styling in the `sr-action` colour.

## 3. Name everything

- Every control has an accessible name: its text, an `aria-label` for icon
  buttons (lucide icons), or `aria-labelledby`.
- Groups (`role="group"`, `radiogroup`, `tablist`) get an `aria-label`
  ("Meter", "Preset lists").
- Placeholder text is not a label.
- Touch targets at least 44 by 44 px on student pages (phones, small hands).

## 4. State: let the parent choose, default to the component

A component that holds a value (open, selected tab, chosen level) works
both ways:

- **Uncontrolled** by default: it keeps its own state from a starting prop.
- **Controlled** when the parent needs it: in Svelte 4 that is
  `export let value` used with `bind:value`, plus a `change` event
  (`createEventDispatcher`) for parents that only listen.

```svelte
<script lang="ts">
  import { createEventDispatcher } from "svelte";
  export let value = "levels";            // bind:value to control it
  const dispatch = createEventDispatcher<{ change: string }>();
  function pick(v: string) { if (v !== value) { value = v; dispatch("change", v); } }
</script>
```

Do not mirror a prop into a second local variable and sync the two with
reactive statements both ways; that is how update loops start (one froze
the practice page for students, 66a466b; Watch for, CLAUDE.md).

## 5. Show state with data attributes

Style state from the DOM, not from extra class props:

- `data-state="open|closed"`, `"on|off"`, `"active|inactive"` on the element
  whose state it is, next to the ARIA attribute (ARIA is for assistive
  tech, `data-state` is for CSS; keep both in step).
- `data-slot="trigger"`, `"content"`, `"item"` (kebab case) on the parts of
  a composite component, so a parent can style a child with
  `[data-slot=trigger]` or Tailwind's `has-[[data-slot=content]]` without
  reaching into its internals.
- `data-tour` stays where it is (the walkthrough points at it); `data-state`
  and `data-slot` are separate.

Existing `sr-on` classes are fine; new components should prefer
`data-state`, and a `sr-tok[data-state=on]` selector can sit beside
`.sr-tok.sr-on` in globals.css when the first one needs it.

## 6. Composition: parts, not props

When a component grows a fourth "show this, hide that" prop, split it into
parts that share state through Svelte context:

- `Root` holds the state (`setContext`), `Trigger` toggles it, `Content`
  shows it, `Item` for each entry.
- The parent arranges the parts with slots, so a page can put a Trigger
  wherever it likes without a new prop.
- Keep it to components used in three or more places; a one-off stays one
  file.

## 7. Check before calling it done

- Tab through it with the keyboard only; every control is reachable, its
  focus is visible, and arrows, Esc, Home and End do what section 2 says.
- VoiceOver (Cmd F5 on the Mac): each control reads a name, a role and its
  state ("Meter, 4/4, selected, radio button, 2 of 4").
- At phone width, nothing overflows and targets are big enough.
- A pop-up: Esc closes it and focus returns to its button (Watch for,
  CLAUDE.md).
- Search the project skill `modern-web-guidance` before building anything
  in its list (popovers, anchor positioning, forms, custom selects).
