// The composition surface for `Dialog` on Solid: a root that publishes the
// headless instance and one component per part the primitive describes.
//
// `Root` creates the instance and provides it; `Title` and `Description` borrow
// the primitive's own attributes and listeners for that name onto the host's
// element.
// The part reads the primitive's slot directly, so it has the component's
// attributes before any DOM exists.
//
// @experimental — may change in any minor release.

import { createContext } from "solid-js";
import type { JSX } from "solid-js";
import type { PrimitiveOptions } from "@bevelo/core";
import { dialogPrimitive } from "@bevelo/core/primitives/dialog";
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
export type DialogRootPartProps = HeadlessRootPropsOf<typeof dialogPrimitive>;

const DialogContext = createContext<HeadlessHandle<PrimitiveOptions, unknown, unknown>>();

const optionNames = new Set<string>(dialogPrimitive.optionNames);

function rootHandle(name: string): HeadlessHandle<PrimitiveOptions, unknown, unknown> {
  return requireScope(DialogContext, name, "DialogRootPart");
}

/**
 * The composition root: it creates the instance and provides it to the parts.
 *
 * Unlike the React surface, the Solid composition root does not render the
 * panel: its host writes the parts where it wants them, and a portalled root
 * has no element to project. A host that wants the kit's whole element uses
 * `Dialog` from the wrapper.
 */
export function DialogRootPart(props: DialogRootPartProps): JSX.Element {
  const handle = usePrimitive(
    dialogPrimitive,
    () => pickOptionProps(props as Record<string, unknown>, optionNames),
  );
  return (
    <DialogContext.Provider value={handle}>
      <DialogSurfaceView
        alert={false}
        handle={handle as never}
        options={() =>
          dialogSurfaceOptionsFromRecord(
            pickOptionProps(props as Record<string, unknown>, optionNames),
            false,
          )
        }
        children={() => props.children as JSX.Element}
        host={() => hostProps(props as Record<string, unknown>, [...optionNames, "ref"])}
        render={props["render"] as never}
        composed={true}
      />
    </DialogContext.Provider>
  );
}

/** The `title` part: a heading the host places, with the primitive's hooks. */
export function DialogTitlePart(props: Record<string, unknown>): JSX.Element {
  const handle = rootHandle("DialogTitlePart");
  return (
    <DialogFallbackPart
      handle={handle}
      partName="title"
      hostProps={props}
      fallbackTag="div"
      render={props["render"] as HeadlessPartRender<Record<string, unknown>> | undefined}
      content={() =>
        (props["children"] as JSX.Element | undefined) ??
        (handle.instance.part("title")?.state as { label?: string } | undefined)?.label
      }
    />
  );
}

/** The `description` part: the supporting paragraph, wired by the primitive. */
export function DialogDescriptionPart(props: Record<string, unknown>): JSX.Element {
  const handle = rootHandle("DialogDescriptionPart");
  return (
    <DialogFallbackPart
      handle={handle}
      partName="description"
      hostProps={props}
      fallbackTag="div"
      render={props["render"] as HeadlessPartRender<Record<string, unknown>> | undefined}
      content={() =>
        (props["children"] as JSX.Element | undefined) ??
        (handle.instance.part("description")?.state as { text?: string } | undefined)?.text
      }
    />
  );
}
