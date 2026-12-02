// The headless parts layer for `Sortable`. The composition parts in
// ./sortable-root already are the headless layer, so this module re-exports
// them: `SortableRootPart` publishes the instance and `SortableInstructionsPart` reads
// it from context. Rows are composed with `SortableItem` from
// `@bevelo/react/sortable`.
//
// @experimental — the composition surface follows the component; it becomes @stable
// when the component does.

export { SortableInstructions as SortableInstructionsPart, SortableRoot as SortableRootPart } from "./sortable-root";
export type { SortableRootProps as SortableRootPartProps } from "./sortable-root";
