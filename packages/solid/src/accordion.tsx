/**
 * @stable
 */
import { createMemo, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { accordionPrimitive } from "@bevelo/core";
import type { AccordionChangeReason, AccordionItem, ChangeDetails } from "@bevelo/core";
import { renderDescriptionChildren } from "./description-content";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";

/** The imperative half of an `Accordion`. Each call is a press on the named triggers, so it reports through `onChange`. */
export interface AccordionApi {
  open(value: string): void;
  close(value: string): void;
  openAll(): void;
  closeAll(): void;
}

// The Solid adapter for the accordion primitive.
//
// The primitive owns the open set (normalisation, the controlled value and the
// uncontrolled copy, single/multiple, `collapsible: false`), the roving tab stop
// (`focused`/`focusValue`), the movement model and the ids. Solid owns the
// elements and the one thing the kernel cannot do: after an arrow, Home or End
// moved the tab stop, this wrapper focuses the trigger whose `data-value` is the
// new `focusValue()`.
//
// Each item is its own component because the parts are addressed by item index;
// the rows are memoised on the item list so a state change does not rebuild them.
//
// @stable — follows semver.

/** The part state a row's render functions see. */
interface AccordionRowState {
  readonly value: string;
  readonly label: string;
  readonly open: boolean;
  readonly state: "open" | "closed";
  readonly disabled: boolean;
  readonly tabStop?: boolean;
}

type Handle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

const OPTION_KEYS = [
  "value",
  "defaultValue",
  "type",
  "collapsible",
  "disabled",
  "headingLevel",
  "keepMounted",
  "items",
  "id",
  "changeDetails",
  "onChange",
  "render",
  "ref",
  "controller",
] as const;

// Shared with every omitting render: the kernel diffs payloads by identity,
// so a fresh fallback array would resynchronize state every pass.
const EMPTY_ITEMS: readonly AccordionItem[] = [];

export type AccordionProps = {
  /** The host's open set. A present value makes the accordion controlled. */
  value?: readonly string[];
  /** What is open when the host does not control it. */
  defaultValue?: readonly string[];
  /** Whether several items may be open at once. */
  type?: "single" | "multiple";
  /** In single mode, whether the open item may be closed again. */
  collapsible?: boolean;
  /** Disables every trigger at once. */
  disabled?: boolean;
  /** Heading level around each trigger, clamped to 1..6. */
  headingLevel?: number;
  /** Keeps a closed panel in the DOM, marked `hidden`, for CSS animation. */
  keepMounted?: boolean;
  /** The disclosures, in render order. */
  items?: readonly AccordionItem[];
  /** Id prefix for the trigger and panel ids. */
  id?: string;
  /** Passes cancellable change details as the second argument to `onChange`. */
  changeDetails?: boolean;
  /** Reports the next open set; the host owns what follows. */
  onChange?: (values: string[], details: ChangeDetails<AccordionChangeReason>) => void;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the accordion's root element. */
  render?: HeadlessPartRender<Record<string, unknown>>;
  /** The root element. */
  ref?: unknown;
  /** Receives the component's api (`open`, `close`, `openAll`, `closeAll`) while mounted. */
  controller?: Controller<AccordionApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** One section: its wrapper, heading, trigger and panel. */
function AccordionRow(props: {
  readonly handle: Handle;
  readonly index: number;
  readonly item: AccordionItem;
}): JSX.Element {
  const address = { index: props.index };
  const trigger = usePart<AccordionRowState>(
    props.handle,
    "trigger",
    () => ({
      children: props.item.label,
    }),
    undefined,
    address,
  );
  const header = usePart<Record<string, unknown>>(
    props.handle,
    "header",
    () => ({ children: trigger }),
    undefined,
    address,
  );
  const panel = usePart<Record<string, unknown>>(
    props.handle,
    "panel",
    () => ({
      children:
        props.item.content === undefined
          ? undefined
          : renderDescriptionChildren(props.item.content),
    }),
    undefined,
    address,
  );
  return usePart<Record<string, unknown>>(
    props.handle,
    "item",
    () => ({ children: [header, panel] }),
    undefined,
    address,
  );
}

export function Accordion(props: AccordionProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  const options = () => ({
    ...(local.value === undefined ? {} : { value: local.value }),
    ...(local.defaultValue === undefined ? {} : { defaultValue: local.defaultValue }),
    type: local.type ?? "single",
    collapsible: local.collapsible !== false,
    disabled: local.disabled === true,
    headingLevel: local.headingLevel ?? 3,
    keepMounted: local.keepMounted === true,
    items: local.items ?? EMPTY_ITEMS,
    ...(local.id === undefined ? {} : { id: local.id }),
    ...(local.changeDetails === undefined ? {} : { changeDetails: local.changeDetails }),
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
  });

  const handle = usePrimitive(accordionPrimitive, options);
  const raw = handle.api as unknown as { isOpen(value: string): boolean; toggle(value: string): void };
  const api: AccordionApi = {
    open: (value) => {
      if (!raw.isOpen(value)) raw.toggle(value);
    },
    close: (value) => {
      if (raw.isOpen(value)) raw.toggle(value);
    },
    openAll: () => {
      for (const item of local.items ?? EMPTY_ITEMS) api.open(item.value);
    },
    closeAll: () => {
      for (const item of local.items ?? EMPTY_ITEMS) api.close(item.value);
    },
  };
  useControllerAttach(local.controller, api);

  // Memoised on the item list so a state change does not rebuild the rows: each
  // row reads the state it needs through its own parts.
  const rows = createMemo(() =>
    (local.items ?? []).map((item, index) => (
      <AccordionRow
        handle={handle as unknown as Handle}
        index={index}
        item={item}
      />
    )),
  );

  return usePart<Record<string, unknown>>(
    handle as unknown as Handle,
    "root",
    () => ({
      ...element,
      ...(local.ref === undefined ? {} : { ref: local.ref }),
      children: rows(),
    }),
    local.render,
  );
}

/** A controller for an `Accordion`: its api, once the accordion is mounted. */
export function createAccordionController(): Controller<AccordionApi> {
  return createController<AccordionApi>();
}

export { AccordionRootPart, AccordionItemPart, AccordionTriggerPart, AccordionPanelPart, AccordionSurfacePart } from "./accordion-parts";
export type { AccordionRootPartProps } from "./accordion-parts";
