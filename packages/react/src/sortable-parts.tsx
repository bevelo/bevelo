// The headless parts layer for `Sortable`. The composition parts in
// ./sortable-root already are the headless layer, so this module re-exports
// them: `SortableRoot` publishes the instance and `SortableInstructions` reads
// it from context. Rows are composed with `SortableItem` from
// `@bevelo/react/sortable`.
//
// @experimental — the composition surface follows the component; it becomes @stable
// when the component does.

export { SortableInstructions, SortableRoot } from "./sortable-root";
export type { SortableRootProps } from "./sortable-root";
