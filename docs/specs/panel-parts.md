# Panel parts: title, body, close and the layer's own parts

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only your files. The docs dev servers are running on 5320/5321/5322 - leave them alone.

Overlay panels are core-owned DOM, so a host cannot take over a panel part at all - the primitive
layer reads a portalled part from the description and a panel is not under the instance element.
Mark the parts that exist so at least the description carries names, and make the layer reachable.

## Files (yours)
- packages/core/src/components/{dialog,alert-dialog,menu,popover,tooltip,hover-card,drawer,toast}.ts
- packages/core/test/parts.test.ts (extend the chart - another agent edited slider/progress/meter
  there earlier; re-read the file before writing)

## What to mark (only where the element already exists)
| component | parts |
|---|---|
| dialog / alert-dialog / drawer | `panel`, `title`, `description`, `close` |
| popover / hover-card | `panel` |
| tooltip | `panel` |
| menu | `panel` (panels already carry `data-menu-panel`; add the part marker beside it) |
| toast | `title`, `description`, `close` (already marked - verify) |

Rules: same contract as before - the marker goes on an element the component already creates, roots
keep no marker, no class/role/CSS change, names lowercase single words. A part that does not exist
(no title element, no close button) is NOT invented: report it instead.

## Also
`docs/REACT-PARITY.md` lists parts per component; the other agent owns that file, so only report the
final table in your summary.

## Acceptance
- `packages/core/test/parts.test.ts` asserts the exact part set per component, that each marked node
  is the documented element (by role or aria hook), and that the root has no marker.
- Existing suites unchanged and green; core coverage gate passes.