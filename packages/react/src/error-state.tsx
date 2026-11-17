// An error state: what the user sees when a read failed, and the one control
// that can help.
//
// `children` is React content, portalled into the state's content slot; `icon`
// and `action` are named slots, so a host writes `action={<Button>Retry</Button>}`
// and React mounts it in the action row, while a description list or a string
// still converts. `onRetry` is the schema's own name and the component adds its
// own retry button, so a host that passes a handler and a label gets the control
// without wiring one.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { errorState } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const ErrorState = createReactComponent(errorState, {
  channels: true,
  slots: ["icon", "action"],
});

/** Props for `ErrorState`. */
export type ErrorStateProps = PropsOfComponent<typeof ErrorState>;

export { ErrorStateRoot, ErrorStateRetry, ErrorStateError } from "./error-state-parts";
export type { ErrorStateRootProps } from "./error-state-parts";
