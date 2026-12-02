// The imperative toast store is core's: a host creates one, passes it to
// `<Toast toaster={...} />`, and pushes, updates and dismisses messages from
// anywhere; the region subscribes and renders the list.
//
// @stable — follows semver.

export { createToaster } from "@bevelo/core";
export type { Toaster, ToasterItem, ToasterOptions, ToasterStatus, ToastInput } from "@bevelo/core";
