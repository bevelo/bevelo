# Batch specs

These are the specifications the kit was built from. Each one was handed to an
agent (or written for a session) as the contract for a batch of files, and the
result was reviewed against it before the batch was integrated.

They are kept because they are the **record of what was promised** for each
batch: the acceptance floor (how many tests), the API, and — where it mattered —
the alternatives that were rejected and why. A component's own header carries the
decisions that survived; a spec carries the ones that had to be argued first.

Reading order, if you want the story:

1. `conformance`, `platform`, `calendar`, `sortable`, `virtual-list` — the kernel
   and the first domains, where the layering was fixed.
2. `forms`, `disclosure`, `navigation`, `display` — the first component batches.
3. `positioning-overlays`, `dialog-batch`, `menus`, `pickers`, `date-family`,
   `input-batch`, `layout-batch`, `command-media`, `misc-components` — the rest of
   the component set.
4. `fixes-*`, `polish-*`, `a11y-wrap`, `ssr-ids`, `audit-close` — the audit
   rounds, each pinned to an entry in docs/COMPONENT-BUGS.md.
5. `attaching`, `react-children`, `web`, `motion-layout`, `motion-orchestration`,
   `date-timezone`, `dnd-modifiers`, `dnd-multi-container`, `virtual-headers`,
   `table`, `tree-grid`, `examples-table` — the layers and the last component block.

The plan they added up to is docs/PLAN-COMPLETE.md; the gate every batch had to pass
is in the README.
