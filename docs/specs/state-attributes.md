# The reference's state attributes, so its stylesheets land

Read /Users/milo/work/ui-sdk-repo (the reference source) freely; the live site is https://ui-sdk.dev. Network works. Sibling agents edit other files; write only yours. Dev servers: docs 5321 (fumadocs), playground 5320 (fixtures), vite preview 5323.

All 54 ported component stylesheets are in `examples/styles/components/`. Their selectors expect the
reference's state vocabulary, and our DOM does not emit it. Audit result: **496 selectors** miss a
structural or state attribute. Close that gap.

## Files (yours)
- packages/core/src/components/*.ts (state attributes only)
- packages/core/test/state-attributes.test.ts (new: the attribute each component emits, per state)

## High-value attributes (from the reference's CSS and its adapters)
| reference attribute | where | our equivalent today |
|---|---|---|
| `data-highlighted` | menu/listbox/select/combobox/autocomplete/command items | none (focus is DOM only) |
| `data-readonly` / `data-invalid` on the control root | checkbox, radio, switch, input, textarea, select, slider | only data-state/data-disabled |
| `data-front` / `data-expanded` / `data-swipe-direction` | toast | none |
| `data-variant` | collapsible (card/ghost) | none |
| `data-activation-direction`, `[data-slot=tabs-indicator]` | tabs | none |
| `data-starting-style` / `data-ending-style` | overlays while animating | none |
| `data-valid` / `data-invalid` on form fields | field/input | partial |
| `data-level` | tree items | none |

## Rules
- These are observable state attributes: they must be **true** (a highlighted item is the one the
  keyboard is on; readonly means the component refuses edits). Do not emit a constant.
- Do not change roles, keys, focus behaviour or the machine unless a state was genuinely missing
  (e.g. implementing `highlighted` for menus means tracking the roving index in the description).
- `examples/styles/components/*.css` and `packages/styles/src/base.css` are not yours: only emit the
  attributes, and list what a CSS owner could now unlock.

## Acceptance
- Test per component: the attribute appears/disappears with the state (a driven interaction, not a
  prop poke), and the existing suites stay green; core coverage gate passes.
- Report: the attribute table you implemented and the selectors it unlocks.