# Compound overlays for React: Popover, Dialog, Tooltip

The compound Menu landed; the same idiom is expected of the other three overlays, which today
take `anchor` + `open` props and hand-built description children. A React host should be able to
write:

    <Popover>
      <PopoverTrigger><Button onClick={...}>Details</Button></PopoverTrigger>
      <PopoverContent>…</PopoverContent>
    </Popover>

    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger><Button>Delete…</Button></DialogTrigger>
      <DialogContent label="Delete project">
        <DialogTitle>Delete project</DialogTitle>
        <DialogDescription>This cannot be undone.</DialogDescription>
        <DialogActions><Button onClick={close}>Cancel</Button><Button onClick={confirm}>Delete</Button></DialogActions>
      </DialogContent>
    </Dialog>

    <Tooltip content="Copy to clipboard"><Button>Copy</Button></Tooltip>

Read packages/react/src/compound/menu.tsx first: this batch follows the same architecture (parts
are markers, the root walks children, the root renders the core component with the anchor element
the trigger registered). Keep the three families consistent with each other and with Menu.

## Files
- packages/react/src/compound/popover.tsx (new)
- packages/react/src/compound/dialog.tsx (new)
- packages/react/src/compound/tooltip.tsx (new)
- packages/react/src/index.ts (edit: the compound families take the idiomatic names; the generated
  wrappers keep theirs under `PopoverData`/`DialogData`/`TooltipData`, exactly like `MenuData`)
- packages/react/test/compound-overlays.test.tsx (new, >= 18 tests)

## Contracts to implement

**Popover** — `Popover` (props: open, defaultOpen, placement, offset, modal, onOpenChange),
`PopoverTrigger` (renders its child element — not a new button — attaching a ref so the popover
anchors to it; use `cloneElement` or a wrapper element, and document which), `PopoverContent`
(children become the panel's description children via toChildren). The trigger's own onClick must
still run (after the toggle), and `aria-expanded`/`aria-controls` must be written onto the trigger
element.

**Dialog** — `Dialog` (open, defaultOpen, modal, dismissible, initialFocus, onOpenChange),
`DialogTrigger` (same trigger contract, opens the dialog), `DialogContent` (label prop →
`aria-label`; children are the panel content), `DialogTitle` / `DialogDescription` (render their
text into the panel's content and id them so the panel's aria-labelledby/describedby point at
them — this needs the panel to accept a label id, so if the core dialog cannot express it, say so
and use `label` text instead, documenting the limitation), `DialogActions` (a row at the end of
the content), `DialogClose` (a button that closes).

**Tooltip** — `Tooltip` (props: open, defaultOpen, delayDuration, closeDelay, placement, anchor,
onOpenChange), `TooltipTrigger` (its child is the anchor; hover/focus wiring with the delays goes
through the core tooltip's api — show on pointerenter/focus, hide on pointerleave/blur/Escape),
`TooltipContent` (text children).

## Rules
- Parts render no extra DOM except a trigger, which renders exactly the host's element with the
  control attributes merged.
- No part may silently drop a child: either it contributes to the panel or it throws in
  development? No — ignore and document, as Menu does.
- Full keyboard contract is the core component's; do not re-implement it.

## Tests
Popover: trigger renders the host's element with aria-expanded, toggling opens the panel, panel
contains the content, controlled open, Escape closes, trigger onClick still runs. Dialog: trigger
opens, content renders title/description/actions, DialogClose closes, controlled open. Tooltip:
trigger gets aria-describedby while open, pointerenter shows after the delay (injected clock or
fake timers? use the same scheduler prop the tooltip component already accepts), Escape hides.

Write ONLY the files listed. Never edit core or other packages. Report: files, exports, tests,
decisions, and anything you could not do.