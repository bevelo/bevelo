/**
 * @stable
 */
import { splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { collapsiblePrimitive } from "@bevelo/core";
import type { ChangeDetails, Child, CollapsibleOpenChangeReason } from "@bevelo/core";
import { isDescriptionContent, renderDescriptionChildren } from "./description-content";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";

/** The imperative half of a `Collapsible`, reached through its `controller`. */
export interface CollapsibleApi {
  open(): void;
  close(): void;
  toggle(): void;
  setOpen(open: boolean): void;
}

// The Solid adapter for the collapsible primitive.
//
// The primitive owns the open model (the controlled value and the uncontrolled
// copy, the disabled guard, one report per gesture, the `-trigger`/`-panel` id
// pair); Solid owns the three elements. The panel is unmounted while closed, so a
// closed disclosure leaves nothing hidden in the document.
//
// `children` stays what it always was on this component — `Child[]` description
// content — and Solid markup is accepted too through the same converter the
// toggle and field wrappers use.
//
// @stable — follows semver.

/** The part state a render function sees. */
interface CollapsiblePartState {
  readonly open: boolean;
  readonly state: "open" | "closed";
  readonly disabled: boolean;
}

type Handle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

const OPTION_KEYS = [
  "open",
  "defaultOpen",
  "disabled",
  "variant",
  "label",
  "id",
  "changeDetails",
  "onOpenChange",
  "render",
  "ref",
  "controller",
] as const;

export type CollapsibleProps = {
  /** The host's value. A present value makes the disclosure controlled. */
  open?: boolean;
  /** What is open when the host does not control it. */
  defaultOpen?: boolean;
  disabled?: boolean;
  variant?: "default" | "card" | "ghost";
  /** The trigger's text. */
  label?: string;
  /** The panel's content: description children, or Solid markup. */
  children?: JSX.Element | readonly Child[];
  /** Id prefix for the trigger and panel ids. */
  id?: string;
  /** Passes cancellable change details as the second argument to `onOpenChange`. */
  changeDetails?: boolean;
  /** Reports the next value; the host owns what follows. */
  onOpenChange?: (open: boolean, details: ChangeDetails<CollapsibleOpenChangeReason>) => void;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the root element. It receives the part's props and state. */
  render?: HeadlessPartRender<Record<string, unknown>>;
  /** The root element. */
  ref?: unknown;
  /** Receives the component's api (`open`, `close`, `toggle`, `setOpen`) while mounted. */
  controller?: Controller<CollapsibleApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

export function Collapsible(props: CollapsibleProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  const options = () => ({
    // Only the values the host actually supplied: an absent controlled prop must
    // not override the primitive's own default with undefined.
    ...(local.open === undefined ? {} : { open: local.open }),
    ...(local.defaultOpen === undefined ? {} : { defaultOpen: local.defaultOpen }),
    disabled: local.disabled === true,
    variant: local.variant ?? "default",
    label: local.label ?? "",
    ...(local.id === undefined ? {} : { id: local.id }),
    ...(local.changeDetails === undefined ? {} : { changeDetails: local.changeDetails }),
    ...(local.onOpenChange === undefined ? {} : { onOpenChange: local.onOpenChange }),
  });

  const handle = usePrimitive(collapsiblePrimitive, options);
  const raw = handle.api as unknown as { isOpen(): boolean; setOpen(next: boolean): void };
  useControllerAttach(local.controller, {
    open: () => raw.setOpen(true),
    close: () => raw.setOpen(false),
    toggle: () => raw.setOpen(!raw.isOpen()),
    setOpen: (next: boolean) => raw.setOpen(next),
  });

  const content = (): JSX.Element =>
    isDescriptionContent(props.children)
      ? renderDescriptionChildren(props.children)
      : (props.children as JSX.Element);

  const trigger = usePart<CollapsiblePartState>(
    handle as unknown as Handle,
    "trigger",
    () => ({ children: local.label ?? "" }),
  );
  const panel = usePart<Record<string, unknown>>(
    handle as unknown as Handle,
    "panel",
    () => ({ children: content() }),
  );
  return usePart<Record<string, unknown>>(
    handle as unknown as Handle,
    "root",
    () => ({
      ...element,
      // `ref` is split out of `element`, so it has to be handed back here; the
      // adapter chains it with the element it creates.
      ...(local.ref === undefined ? {} : { ref: local.ref }),
      children: [trigger, panel],
    }),
    local.render,
  );
}

/** A controller for a `Collapsible`: its api, once the disclosure is mounted. */
export function createCollapsibleController(): Controller<CollapsibleApi> {
  return createController<CollapsibleApi>();
}

export { CollapsibleRootPart, CollapsibleSurfacePart, CollapsibleTriggerPart, CollapsiblePanelPart } from "./collapsible-parts";
export type { CollapsibleRootPartProps } from "./collapsible-parts";
