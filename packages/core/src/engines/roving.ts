// `@bevelo/core/engines/roving`: the roving-focus engine (`createRovingFocus`)
// beside the other engines. It re-exports the DOM platform surface, which owns
// the implementation. The explicit list in ../platform is intentional: a
// cross-package `export *` makes rolldown materialize the whole namespace in
// unbundled library output, which defeats consumer tree-shaking.
//
// @stable

export * from "../platform";
