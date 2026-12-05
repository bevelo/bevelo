// The Solid adapter for the pagination primitive.
//
// The primitive owns the page (controlled through `page`, seeded from
// `defaultPage`), the rendered range, the clamping, the roving tab stop over the
// page numbers and every attribute. This wrapper places the nav's structure —
// `nav > ul > li` — and the four step controls and ellipsis rows, because the
// kernel has no content slot to put a list inside.
//
// Only the page numbers are in the roving group; Previous/Next/First/Last stay
// ordinary tab stops. Page buttons are addressed by their page (`scope`), so a
// range shift never leaves a row addressing the wrong number.
//
// @stable — follows semver.

import { For, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { paginationRange } from "@bevelo/core";
import type { PaginationRangeItem } from "@bevelo/core";
import { paginationPrimitive } from "@bevelo/core/primitives/pagination";
import type {
  PrimitivePaginationApi,
  PrimitivePaginationOptions,
  PrimitivePaginationState,
} from "@bevelo/core/primitives/pagination";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";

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
  /** Total item count; with `pageSize` it derives the page count when `pageCount` is absent. */
  total?: number;
  /** Items per page, read with `total`. */
  pageSize?: number;
  /** Renders a page button's content; the page number when left out. */
  item?: (state: { readonly page: number; readonly current: boolean }) => JSX.Element;
  /** Content of the first-page button. */
  firstLabel?: JSX.Element;
  /** Content of the previous-page button. */
  previousLabel?: JSX.Element;
  /** Content of the next-page button. */
  nextLabel?: JSX.Element;
  /** Content of the last-page button. */
  lastLabel?: JSX.Element;
  /** Content of a folded gap in the page list. */
  ellipsis?: JSX.Element;
  /** Neighbours on each side of the current page. */
  siblingCount?: number;
  disabled?: boolean;
  /** Accessible name of the nav. */
  label?: string;
  /** Reports a page the user asked for, already clamped. */
  onChange?: (page: number) => void;
  /** Replace the nav's element. It receives the part's props and state. */
  render?: HeadlessPartRender<PrimitivePaginationState>;
  /** The nav's element. */
  ref?: HTMLElement | ((element: HTMLElement) => void);
  /** Receives the component's api (`goTo`, `focusPage`, `page`) while mounted. */
  controller?: Controller<PrimitivePaginationApi>;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const OPTION_KEYS = [
  "page",
  "defaultPage",
  "pageCount",
  "siblingCount",
  "disabled",
  "label",
  "onChange",
  "render",
  "ref",
  "controller",
  "total",
  "pageSize",
  "item",
  "firstLabel",
  "previousLabel",
  "nextLabel",
  "lastLabel",
  "ellipsis",
] as const;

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
  readonly item: ((state: { readonly page: number; readonly current: boolean }) => JSX.Element) | undefined;
}): JSX.Element {
  return usePart(
    props.handle,
    "page",
    () => ({
      children:
        props.item === undefined
          ? String(props.page)
          : props.item({ page: props.page, current: (props.handle.state() as unknown as { page: number }).page === props.page }),
    }),
    undefined,
    { scope: String(props.page) },
  );
}

/** A truncation row: the `li` is the part, the mark is the wrapper's content. */
function PaginationEllipsisNode(props: {
  readonly handle: PaginationPrimitiveHandle;
  readonly side: "start" | "end";
  readonly mark: JSX.Element;
}): JSX.Element {
  return usePart(
    props.handle,
    "ellipsis",
    () => ({
      children: (
        <span aria-hidden="true" data-ellipsis={props.side}>
          {props.mark ?? "\u2026"}
        </span>
      ),
    }),
    undefined,
    { scope: props.side },
  );
}

/** First, previous, next or last: one part name each, outside the roving group. */
function PaginationStepNode(props: {
  readonly handle: PaginationPrimitiveHandle;
  readonly direction: "first" | "previous" | "next" | "last";
  readonly label: JSX.Element;
}): JSX.Element {
  return usePart(props.handle, props.direction, () => ({ children: props.label }));
}

export function Pagination(props: PaginationProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  const options = (): PrimitivePaginationOptions => ({
    ...(local.page === undefined ? {} : { page: local.page }),
    ...(local.defaultPage === undefined ? {} : { defaultPage: local.defaultPage }),
    ...(local.pageCount !== undefined
      ? { pageCount: local.pageCount }
      : local.total !== undefined && (local.pageSize ?? 10) > 0
        ? { pageCount: Math.max(1, Math.ceil(local.total / (local.pageSize ?? 10))) }
        : {}),
    ...(local.siblingCount === undefined ? {} : { siblingCount: local.siblingCount }),
    ...(local.disabled === undefined ? {} : { disabled: local.disabled }),
    ...(local.label === undefined ? {} : { label: local.label }),
    ...(local.onChange === undefined ? {} : { onChange: (page: number) => local.onChange?.(page) }),
  });

  const handle = usePrimitive(paginationPrimitive, options);
  const state = (): PaginationRootState => handle.state() as unknown as PaginationRootState;
  useControllerAttach(local.controller, handle.api);

  // `<For>` keys its rows by reference, and `paginationRange` returns fresh
  // objects on every call. Without a cache, a state change that does not change
  // the range (a focus move) would still rebuild every row and throw away the
  // focused button. One object per page/side, reused for as long as it is in the
  // range.
  const itemCache = new Map<string, PaginationRangeItem>();
  const range = (): readonly PaginationRangeItem[] => {
    const items = paginationRange(state().page, state().pageCount, state().siblingCount);
    const live = new Set<string>();
    const stable = items.map((item) => {
      const key = item.type === "page" ? "page:" + item.page : "ellipsis:" + item.side;
      live.add(key);
      let cached = itemCache.get(key);
      if (cached === undefined) {
        cached = item;
        itemCache.set(key, cached);
      }
      return cached;
    });
    // A page that left the range has no row, so its cache entry has no reader;
    // dropping it keeps the cache the size of the rendered range, not of every
    // page ever visited.
    for (const key of itemCache.keys()) {
      if (!live.has(key)) {
        itemCache.delete(key);
      }
    }
    return stable;
  };

  const list = (): JSX.Element => (
    <ul data-slot="pagination-list">
      <li data-slot="pagination-item">
        <PaginationStepNode handle={handle} direction="first" label={local.firstLabel ?? "First"} />
      </li>
      <li data-slot="pagination-item">
        <PaginationStepNode handle={handle} direction="previous" label={local.previousLabel ?? "Previous"} />
      </li>
      <For each={range()}>
        {(entry) =>
          entry.type === "page" ? (
            <li data-slot="pagination-item">
              <PaginationPageNode handle={handle} page={entry.page} item={local.item} />
            </li>
          ) : (
            <PaginationEllipsisNode handle={handle} side={entry.side} mark={local.ellipsis} />
          )
        }
      </For>
      <li data-slot="pagination-item">
        <PaginationStepNode handle={handle} direction="next" label={local.nextLabel ?? "Next"} />
      </li>
      <li data-slot="pagination-item">
        <PaginationStepNode handle={handle} direction="last" label={local.lastLabel ?? "Last"} />
      </li>
    </ul>
  );

  // Built once so reading root element props never rebuilds the list in memory
  // and swaps the inserted tree for detached clones.
  const listChildren = list();

  return usePart(
    handle,
    "root",
    () => ({
      ...element,
      ref: local.ref,
      children: listChildren,
    }),
    local.render,
  );
}

/** A controller for a `Pagination`: its api, once the nav is mounted. */
export function createPaginationController(): Controller<PrimitivePaginationApi> {
  return createController<PrimitivePaginationApi>();
}
