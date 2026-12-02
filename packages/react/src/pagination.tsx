/**
 * @stable
 */
import { createContext, createElement, useContext, useState } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { paginationRange } from "@bevelo/core";
import { paginationPrimitive } from "@bevelo/core/primitives/pagination";
import type {
  PrimitivePaginationApi,
  PrimitivePaginationOptions,
  PrimitivePaginationState,
} from "@bevelo/core/primitives/pagination";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { renderElement, type PartElementProps, type PrimitiveState, type RenderProp } from "./primitive";

// The headless path for a pagination.
//
// The primitive owns the page (controlled through `page`, seeded from
// `defaultPage`), the rendered range, the clamping, the roving tab stop over the
// page numbers and every attribute. This wrapper places the nav's structure —
// `nav > ul > li` — and the four step controls and ellipsis rows, because the
// kernel has no content slot to put a list inside.
//
// What stayed the same: the markup (`data-slot="pagination"` nav, the list, one
// `pagination-item` row per control, the `pagination-link` page button, the
// `pagination-ellipsis` row with its aria-hidden mark, the four step controls and
// their `data-part` names), only the page numbers are in the roving group, and
// Previous/Next stay ordinary tab stops. `onPageChange` is still the older name
// for `onChange`.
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
  disabled?: boolean;
  /** Accessible name of the nav. */
  label?: string;
  children?: ReactNode;
  /** Reports a page the user asked for, already clamped. */
  onChange?: (page: number, details: { readonly reason: string }) => void;
  /** Older name for `onChange`; folded by the primitive, one call per gesture. */
  onPageChange?: (page: number, details: { readonly reason: string }) => void;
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

interface PaginationCompoundScope {
  readonly page: number;
  readonly pageCount: number;
  readonly items: readonly (number | "start-ellipsis" | "end-ellipsis")[];
  readonly disabled: boolean;
  readonly goTo: (next: number) => void;
}
const PaginationCompoundContext = createContext<PaginationCompoundScope | null>(null);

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

export function Pagination(props: PaginationProps): ReactElement | null {
  const {
    page,
    defaultPage = 1,
    pageCount,
    total,
    pageSize = 10,
    siblingCount = 1,
    disabled = false,
    label = "Pagination",
    children,
    onChange,
    onPageChange,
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
  const [uncontrolledPage, setUncontrolledPage] = useState(defaultPage);
  const emitPageChange = (next: number) => {
    const details = { reason: "press" };
    if (onChange) {
      if (onChange.length > 1) onChange(next, details);
      else (onChange as (p: number) => void)(next);
    }
    if (onPageChange) {
      if (onPageChange.length > 1) onPageChange(next, details);
      else (onPageChange as (p: number) => void)(next);
    }
  };
  const handle = usePrimitive(paginationPrimitive, {
    ...(page === undefined ? {} : { page }),
    ...(defaultPage === undefined ? {} : { defaultPage }),
    ...(derivedCount === undefined ? {} : { pageCount: derivedCount }),
    ...(siblingCount === undefined ? {} : { siblingCount }),
    ...(disabled === undefined ? {} : { disabled }),
    ...(label === undefined ? {} : { label }),
    ...(onChange === undefined && onPageChange === undefined ? {} : { onChange: emitPageChange }),
  });

  const state = handle.state as unknown as PaginationRootState;
  const api = handle.api;
  useControllerAttach(controller, api);

  if (children !== undefined) {
    const activePage = page ?? uncontrolledPage;
    const totalPages = derivedCount ?? state.pageCount ?? 1;
    const clampedPage = Math.max(1, Math.min(totalPages, activePage));
    const listItems = paginationRange(clampedPage, totalPages, siblingCount).map((entry) =>
      entry.type === "page"
        ? entry.page
        : (`${entry.side}-ellipsis` as "start-ellipsis" | "end-ellipsis"),
    );
    const goTo = (next: number): void => {
      const clamped = Math.max(1, Math.min(totalPages, next));
      if (clamped === clampedPage || disabled) return;
      if (page === undefined) setUncontrolledPage(clamped);
      emitPageChange(clamped);
    };
    return createElement(
      PaginationCompoundContext.Provider,
      {
        value: {
          page: clampedPage,
          pageCount: totalPages,
          items: listItems,
          disabled,
          goTo,
        },
      },
      renderElement(
        "nav",
        {
          "data-slot": "pagination",
          "data-part": "root",
          "aria-label": label,
          ...element,
          className,
          style,
          ref: hostRef,
          children,
        } as never,
        render as never,
      ) as ReactElement,
    );
  }

  const step = (
    direction: "first" | "previous" | "next" | "last",
    text: string,
  ): ReactNode =>
    createElement(PaginationStepNode, {
      handle: handle as never,
      direction,
      label: text,
    });

  const rows: ReactNode[] = [
    row("first", step("first", "First")),
    row("previous", step("previous", "Previous")),
  ];
  for (const entry of paginationRange(state.page, state.pageCount, state.siblingCount)) {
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

  return usePart(
    handle as never,
    "root",
    {
      ...element,
      ...(className === undefined ? {} : { className }),
      ...(style === undefined ? {} : { style }),
      ref: hostRef,
      children: createElement("ul", { "data-slot": "pagination-list" }, rows),
    },
    render as never,
  ) as ReactElement | null;
}

Pagination.displayName = "pagination";

export { paginationRange };

export function PaginationList({
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"ul">, "children"> & {
  readonly children?:
    | ReactNode
    | ((state: { readonly items: readonly (number | "start-ellipsis" | "end-ellipsis")[] }) => ReactNode);
}): ReactNode {
  const ctx = useContext(PaginationCompoundContext);
  const content =
    typeof children === "function"
      ? children({ items: ctx?.items ?? [] })
      : children;
  return createElement("ul", { "data-slot": "pagination-list", ...rest }, content);
}
export function PaginationItem(props: ComponentPropsWithoutRef<"li">): ReactNode {
  return createElement("li", { "data-slot": "pagination-item", ...props });
}
export function PaginationLink({
  page,
  active,
  render,
  onClick,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "children"> & {
  readonly page?: number | undefined;
  readonly active?: boolean | undefined;
  readonly render?:
    | RenderProp<PartElementProps<PaginationLinkState>, PaginationLinkState>
    | ReactElement
    | undefined;
  readonly children?: ReactNode | ((state: PaginationLinkState) => ReactNode);
}): ReactNode {
  const ctx = useContext(PaginationCompoundContext);
  const resolvedPage = page ?? 1;
  const isCurrent = active ?? Boolean(ctx && resolvedPage === ctx.page);
  const linkState: PaginationLinkState = {
    state: isCurrent ? "open" : "closed",
    disabled: Boolean(ctx?.disabled || rest.disabled),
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
  const content =
    typeof children === "function" ? children(linkState) : (children ?? String(resolvedPage));
  return renderElement(
    "button",
    {
      type: "button",
      "data-slot": "pagination-link",
      "aria-current": isCurrent ? "page" : undefined,
      "data-active": isCurrent ? "" : undefined,
      disabled: linkState.disabled,
      ...rest,
      onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
        onClick?.(e);
        if (ctx && page !== undefined) ctx.goTo(page);
      },
      children: content,
    } as never,
    render as never,
    linkState,
  );
}
export function PaginationEllipsis(props: ComponentPropsWithoutRef<"span">): ReactNode {
  return createElement("span", { "aria-hidden": "true", "data-slot": "pagination-ellipsis", ...props }, props.children ?? "\u2026");
}
export function PaginationPrevious({
  render,
  onClick,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "children"> & {
  readonly render?:
    | RenderProp<PartElementProps<PaginationStepState>, PaginationStepState>
    | ReactElement
    | undefined;
  readonly children?: ReactNode | ((state: PaginationStepState) => ReactNode);
}): ReactNode {
  const ctx = useContext(PaginationCompoundContext);
  const targetPage = Math.max(1, (ctx?.page ?? 1) - 1);
  const isDisabled = Boolean(rest.disabled || ctx?.disabled || (ctx !== null && ctx.page <= 1));
  const stepState: PaginationStepState = {
    state: "closed",
    disabled: isDisabled,
    pending: false,
    busy: false,
    open: false,
    pressed: false,
    checked: false,
    selected: false,
    expanded: false,
    value: targetPage,
    page: targetPage,
  };
  const content = typeof children === "function" ? children(stepState) : (children ?? "Previous");
  return renderElement(
    "button",
    {
      type: "button",
      "data-slot": "pagination-previous",
      disabled: isDisabled,
      ...rest,
      onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
        onClick?.(e);
        if (ctx && !isDisabled) ctx.goTo(targetPage);
      },
      children: content,
    } as never,
    render as never,
    stepState,
  );
}
export function PaginationNext({
  render,
  onClick,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "children"> & {
  readonly render?:
    | RenderProp<PartElementProps<PaginationStepState>, PaginationStepState>
    | ReactElement
    | undefined;
  readonly children?: ReactNode | ((state: PaginationStepState) => ReactNode);
}): ReactNode {
  const ctx = useContext(PaginationCompoundContext);
  const targetPage = Math.min(ctx?.pageCount ?? 1, (ctx?.page ?? 1) + 1);
  const isDisabled = Boolean(
    rest.disabled || ctx?.disabled || (ctx !== null && ctx.page >= ctx.pageCount),
  );
  const stepState: PaginationStepState = {
    state: "closed",
    disabled: isDisabled,
    pending: false,
    busy: false,
    open: false,
    pressed: false,
    checked: false,
    selected: false,
    expanded: false,
    value: targetPage,
    page: targetPage,
  };
  const content = typeof children === "function" ? children(stepState) : (children ?? "Next");
  return renderElement(
    "button",
    {
      type: "button",
      "data-slot": "pagination-next",
      disabled: isDisabled,
      ...rest,
      onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
        onClick?.(e);
        if (ctx && !isDisabled) ctx.goTo(targetPage);
      },
      children: content,
    } as never,
    render as never,
    stepState,
  );
}

export {
  PaginationFirst,
  PaginationLast,
} from "./pagination-parts";
export type { PaginationRootProps } from "./pagination-parts";

/** A controller for a `Pagination`: its api, once the nav is mounted. */
export function createPaginationController(): Controller<PrimitivePaginationApi> {
  return createController<PrimitivePaginationApi>();
}
