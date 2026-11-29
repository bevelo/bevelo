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
import { paginationRange } from "@ui-kit/core";
import type { PaginationRangeItem } from "@ui-kit/core";
import { paginationPrimitive } from "@ui-kit/core/primitives/pagination";
import type {
  PrimitivePaginationApi,
  PrimitivePaginationOptions,
  PrimitivePaginationState,
} from "@ui-kit/core/primitives/pagination";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";
import { useRovingFocus } from "./roving-focus";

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
  "onPageChange",
  "render",
  "ref",
  "controller",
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
  readonly refFor: (value: string) => (node: HTMLElement | null) => void;
}): JSX.Element {
  return usePart(
    props.handle,
    "page",
    () => ({
      ref: props.refFor(String(props.page)),
      children: String(props.page),
    }),
    undefined,
    { scope: String(props.page) },
  );
}

/** A truncation row: the `li` is the part, the mark is the wrapper's content. */
function PaginationEllipsisNode(props: {
  readonly handle: PaginationPrimitiveHandle;
  readonly side: "start" | "end";
}): JSX.Element {
  return usePart(
    props.handle,
    "ellipsis",
    () => ({
      children: (
        <span aria-hidden="true" data-ellipsis={props.side}>
          {"\u2026"}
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
  readonly label: string;
}): JSX.Element {
  return usePart(props.handle, props.direction, () => ({ children: props.label }));
}

export function Pagination(props: PaginationProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  const options = (): PrimitivePaginationOptions => ({
    ...(local.page === undefined ? {} : { page: local.page }),
    ...(local.defaultPage === undefined ? {} : { defaultPage: local.defaultPage }),
    ...(local.pageCount === undefined ? {} : { pageCount: local.pageCount }),
    ...(local.siblingCount === undefined ? {} : { siblingCount: local.siblingCount }),
    ...(local.disabled === undefined ? {} : { disabled: local.disabled }),
    ...(local.label === undefined ? {} : { label: local.label }),
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onPageChange === undefined ? {} : { onPageChange: local.onPageChange }),
  });

  const handle = usePrimitive(paginationPrimitive, options);
  const state = (): PaginationRootState => handle.state() as unknown as PaginationRootState;
  useControllerAttach(local.controller, handle.api);
  const roving = useRovingFocus(() => state().focusRequest, () => String(state().activePage));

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
        <PaginationStepNode handle={handle} direction="first" label="First" />
      </li>
      <li data-slot="pagination-item">
        <PaginationStepNode handle={handle} direction="previous" label="Previous" />
      </li>
      <For each={range()}>
        {(entry) =>
          entry.type === "page" ? (
            <li data-slot="pagination-item">
              <PaginationPageNode handle={handle} page={entry.page} refFor={roving.refFor} />
            </li>
          ) : (
            <PaginationEllipsisNode handle={handle} side={entry.side} />
          )
        }
      </For>
      <li data-slot="pagination-item">
        <PaginationStepNode handle={handle} direction="next" label="Next" />
      </li>
      <li data-slot="pagination-item">
        <PaginationStepNode handle={handle} direction="last" label="Last" />
      </li>
    </ul>
  );

  // Built once so reading root element props never rebuilds the list in memory
  // and overwrites roving-focus element refs with detached clones.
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
