// The element runtime: what an element definition calls, plus the server half.
//
// The pieces: the coercion of an attribute into a prop value (./coercion), the
// reports that reach the host as CustomEvents (./events), the registry guard
// that makes an import safe on a server (./element-registry), and the server
// render plus client adoption of its markup (./hydration).
//
// The split is by question, not by file size: a host that only server-renders
// imports the render helper and never touches a definition, and a test of the
// coercion table needs no document.
//
// @stable — follows semver.

export { attributeNameFor, coercionForKind, codecFor } from "./coercion";
export type { Codec, Coercion } from "./coercion";
export { elementBase, hasElementRegistry, registerElement } from "./element-registry";
export { createReporter, detailOf, eventNameFor, reportEvent } from "./events";
export { adoptServerMarkup, renderElementMarkup } from "./hydration";
export type { HydrationStatus, RenderElementOptions } from "./hydration";
