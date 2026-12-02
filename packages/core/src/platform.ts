// `@bevelo/core/platform`: the DOM platform layer (the layer stack, focus
// trapping and restoration, inertness, scroll lock, announcements, the portal
// root) re-exported from @bevelo/dom, so hosts and adapters reach it through
// the core package. The implementation lives in @bevelo/dom; do not add DOM
// behavior here.
//
// @stable

export * from "@bevelo/dom";
