// The sheet's React surface: a placement of the core definition, nothing more.
//
// The component lives in @ui-kit/core (packages/core/src/components/sheet.ts):
// the dialog family's panel plus the grabber, the body scroll region and the
// drag wired to the popups foundation's sheet maths. This module re-exports it
// so the React entry point has one name per component, and it is deliberately
// the whole file: a second definition here would be the copy the kit's rule
// forbids.
//
// The one adapter fact worth stating: the sheet's body content is the core
// definition's content slot, and ./component portals React children into
// `instance.slots.content` (the slot inside the body region) once the content is
// more than description-shaped. So a kit component can live in a sheet, keep
// React ownership of its state, and still be the element the scroll hand-off
// reads.
//
// @experimental — the core foundation behind it is experimental; the shape may
// change in any minor release.

export { sheet, type SheetDismissReason } from "@ui-kit/core";
