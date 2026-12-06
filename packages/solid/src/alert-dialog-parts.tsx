// The composition surface for `AlertDialog` on Solid: a root that publishes the
// headless instance and one component per part the primitive describes.
//
// `Root` creates the instance and provides it; `Actions`, `Cancel` and `Confirm`
// borrow the primitive's own attributes and listeners onto the host's element,
// so the row closes the dialog exactly as the component's own row does.
//
// @experimental — may change in any minor release.

import { createContext } from "solid-js";
import type { JSX } from "solid-js";
import type { PrimitiveOptions } from "@bevelo/core";
import { alertDialogPrimitive } from "@bevelo/core/primitives/dialog";
import {
  DialogFallbackPart,
  DialogSurfaceView,
  dialogSurfaceOptionsFromRecord,
  pickOptionProps,
} from "./dialog-view";
import { usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender, HeadlessRootPropsOf } from "./headless";
import { hostProps, requireScope } from "./headless-props";

/** Props for the composition root: the whole component's props, plus children. */
export type AlertDialogRootPartProps = HeadlessRootPropsOf<typeof alertDialogPrimitive>;

const AlertDialogContext = createContext<
  HeadlessHandle<PrimitiveOptions, unknown, unknown>
>();

const optionNames = new Set<string>(alertDialogPrimitive.optionNames);

function rootHandle(name: string): HeadlessHandle<PrimitiveOptions, unknown, unknown> {
  return requireScope(AlertDialogContext, name, "AlertDialogRootPart");
}

/**
 * The composition root: it creates the instance and provides it to the parts.
 *
 * Unlike the React surface, the Solid composition root does not render the
 * panel: the host writes the decision's parts where it wants them, as a
 * portalled root requires. A host that wants the kit's
 * whole element uses `AlertDialog` from the wrapper.
 */
export function AlertDialogRootPart(props: AlertDialogRootPartProps): JSX.Element {
  const handle = usePrimitive(
    alertDialogPrimitive,
    () => pickOptionProps(props as Record<string, unknown>, optionNames),
  );
  return (
    <AlertDialogContext.Provider value={handle}>
      <DialogSurfaceView
        alert={true}
        handle={handle as never}
        options={() =>
          dialogSurfaceOptionsFromRecord(
            pickOptionProps(props as Record<string, unknown>, optionNames),
            true,
          )
        }
        children={() => props.children as JSX.Element}
        host={() => hostProps(props as Record<string, unknown>, [...optionNames, "ref"])}
        render={props["render"] as never}
        composed={true}
      />
    </AlertDialogContext.Provider>
  );
}

/** One part whose content falls back to the primitive's own label or host children. */
function dialogPart(
  name: string,
  partName: string,
  fallbackTag: string,
  props: Record<string, unknown>,
  readLabel = false,
): JSX.Element {
  const handle = rootHandle(name);
  return (
    <DialogFallbackPart
      handle={handle}
      partName={partName}
      hostProps={props}
      fallbackTag={fallbackTag}
      render={props["render"] as HeadlessPartRender<Record<string, unknown>> | undefined}
      content={() =>
        readLabel
          ? (props["children"] as JSX.Element | undefined) ??
            (handle.instance.part(partName)?.state as { label?: string } | undefined)?.label
          : (props["children"] as JSX.Element)
      }
    />
  );
}

/** The `title` part: the decision's headline, which names the panel. */
export function AlertDialogTitlePart(props: Record<string, unknown>): JSX.Element {
  return dialogPart("AlertDialogTitlePart", "title", "h2", props);
}

/** The `description` part: the supporting paragraph, wired through aria-describedby. */
export function AlertDialogDescriptionPart(props: Record<string, unknown>): JSX.Element {
  return dialogPart("AlertDialogDescriptionPart", "description", "p", props);
}

/** The `actions` part: the decision's row. */
export function AlertDialogActionsPart(props: Record<string, unknown>): JSX.Element {
  return dialogPart("AlertDialogActionsPart", "actions", "div", props);
}

/** The `cancel` part: the negative answer, which closes with close-press. */
export function AlertDialogCancelPart(props: Record<string, unknown>): JSX.Element {
  return dialogPart("AlertDialogCancelPart", "cancel", "button", props, true);
}

/** The `confirm` part: the affirmative answer, which closes and reports. */
export function AlertDialogConfirmPart(props: Record<string, unknown>): JSX.Element {
  return dialogPart("AlertDialogConfirmPart", "confirm", "button", props, true);
}
