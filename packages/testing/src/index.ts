// The public surface of @bevelo/testing.
//
// The toolkit exists so component tests state the contract — this role, this
// name, this key sequence — instead of re-implementing mounting and ARIA
// bookkeeping in every file. It is a development dependency; no component
// imports it.

export { mount } from "./mount";
export type {
  MountableInstance,
  Mounted,
  MountOptions,
} from "./mount";

export {
  accessibleName,
  accessibleRole,
  AriaError,
  checkAria,
} from "./aria";
export type {
  AriaAttributeValue,
  AriaCheckOptions,
  AriaExpectation,
  AriaProblem,
  AriaProblemCode,
  AriaReport,
} from "./aria";

export { checkDirection } from "./direction";
export type { DirectionOptions, DirectionReader, DirectionReport } from "./direction";


export { checkPattern, PatternError } from "./pattern";
export type {
  PatternExpectation,
  PatternReport,
  PatternStep,
} from "./pattern";

export { MarkupParseError, parseMarkup, renderMarkup } from "./markup";
export type { MarkupNode } from "./markup";

export { checkServer, ServerError, serverMarkup } from "./server";
export type { ServerRenderable, ServerReport } from "./server";

export { listboxSteps, rovingSteps, tabsSteps } from "./patterns";
export type { RovingSpec } from "./patterns";
