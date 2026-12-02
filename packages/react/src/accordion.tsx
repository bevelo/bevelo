/**
 * @stable
 */
import {
  Fragment,
  createContext,
  createElement,
  isValidElement,
  useContext,
  useMemo,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";
import { accordionPrimitive } from "@bevelo/core";
import type { PrimitiveAccordionApi } from "@bevelo/core/primitives/accordion";
import type { AccordionItem as AccordionItemData } from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { mergeRefs, renderElement, type PartElementProps, type PartHostProps, type RenderProp } from "./primitive";
import * as AccordionParts from "./accordion-parts";
import { nodeText } from "./compound-helpers";
import { useCollection, useCollectionItem } from "./compound-registry";
import type { RegisterEntry } from "./compound-registry";

export interface AccordionApi {
  open(value: string): void;
  close(value: string): void;
  openAll(): void;
  closeAll(): void;
}

export function createAccordionController(): Controller<AccordionApi> {
  return createController<AccordionApi>();
}

// The headless path for the accordion.
//
// The primitive owns the open set (normalisation, the controlled value and the
// uncontrolled copy, the single/multiple policy, `collapsible: false`), the
// roving tab stop (`focused`/`focusValue`) and the movement model (which item an
// arrow, Home or End goes to, skipping disabled items and clamping at the ends).
// It also owns the ids and the heading level.
//
// What stays here is exactly the DOM the kernel cannot have: after an arrow, Home
// or End the primitive has already moved the tab stop, and this wrapper focuses
// the trigger whose `data-value` is the new `focusValue()`. The tab stop itself
// is written by the primitive on every trigger, so there is no second writer of
// `tabindex`.
//
// Each item is its own component because the parts are addressed by item index:
// calling `usePart` once per item in the accordion's body would break the rules
// of hooks as soon as the item list changes length.

/** The part state a row's render functions see. */
interface AccordionRowState {
  readonly value: string;
  readonly label: string;
  readonly open: boolean;
  readonly state: "open" | "closed";
  readonly disabled: boolean;
  readonly index: number;
  readonly tabStop?: boolean;
  readonly [key: string]: unknown;
}

type Handle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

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
  items?: readonly AccordionItemData[];
  /** Compound accordion children (<AccordionItem>, <AccordionHeader>, <AccordionTrigger>, <AccordionPanel>). */
  children?: ReactNode;
  /** Id prefix for the trigger and panel ids. */
  id?: string;
  /** Imperative controller handle. */
  controller?: Controller<AccordionApi> | undefined;
  /** Reports the next open set; the host owns what follows. */
  onChange?: (values: string[]) => void;
  className?: string;
  style?: CSSProperties;
  /** Replace the accordion's root element. */
  render?: RenderProp<PartElementProps<Record<string, unknown>>, Record<string, unknown>>;
  /** The root element. */
  ref?: Ref<HTMLElement>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** One section: its wrapper, heading, trigger and panel. */
function AccordionRow(props: {
  readonly handle: Handle;
  readonly index: number;
  readonly item: AccordionItemData;
}): ReactNode {
  const { handle, index, item } = props;
  const address = { index };

  const trigger = usePart<AccordionRowState>(
    handle,
    "trigger",
    { children: item.label },
    undefined,
    address,
  );
  const header = usePart<Record<string, unknown>>(
    handle,
    "header",
    { children: trigger },
    undefined,
    address,
  );
  const content =
    item.content === undefined ? undefined : descriptionNodes(item.content);
  const panel = usePart<Record<string, unknown>>(
    handle,
    "panel",
    content === undefined ? {} : { children: content },
    undefined,
    address,
  );

  return usePart<Record<string, unknown>>(
    handle,
    "item",
    { children: createElement(Fragment, null, header, panel) },
    undefined,
    address,
  );
}

interface AccordionCompoundScope {
  readonly handle: Handle;
  readonly indexByValue: Map<string, number>;
  readonly register: RegisterEntry<AccordionItemData>;
}
const AccordionCompoundContext = createContext<AccordionCompoundScope | null>(null);
const AccordionItemIndexContext = createContext<number | null>(null);

function accordionEntry(value: string, children: unknown, disabled: unknown): AccordionItemData {
  return {
    value,
    label: nodeText(children as ReactNode),
    ...(disabled === true ? { disabled: true } : {}),
  };
}

function extractAccordionItems(children: ReactNode): AccordionItemData[] {
  const list: AccordionItemData[] = [];
  const walk = (node: ReactNode): void => {
    if (Array.isArray(node)) {
      for (const child of node) walk(child as ReactNode);
      return;
    }
    if (!isValidElement(node)) return;
    if (node.type === Fragment) {
      walk((node.props as { children?: ReactNode }).children);
      return;
    }
    if (node.type === AccordionItem) {
      const p = node.props as Record<string, unknown>;
      const value = typeof p["value"] === "string" && p["value"] !== "" ? p["value"] : String(list.length);
      list.push(accordionEntry(value, p["children"], p["disabled"]));
    }
  };
  walk(children);
  return list;
}

export function Accordion(props: AccordionProps): ReactNode {
  const {
    value,
    defaultValue,
    type = "single",
    collapsible = true,
    disabled = false,
    headingLevel = 3,
    keepMounted = false,
    items: itemsProp,
    children,
    id,
    controller,
    onChange,
    className,
    style,
    render,
    ref: hostRef,
    ...element
  } = props;

  const compound = itemsProp === undefined && children !== undefined;
  const walkedItems = useMemo(
    () => (itemsProp !== undefined ? itemsProp : extractAccordionItems(children)),
    [itemsProp, children],
  );
  const collection = useCollection(walkedItems);
  const items = compound ? collection.items : walkedItems;
  const indexByValue = useMemo(() => {
    const map = new Map<string, number>();
    items.forEach((it, idx) => map.set(it.value, idx));
    return map;
  }, [items]);

  const handle = usePrimitive(accordionPrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(defaultValue === undefined ? {} : { defaultValue }),
    type,
    collapsible,
    disabled,
    headingLevel,
    keepMounted,
    items,
    ...(id === undefined ? {} : { id }),
    ...(onChange === undefined ? {} : { onChange }),
  });

  const kernel = handle.api as PrimitiveAccordionApi;
  // The kernel's one write is `toggle`, exactly a trigger press; the controller
  // presses only the triggers whose state differs from the one asked for.
  const controllerApi = useMemo<AccordionApi>(
    () => ({
      open: (v) => {
        if (!kernel.isOpen(v)) kernel.toggle(v);
      },
      close: (v) => {
        if (kernel.isOpen(v)) kernel.toggle(v);
      },
      openAll: () => {
        for (const it of items) {
          if (!kernel.isOpen(it.value)) kernel.toggle(it.value);
        }
      },
      closeAll: () => {
        for (const v of kernel.openValues()) kernel.toggle(v);
      },
    }),
    [kernel, items],
  );
  useControllerAttach(controller, controllerApi);

  const body = compound
    ? createElement(
        AccordionCompoundContext.Provider,
        {
          value: {
            handle: handle as unknown as Handle,
            indexByValue,
            register: collection.register,
          },
        },
        children,
      )
    : items.map((item, index) =>
        createElement(AccordionRow, {
          key: item.value,
          handle: handle as unknown as Handle,
          index,
          item,
        }),
      );

  return usePart<Record<string, unknown>>(
    handle as unknown as Handle,
    "root",
    {
      ...element,
      className,
      style,
      ...(hostRef === undefined ? {} : { ref: hostRef }),
      children: body,
    },
    render,
  );
}

export interface AccordionItemProps extends PartHostProps<Record<string, unknown>> {
  readonly value?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly ref?: Ref<HTMLDivElement> | undefined;
}

export function AccordionItem({ value, disabled, ...props }: AccordionItemProps): ReactNode {
  const scope = useContext(AccordionCompoundContext);
  // An item without a value is known by its position in the walk only.
  const itemRef = useCollectionItem(
    value === undefined ? undefined : scope?.register,
    accordionEntry(value ?? "", props.children, disabled),
  );
  if (scope === null) {
    return AccordionParts.AccordionItemPart(props as never);
  }
  const index = value !== undefined ? (scope.indexByValue.get(value) ?? 0) : 0;
  const { render, ref, ...rest } = props;
  const part = usePart<Record<string, unknown>>(
    scope.handle,
    "item",
    { ...rest, ref: ref === undefined ? itemRef : mergeRefs(itemRef, ref) },
    render,
    { index },
  );
  return createElement(AccordionItemIndexContext.Provider, { value: index }, part);
}

export type AccordionPartProps<State extends Record<string, unknown> = AccordionRowState> =
  Omit<PartHostProps<State>, "render"> & {
    readonly render?: RenderProp<PartElementProps<State>, State> | ReactElement | undefined;
  };

export function AccordionHeader(props: AccordionPartProps<Record<string, unknown>>): ReactNode {
  const scope = useContext(AccordionCompoundContext);
  const index = useContext(AccordionItemIndexContext);
  if (scope === null || index === null) {
    const { render, ...rest } = props;
    return renderElement("h3", { "data-part": "header", ...rest } as never, render as never);
  }
  const { render, ...rest } = props;
  return usePart<Record<string, unknown>>(scope.handle, "header", rest, render as never, { index });
}

export function AccordionTrigger(props: AccordionPartProps<AccordionRowState>): ReactNode {
  const scope = useContext(AccordionCompoundContext);
  const index = useContext(AccordionItemIndexContext);
  if (scope === null || index === null) {
    return AccordionParts.AccordionTriggerPart(props as never);
  }
  const { render, ...rest } = props;
  const wrappedRender =
    typeof render === "function"
      ? (partProps: PartElementProps<AccordionRowState>, rowState: AccordionRowState) =>
          render(partProps, { ...rowState, index })
      : render;
  return usePart<AccordionRowState>(
    scope.handle,
    "trigger",
    rest,
    wrappedRender as never,
    { index },
  );
}

export function AccordionPanel(props: AccordionPartProps<Record<string, unknown>>): ReactNode {
  const scope = useContext(AccordionCompoundContext);
  const index = useContext(AccordionItemIndexContext);
  if (scope === null || index === null) {
    return AccordionParts.AccordionPanelPart(props as never);
  }
  const { render, ...rest } = props;
  return usePart<Record<string, unknown>>(scope.handle, "panel", rest, render as never, { index });
}

