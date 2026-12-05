/**
 * @stable
 */
import { createContext, createElement, useContext, useMemo, useRef, useState } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { paginationRange } from "@bevelo/core";
import { paginationPrimitive } from "@bevelo/core/primitives/pagination";
import type {
  PaginationChangeDetails,
  PrimitivePaginationApi,
  PrimitivePaginationOptions,
  PrimitivePaginationState,
} from "@bevelo/core/primitives/pagination";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { mergeRefs, renderElement, type PartElementProps, type PrimitiveState, type RenderProp } from "./primitive";

// The headless path for a pagination.
//
// The primitive owns the page (controlled through `page`, seeded from
// `defaultPage`), the rendered range, the clamping, the roving tab stop over the
// page numbers and every attribute. This wrapper places the nav's structure —
// `nav > ul > li` — and the four step controls and ellipsis rows, because the
// kernel has no content slot to put a list inside.
//
// Markup: the `data-slot="pagination"` nav, the list, one `pagination-item` row
// per control, the `pagination-link` page button, the `pagination-ellipsis` row
// with its aria-hidden mark, and the four step controls with their `data-part`
// names. Only the page numbers are in the roving group; Previous/Next are
// ordinary tab stops.
//
// `ref` is the nav element. A host that needs the imperative surface (`goTo`,
// `focusPage`, `page`) passes a controller from `createPaginationController()` as
// the `controller` prop.

export type PaginationProps = {
  /**
   * The host's current page. A present value makes the pagination controlled:
   * presses are reported and the rendered page is the host's.
   */
  page?: number;
  /** What is current when the host does not control it. */
  defaultPage?: number;
  /** Total pages, at least one. */
  pageCount?: number;
  /** Total item count paired with `pageSize` when `pageCount` is derived. */
  total?: number;
  /** Items per page used with `total`. */
  pageSize?: number;
  /** Neighbours on each side of the current page. */
  siblingCount?: number;
  /** Pages that always show at each end. */
  boundaryCount?: number;
  /**
   * The URL of a page. With it, composed pages and steps are links: they
   * navigate, open elsewhere with a modifier key, and work before JavaScript
   * loads. Without it, they are buttons.
   */
  getHref?: (page: number) => string;
  disabled?: boolean;
  /** Accessible name of the nav. */
  label?: string;
  children?: ReactNode;
  /** Reports a page the user asked for, already clamped. `details.cancel()` keeps the page and stops a link. */
  onChange?: (page: number, details: PaginationChangeDetails) => void;
  /** Replace the nav's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState>;
  /** The nav's element. */
  ref?: Ref<HTMLElement>;
  /** Receives the component's api (`goTo`, `focusPage`, `page`) while mounted. */
  controller?: Controller<PrimitivePaginationApi>;
  className?: string;
  style?: CSSProperties;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type PaginationPrimitiveHandle = HeadlessHandle<
  PrimitivePaginationOptions,
  PrimitivePaginationState,
  PrimitivePaginationApi
>;

/** What the nav's root part publishes: the rendered page and the roving state. */
interface PaginationRootState {
  readonly page: number;
  readonly pageCount: number;
  readonly siblingCount: number;
  readonly activePage: number;
  readonly focusRequest: number;
  readonly disabled: boolean;
}

/** One page number: a button in the roving group, addressed by its page. */
function PaginationPageNode(props: {
  readonly handle: PaginationPrimitiveHandle;
  readonly page: number;
}): ReactNode {
  return usePart(
    props.handle as never,
    "page",
    { children: String(props.page) },
    undefined,
    { scope: String(props.page) },
  );
}

/** A truncation row: the `li` is the part, the mark is the wrapper's content. */
function PaginationEllipsisNode(props: {
  readonly handle: PaginationPrimitiveHandle;
  readonly side: "start" | "end";
}): ReactNode {
  return usePart(
    props.handle as never,
    "ellipsis",
    {
      children: createElement(
        "span",
        { "aria-hidden": "true", "data-ellipsis": props.side },
        "\u2026",
      ),
    },
    undefined,
    { scope: props.side },
  );
}

/** First, previous, next or last: one part name each, outside the roving group. */
function PaginationStepNode(props: {
  readonly handle: PaginationPrimitiveHandle;
  readonly direction: "first" | "previous" | "next" | "last";
  readonly label: string;
}): ReactNode {
  return usePart(props.handle as never, props.direction, { children: props.label });
}

/** One `li[data-slot=pagination-item]` row. */
function row(key: string, child: ReactNode): ReactNode {
  return createElement("li", { key, "data-slot": "pagination-item" }, child);
}

type PaginationEntry = number | "start-ellipsis" | "end-ellipsis";
type PaginationStep = "first" | "previous" | "next" | "last";

/** A part pressed while the page changes, which takes focus back if the change took it. */
interface PressedPart {
  readonly el: HTMLElement;
  readonly slot: "link" | PaginationStep;
}

interface PaginationCompoundScope {
  readonly page: number;
  readonly pageCount: number;
  readonly items: readonly PaginationEntry[];
  readonly disabled: boolean;
  readonly getHref: ((page: number) => string) | undefined;
  /** A step link the browser is about to follow, which keeps its href until it has. */
  readonly held: { readonly slot: PaginationStep; readonly page: number } | null;
  readonly press: (slot: "link" | PaginationStep, target: StepTarget, event: React.MouseEvent<HTMLElement>) => void;
}
const PaginationCompoundContext = createContext<PaginationCompoundScope | null>(null);

interface StepTarget {
  readonly page: number;
  readonly disabled: boolean;
}

export interface PaginationLinkState extends Omit<PrimitiveState, "value"> {
  readonly value: number;
  readonly page: number;
  readonly current: boolean;
  readonly active: boolean;
}

export interface PaginationStepState extends Omit<PrimitiveState, "value"> {
  readonly value: number;
  readonly page: number;
}

/** A press meant for a new tab or window, which leaves the page as it is. */
function opensElsewhere(event: React.MouseEvent<HTMLElement>, el: HTMLElement): boolean {
  if (!el.matches("a[href]")) return false;
  const target = el.getAttribute("target");
  return (
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    event.button !== 0 ||
    (target !== null && target !== "" && target !== "_self")
  );
}

export function Pagination(props: PaginationProps): ReactElement | null {
  const {
    page,
    defaultPage = 1,
    pageCount,
    total,
    pageSize = 10,
    siblingCount = 1,
    boundaryCount = 1,
    getHref,
    disabled = false,
    label = "Pagination",
    children,
    onChange,
    render,
    ref: hostRef,
    controller,
    className,
    style,
    ...element
  } = props;

  const derivedCount =
    pageCount ??
    (total !== undefined && pageSize > 0 ? Math.max(1, Math.ceil(total / pageSize)) : undefined);
  const handle = usePrimitive(paginationPrimitive, {
    ...(page === undefined ? {} : { page }),
    ...(defaultPage === undefined ? {} : { defaultPage }),
    ...(derivedCount === undefined ? {} : { pageCount: derivedCount }),
    siblingCount,
    boundaryCount,
    disabled,
    label,
    ...(onChange === undefined ? {} : { onChange }),
  });

  const state = handle.state as unknown as PaginationRootState;
  const api = handle.api;
  useControllerAttach(controller, api);

  const rootRef = useRef<HTMLElement | null>(null);
  const mergedRef = useMemo(() => (hostRef ? mergeRefs(rootRef, hostRef) : rootRef), [hostRef]);
  const [held, setHeld] = useState<PaginationCompoundScope["held"]>(null);

  // Puts focus back when the new page took it away: the pressed part rendered
  // again, like a list keyed by page, or moved, which blurs it. Focus goes to
  // the pressed part, or the one that replaced it: the current page's link, or
  // the same step. A frame later, once React has rendered; focus the app moved
  // on purpose stays.
  const keepFocus = (pressed: PressedPart): void => {
    const root = rootRef.current;
    const doc = root?.ownerDocument;
    if (!root || !doc || !root.contains(doc.activeElement)) return;
    requestAnimationFrame(() => {
      if (doc.activeElement && doc.activeElement !== doc.body) return;
      const target = pressed.el.isConnected
        ? pressed.el
        : root.querySelector<HTMLElement>(
            pressed.slot === "link"
              ? '[data-slot="pagination-link"][aria-current="page"]'
              : `[data-slot="pagination-${pressed.slot}"]`,
          );
      target?.focus({ preventScroll: true });
    });
  };

  const press: PaginationCompoundScope["press"] = (slot, target, event) => {
    const el = event.currentTarget;
    if (target.disabled) {
      event.preventDefault();
      return;
    }
    if (opensElsewhere(event, el) || target.page === api.page) return;
    // The browser follows a link after the click, once React has rendered the
    // new page: Next would point one page further, or lose its href on the
    // last page. So a step link holds its href until then.
    if (slot !== "link" && el.matches("a[href]")) {
      setHeld({ slot, page: target.page });
      setTimeout(() => setHeld(null));
    }
    keepFocus({ el, slot });
    const reason = slot === "link" ? "item-press" : (`${slot}-press` as const);
    if (!api.goTo(target.page, reason, event.nativeEvent)) event.preventDefault();
  };

  const content =
    children === undefined
      ? createElement("ul", { "data-slot": "pagination-list" }, wholeRows(handle, state, boundaryCount))
      : createElement(
          PaginationCompoundContext.Provider,
          {
            value: {
              page: state.page,
              pageCount: state.pageCount,
              items: paginationRange(state.page, state.pageCount, state.siblingCount, boundaryCount).map((entry) =>
                entry.type === "page" ? entry.page : (`${entry.side}-ellipsis` as const),
              ),
              disabled,
              getHref,
              held,
              press,
            },
          },
          children,
        );

  return usePart(
    handle as never,
    "root",
    {
      ...element,
      ...(className === undefined ? {} : { className }),
      ...(style === undefined ? {} : { style }),
      ref: mergedRef,
      children: content,
    },
    render as never,
  ) as ReactElement | null;
}

/** The whole component's rows: the steps around the page range, from the primitive's parts. */
function wholeRows(handle: unknown, state: PaginationRootState, boundaryCount: number): ReactNode[] {
  const step = (direction: PaginationStep, text: string): ReactNode =>
    createElement(PaginationStepNode, {
      handle: handle as never,
      direction,
      label: text,
    });

  const rows: ReactNode[] = [row("first", step("first", "First")), row("previous", step("previous", "Previous"))];
  for (const entry of paginationRange(state.page, state.pageCount, state.siblingCount, boundaryCount)) {
    if (entry.type === "page") {
      rows.push(
        row(
          "page:" + entry.page,
          createElement(PaginationPageNode, {
            page: entry.page,
            handle: handle as never,
          }),
        ),
      );
      continue;
    }
    // The ellipsis part is the `li` itself, so it is not wrapped in another row.
    rows.push(
      createElement(PaginationEllipsisNode, {
        key: "ellipsis:" + entry.side,
        handle: handle as never,
        side: entry.side,
      }),
    );
  }
  rows.push(row("next", step("next", "Next")), row("last", step("last", "Last")));
  return rows;
}

Pagination.displayName = "pagination";

export { paginationRange };

export function PaginationList({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"ul">, "children"> & {
  readonly children?: ReactNode | ((state: { readonly items: readonly PaginationEntry[] }) => ReactNode);
}): ReactNode {
  const ctx = useContext(PaginationCompoundContext);
  const content = typeof children === "function" ? children({ items: ctx?.items ?? [] }) : children;
  // An explicit role: Safari drops list semantics from a list styled without bullets.
  return createElement("ul", { role: "list", "data-slot": "pagination-list", ...rest }, content);
}

export function PaginationItem(props: ComponentPropsWithoutRef<"li">): ReactNode {
  return createElement("li", { "data-slot": "pagination-item", ...props });
}

/**
 * A link with `getHref`, else a button. A link that goes nowhere has no
 * `href`, so it keeps the link role and leaves the tab order.
 */
function partAttrs(ctx: PaginationCompoundScope | null, page: number, disabled: boolean): Record<string, unknown> {
  const disabledAttrs = {
    "aria-disabled": disabled ? "true" : undefined,
    "data-disabled": disabled ? "" : undefined,
  };
  if (!ctx?.getHref) return { type: "button", ...disabledAttrs };
  if (disabled) return { role: "link", tabIndex: -1, ...disabledAttrs };
  return { href: ctx.getHref(page) };
}

type StateClassName<State> = string | ((state: State) => string | undefined) | undefined;

function resolveClassName<State>(className: StateClassName<State>, state: State): string | undefined {
  return typeof className === "function" ? className(state) : className;
}

export function PaginationLink({
  page,
  active,
  render,
  onClick,
  className,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "children" | "className"> & {
  readonly page?: number | undefined;
  readonly active?: boolean | undefined;
  readonly className?: StateClassName<PaginationLinkState>;
  readonly render?: RenderProp<PartElementProps<PaginationLinkState>, PaginationLinkState> | ReactElement | undefined;
  readonly children?: ReactNode | ((state: PaginationLinkState) => ReactNode);
}): ReactNode {
  const ctx = useContext(PaginationCompoundContext);
  const resolvedPage = page ?? 1;
  const isCurrent = active ?? Boolean(ctx && resolvedPage === ctx.page);
  const disabled = Boolean(ctx?.disabled || rest.disabled);
  const linkState: PaginationLinkState = {
    state: isCurrent ? "open" : "closed",
    disabled,
    pending: false,
    busy: false,
    open: isCurrent,
    pressed: false,
    checked: false,
    selected: isCurrent,
    expanded: false,
    value: resolvedPage,
    page: resolvedPage,
    current: isCurrent,
    active: isCurrent,
  };
  const content = typeof children === "function" ? children(linkState) : (children ?? String(resolvedPage));
  const { disabled: _disabled, ...attrs } = rest;
  return renderElement(
    ctx?.getHref ? "a" : "button",
    {
      ...partAttrs(ctx, resolvedPage, disabled),
      "data-slot": "pagination-link",
      "aria-current": isCurrent ? "page" : undefined,
      "data-current": isCurrent ? "" : undefined,
      "data-active": isCurrent ? "" : undefined,
      className: resolveClassName(className, linkState),
      ...attrs,
      onClick: (event: React.MouseEvent<HTMLElement>) => {
        onClick?.(event as React.MouseEvent<HTMLButtonElement>);
        if (event.defaultPrevented || !ctx || page === undefined) return;
        ctx.press("link", { page, disabled }, event);
      },
      children: content,
    } as never,
    render as never,
    linkState,
  );
}

export function PaginationEllipsis(props: ComponentPropsWithoutRef<"span">): ReactNode {
  return createElement(
    "span",
    { "aria-hidden": "true", "data-slot": "pagination-ellipsis", ...props },
    props.children ?? "…",
  );
}

type PaginationStepProps = Omit<ComponentPropsWithoutRef<"button">, "children" | "className"> & {
  readonly className?: StateClassName<PaginationStepState>;
  readonly render?: RenderProp<PartElementProps<PaginationStepState>, PaginationStepState> | ReactElement | undefined;
  readonly children?: ReactNode | ((state: PaginationStepState) => ReactNode);
};

const STEP_TEXT: Record<PaginationStep, string> = {
  first: "First",
  previous: "Previous",
  next: "Next",
  last: "Last",
};

/** Where a step goes from the current page, and whether it is at its end. */
function stepTarget(ctx: PaginationCompoundScope | null, slot: PaginationStep): StepTarget {
  if (ctx === null) return { page: 1, disabled: true };
  if (ctx.held?.slot === slot) return { page: ctx.held.page, disabled: false };
  const targets: Record<PaginationStep, number> = {
    first: 1,
    previous: ctx.page - 1,
    next: ctx.page + 1,
    last: ctx.pageCount,
  };
  const atEnd = slot === "first" || slot === "previous" ? ctx.page <= 1 : ctx.page >= ctx.pageCount;
  return { page: Math.min(ctx.pageCount, Math.max(1, targets[slot])), disabled: atEnd };
}

/**
 * A step part. At its end, or while the pagination is disabled, it says it is
 * disabled and does nothing, but stays in the tab order so focus is not lost.
 */
function stepPart(slot: PaginationStep) {
  function PaginationStepPart({ render, onClick, className, children, ...rest }: PaginationStepProps): ReactNode {
    const ctx = useContext(PaginationCompoundContext);
    const target = stepTarget(ctx, slot);
    const disabled = Boolean(target.disabled || ctx?.disabled || rest.disabled);
    const stepState: PaginationStepState = {
      state: "closed",
      disabled,
      pending: false,
      busy: false,
      open: false,
      pressed: false,
      checked: false,
      selected: false,
      expanded: false,
      value: target.page,
      page: target.page,
    };
    const content = typeof children === "function" ? children(stepState) : (children ?? STEP_TEXT[slot]);
    const { disabled: _disabled, ...attrs } = rest;
    return renderElement(
      ctx?.getHref ? "a" : "button",
      {
        ...partAttrs(ctx, target.page, disabled),
        "data-slot": `pagination-${slot}`,
        "data-part": slot,
        className: resolveClassName(className, stepState),
        ...attrs,
        onClick: (event: React.MouseEvent<HTMLElement>) => {
          onClick?.(event as React.MouseEvent<HTMLButtonElement>);
          if (event.defaultPrevented || !ctx) return;
          ctx.press(slot, { page: target.page, disabled }, event);
        },
        children: content,
      } as never,
      render as never,
      stepState,
    );
  }
  return PaginationStepPart;
}

/** Goes to the first page. */
export const PaginationFirst = stepPart("first");
/** Goes to the previous page. */
export const PaginationPrevious = stepPart("previous");
/** Goes to the next page. */
export const PaginationNext = stepPart("next");
/** Goes to the last page. */
export const PaginationLast = stepPart("last");

/** A controller for a `Pagination`: its api, once the nav is mounted. */
export function createPaginationController(): Controller<PrimitivePaginationApi> {
  return createController<PrimitivePaginationApi>();
}
