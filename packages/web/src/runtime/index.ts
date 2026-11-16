// The element runtime: what a generated element file calls, plus the server half.
//
// A generated element is a table — tag, attribute bindings, event names — and
// every behaviour behind it lives here: the definition/reflection model
// (../element), the coercion of an attribute into a prop value (./coercion), the
// change queue that keeps a setter and an attribute callback from delivering
// twice (./change-queue), the reports that reach the host as CustomEvents
// (./events), the registry guard that makes an import safe on a server
// (./element-registry), and the server render plus client adoption of its markup
// (./hydration).
//
// The split is by question, not by file size: a host that only server-renders
// imports the render helper and never touches a definition, and a test of the
// coercion table needs no document.
//
// @experimental — the web distribution's shape may change in any minor release.

export { defineElement } from "../element";
export type { DefineElementOptions, ElementProps, UIElement, UIElementConstructor } from "../element";
export { attributeNameFor, coercionForKind, codecFor } from "./coercion";
export type { Codec, Coercion } from "./coercion";
export { createChangeQueue } from "./change-queue";
export type { ChangeQueue } from "./change-queue";
export { hasElementRegistry, registerElement } from "./element-registry";
export { createReporter, detailOf, eventNameFor, reportEvent } from "./events";
export { adoptServerMarkup, renderElementMarkup } from "./hydration";
export type { HydrationStatus, RenderElementOptions } from "./hydration";
