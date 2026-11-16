// An icon-only button.
//
// It is core's icon button, which hosts the real button component: the press
// machine, the pending state, form submission and keyboard activation are the
// button's own, so `onClick` is canonical here and `onPress` remains its alias
// (derived from the schema, so this wrapper declares no event map). `children`
// is React content: the component publishes the hosted button's content slot,
// so an <Icon> written as JSX lands inside the button rather than being refused
// as content a description cannot hold.
//
// @experimental - the core primitive is new; the shape may change in any minor
// release.

import { iconButton } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const IconButton = createReactComponent(iconButton, { channels: true });

/** Props for `IconButton`. */
export type IconButtonProps = PropsOfComponent<typeof IconButton>;
