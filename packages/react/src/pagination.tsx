/**
 * @stable
 */
import { createElement } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { paginationRange } from "@ui-kit/core";
import { paginationPrimitive } from "@ui-kit/core/primitives/pagination";
import type {
  PrimitivePaginationApi,
  PrimitivePaginationOptions,
  PrimitivePaginationState,
} from "@ui-kit/core/primitives/pagination";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { useRovingFocus } from "./roving-focus";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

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
  /** Neighbours on each side of the current page. */
  siblingCount?: number;
  disabled?: boolean;
  /** Accessible name of the nav. */
  label?: string;
  /** Reports a page the user asked for, already clamped. */
  onChange?: (page: number) => void;
  /** Older name for `onChange`; folded by the primitive, one call per gesture. */
  onPageChange?: (page: number) => void;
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
  readonly refFor: (value: string) => (node: HTMLElement | null) => void;
}): ReactNode {
  return usePart(
    props.handle as never,
    "page",
    { ref: props.refFor(String(props.page)), children: String(props.page) },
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

export function Pagination(props: PaginationProps): ReactElement | null {
  const {
    page,
    defaultPage,
    pageCount,
    siblingCount,
    disabled,
    label,
    onChange,
    onPageChange,
    render,
    ref: hostRef,
    controller,
    className,
    style,
    ...element
  } = props;

  const handle = usePrimitive(paginationPrimitive, {
    ...(page === undefined ? {} : { page }),
    ...(defaultPage === undefined ? {} : { defaultPage }),
    ...(pageCount === undefined ? {} : { pageCount }),
    ...(siblingCount === undefined ? {} : { siblingCount }),
    ...(disabled === undefined ? {} : { disabled }),
    ...(label === undefined ? {} : { label }),
    ...(onChange === undefined ? {} : { onChange }),
    ...(onPageChange === undefined ? {} : { onPageChange }),
  });

  const state = handle.state as unknown as PaginationRootState;
  const api = handle.api;
  useControllerAttach(controller, api);
  const roving = useRovingFocus(state.focusRequest, String(state.activePage));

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
            refFor: roving.refFor,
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

export {
  PaginationFirst,
  PaginationLast,
  PaginationNext,
  PaginationPrevious,
} from "./pagination-parts";
export type { PaginationRootProps } from "./pagination-parts";

/** A controller for a `Pagination`: its api, once the nav is mounted. */
export function createPaginationController(): Controller<PrimitivePaginationApi> {
  return createController<PrimitivePaginationApi>();
}
