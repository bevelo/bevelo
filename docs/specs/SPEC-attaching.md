# The attaching layer: behaviour on host markup

Every component so far owns its DOM (a description tree it renders). The other half of a real
kit is the opposite: the host writes the markup, and the kit supplies behaviour — this is what
a dialog, tabs or a menu look like in a page that already has its own HTML.

## Files
- packages/core/src/attaching.ts (new: the contract)
- packages/core/src/components/attached-tabs.ts (new: the first component built on it)
- packages/core/test/attaching.test.ts and packages/core/test/attached-tabs.test.ts

## Contract (attaching.ts)

    interface Attachable {
      attach(root: HTMLElement, context: AttachContext): (() => void) | void;
      update?(root: HTMLElement, context: AttachContext): void;
    }

    interface AttachContext {
      readonly props: ReadonlySignal<Record<string, unknown>>;
      parts(role: string): HTMLElement[];   // elements marked data-<role>, document order
      part(role: string): HTMLElement | undefined;
      announce(text: string, options?: { priority?: "polite" | "assertive" }): void;
      set(role: string, attrs: Record<string, string | undefined>): void;  // writes + remembers
    }

    export function attach(definition, options: { root, props? }): { update, dispose, api }

Design rules, and the reasons:
- **No rendering.** The layer never creates, moves or removes host nodes; it writes attributes
  (aria-*, data-state) and adds listeners. That is the difference from a component: the DOM is
  the host's, so the kit must not own it.
- Roles are discovered through data-<role> attributes and re-read on every update (the host may
  add items after mount), which is why parts() is a function rather than a snapshot.
- Full ARIA for the pattern, written once: ids wired between trigger and panel (only when the
  host did not set them), aria-expanded/aria-controls/aria-selected, roving tabindex,
  data-state for styling.
- Listeners are delegated on the root where possible; every listener is removed on dispose and
  every attribute the layer wrote is restored to its previous value.

## attached-tabs.ts
A tabs behaviour for host markup: data-tabs (root), data-tab (buttons), data-tab-panel (panels
matched by data-value). Props: value, defaultValue, orientation, activationMode, onValueChange.
Sets role=tablist/tab/tabpanel, ids, aria-selected, aria-controls/labelledby, roving tabindex,
hidden on inactive panels; handles ArrowLeft/Right/Home/End (+ vertical), Enter/Space in manual
mode, and clicking. Export the factory shape attach() takes.

## Tests
attaching (>= 10): attach writes attributes and listeners and dispose restores them; parts()
reads document order and re-reads after the host adds an element; part() returns the first;
announce reaches the platform announcer (setAnnouncer stub); update runs after attach; dispose
is idempotent.
attached-tabs (>= 12): ARIA and ids on host markup; a host-provided id is not overwritten;
click selects; arrows move and select in automatic mode; manual mode selects on Enter; Home/End;
panels hidden/shown; exactly one tabindex=0; vertical switches the arrow axis; a tab added after
mount is picked up; dispose restores the host attributes.

Write ONLY the files listed. Never edit shared files or another package's files. A hanging test
is your bug. No console/process debug output. Report: files, tests, decisions, deviations.