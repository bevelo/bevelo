// The composition surface for `Alert`: a root that publishes the primitive and
// one component per part. A host that wants the kit's whole element uses `Alert`
// from its wrapper; this file is for the host that places the pieces itself.
//
// The parts are the same slots the wrapper renders, with the same tags and
// attributes: they come from the primitive's own slot definitions, so this file
// never hard-codes markup the component owns. A part that the primitive omits
// for the current options (`close` without `dismissible`, `title` without a
// title) renders nothing, exactly as the wrapper omits it.
//
// What this surface does not reproduce is content the view-based component used
// to render for a part — the close button's ×. The kernel has no content slot
//, so a composed `AlertClosePart` renders the host's children only;
// the wrapper keeps the ×.
//
// This file is hand-written rather than generated: the generator emits a surface
// over the view-based description (scripts/generate-parts.mjs), and `alert` is
// still in its TARGETS. Plan W4-41 moves emission onto the primitive; until
// then the generator refuses to overwrite this file because it carries no
// `@generated` marker.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { alertPrimitive } from "@bevelo/core";
import type { PrimitiveAlertOptions } from "@bevelo/core";
import type { ReactNode } from "react";
import { createParts } from "./headless";
import type { HeadlessRootProps } from "./headless";

/** Props for the composition root: the whole component's options, plus children. */
export type AlertRootPartProps = HeadlessRootProps<PrimitiveAlertOptions> & {
  readonly children?: ReactNode;
};

const parts = createParts(alertPrimitive, {
  close: {},
  title: {},
  description: {},
  icon: {},
});

/** The composition root: it creates the instance and renders the root part. */
export const AlertRootPart = parts.Root;

export const {
  Close: AlertClosePart,
  Title: AlertTitlePart,
  Description: AlertDescriptionPart,
  Icon: AlertIconPart,
} = parts;

/** The `close` part. */
/** The `title` part. */
/** The `description` part. */
/** The `icon` part. */
