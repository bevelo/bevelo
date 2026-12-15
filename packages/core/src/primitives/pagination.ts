// Pagination on the headless kernel: a labelled nav of page buttons, with
// ellipses, a roving tab stop and a controlled page.
//
// The page is the host's state. The primitive renders the page it is given
// (clamped, because a stale `page` from the host must not render an empty nav)
// and reports every activation through `onChange`; it never keeps a second copy
// that could disagree with the host's. `page` is the kernel's controlled field:
// supplied once, it stays controlled, so a report is a callback and not a write.
// Uncontrolled, the primitive keeps the page itself, seeded from `defaultPage`.
//
// The range and the clamp are pure functions (`paginationRange` and `clampPage`
// in ./pagination-logic), so the truncation edge cases and the `page` the nav
// renders have one definition.
//
// Keyboard: the page numbers form one roving group (arrows move, Home/End jump),
// while Previous/Next/First/Last stay ordinary tab stops at either end of the
// list — a screen-reader user can reach them by Tab, and arrowing between numbers
// does not land on a control that leaves the page. The roving rules are
// ./roving-core's, which match the DOM engine in `../engines/roving`.
//
// Parts: root (the nav), page (one per number in the range, addressed by
// `{ scope: String(page) }`), ellipsis (the list row carrying a truncation mark,
// addressed by the side), and previous/next/first/last. The wrapper owns the
// `ul`/`li` layout and the mark itself.
//
// @stable

import { bindRovingGroup, readDirectionForKey } from "../bindings/roving-dom";
import { createDetails } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";
import { inputKey, preventInputDefault } from "../kernel/input";
import type { ReadingDirectionProbe } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { PartAddress, SlotDefinition } from "../primitive";
import type { AttrValue } from "../description";
import { clampPage, paginationRange } from "./pagination-logic";
import type { PaginationRangeItem } from "./pagination-logic";
import { rovingKey } from "./roving-core";
import type { RovingItem } from "./roving-core";

export type PrimitivePaginationOptions = {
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
  /** Pages that always show at each end. */
  boundaryCount?: number;
  disabled?: boolean;
  /** Accessible name of the nav. */
  label?: string;
  /** Adapter-owned probe for the reading direction of one keyboard input. */
  directionForKey?: ReadingDirectionProbe;
  /** Reports a page the user asked for, already clamped. `details.cancel()` keeps the current page. */
  onChange?: (page: number, details: PaginationChangeDetails) => void;
};

/** Why the page wants to change: a page, a step, or a controller. */
export type PaginationChangeReason =
  | "item-press"
  | "previous-press"
  | "next-press"
  | "first-press"
  | "last-press"
  | "imperative";

/** What `onChange` receives after the page. */
export type PaginationChangeDetails = ChangeDetails<PaginationChangeReason>;

export type PrimitivePaginationState = {
  /** The page the primitive renders when the host does not control it. */
  page: number;
  /** The host's last `page` prop, so only a real change takes over. */
  lastPage: number | undefined;
  /** The page button whose element carries the tab stop. */
  activePage: number;
  /** Bumped when a keyboard move asks the adapter to move DOM focus. */
  focusRequest: number;
};

export type PrimitivePaginationApi = {
  /** The page currently rendered, after clamping. */
  readonly page: number;
  /** The page whose button carries the tab stop right now. */
  readonly activePage: number;
  /**
   * Asks for a page, clamped, and reports it with its reason. Returns false when
   * the page is already current, the pagination is disabled, or the host canceled.
   */
  goTo(page: number, reason?: PaginationChangeReason, event?: unknown): boolean;
  /** Records focus a page button already received, without asking for focus. */
  trackFocus(page: number): void;
  /** Moves the tab stop and focus to a page button, for a keyboard move. */
  focusPage(page: number): void;
};

type PaginationOptions = PrimitivePaginationOptions;
type PaginationState = PrimitivePaginationState;
type PaginationApi = PrimitivePaginationApi;

/** `pageCount` as the rendered count: a pagination always names a page. */
function pageCountOf(pageCount: number | undefined): number {
  return typeof pageCount === "number" && Number.isFinite(pageCount)
    ? Math.max(1, Math.trunc(pageCount))
    : 1;
}

/** `siblingCount` as the rendered count. */
function siblingCountOf(siblingCount: number | undefined): number {
  return typeof siblingCount === "number" && Number.isFinite(siblingCount)
    ? Math.max(0, Math.trunc(siblingCount))
    : 1;
}

/** The page the nav renders: the host's, clamped, or the primitive's own. */
function currentPage(options: PaginationOptions, state: PaginationState): number {
  return clampPage(options.page ?? state.page, pageCountOf(options.pageCount));
}

function rangeOf(
  options: PaginationOptions,
  state: PaginationState,
): readonly PaginationRangeItem[] {
  return paginationRange(
    currentPage(options, state),
    pageCountOf(options.pageCount),
    siblingCountOf(options.siblingCount),
    options.boundaryCount ?? 1,
  );
}

/** The page a part address names, or undefined when it names none. */
function pageOf(address: PartAddress): number | undefined {
  if (address.scope === undefined) {
    return undefined;
  }
  const page = Number(address.scope);
  return Number.isInteger(page) && page >= 1 ? page : undefined;
}

/** The roving group: the page buttons of the rendered range, in order. */
function rovingItems(options: PaginationOptions, state: PaginationState): RovingItem[] {
  const entries: RovingItem[] = [];
  for (const item of rangeOf(options, state)) {
    if (item.type === "page") {
      entries.push({ value: String(item.page) });
    }
  }
  return entries;
}

type StepDirection = "previous" | "next" | "first" | "last";

/** One step control, derived from the page it would move away from. */
interface StepState {
  readonly label: string;
  readonly slot: string;
  readonly disabled: boolean;
  readonly target: number;
}

function stepState(
  direction: StepDirection,
  page: number,
  count: number,
  rootDisabled: boolean,
): StepState {
  switch (direction) {
    case "previous":
      return {
        label: "Previous page",
        slot: "pagination-previous",
        disabled: rootDisabled || page <= 1,
        target: page - 1,
      };
    case "next":
      return {
        label: "Next page",
        slot: "pagination-next",
        disabled: rootDisabled || page >= count,
        target: page + 1,
      };
    case "first":
      return {
        label: "First page",
        slot: "pagination-first",
        disabled: rootDisabled || page <= 1,
        target: 1,
      };
    case "last":
      return {
        label: "Last page",
        slot: "pagination-last",
        disabled: rootDisabled || page >= count,
        target: count,
      };
  }
}

export const paginationPrimitive = /* @__PURE__ */ definePrimitive<
  PaginationOptions,
  PaginationState,
  PaginationApi
>({
  name: "pagination",
  defaults: {
    defaultPage: 1,
    pageCount: 1,
    siblingCount: 1,
    disabled: false,
    label: "Pagination",
    directionForKey: readDirectionForKey,
  },
  options: {
    page: "number",
    defaultPage: "number",
    pageCount: "number",
    siblingCount: "number",
    boundaryCount: "number",
    disabled: "boolean",
    label: "string",
    directionForKey: "callback",
    onChange: "callback",
  },
  controlled: ["page"],
  state: (options) => {
    const page = clampPage(
      options.page ?? options.defaultPage ?? 1,
      pageCountOf(options.pageCount),
    );
    return {
      page,
      lastPage: options.page,
      // The current page is the element the engine's chosen-item rule picks: a
      // pagination's tab stop starts on the page the user is on.
      activePage: page,
      focusRequest: 0,
    };
  },
  sync: (options, state) => {
    const rendered = clampPage(options.page ?? state.page, pageCountOf(options.pageCount));
    const next: { lastPage?: number; activePage?: number } = {};
    const hostChange = options.page !== undefined && options.page !== state.lastPage;
    if (hostChange && options.page !== undefined) {
      next.lastPage = options.page;
    }
    // The tab stop follows the host's page when it changes, and never sits on a
    // button the range no longer renders — the engine's refresh(), in data.
    const stillRendered = rovingItems(options, state).some(
      (item) => item.value === String(state.activePage),
    );
    if (hostChange || !stillRendered) {
      next.activePage = rendered;
    }
    return Object.keys(next).length === 0 ? undefined : next;
  },
  api: ({ get, set, options, emit }) => {
    const rendered = (): number =>
      clampPage(options().page ?? get().page, pageCountOf(options().pageCount));

    return {
      get page() {
        return rendered();
      },
      get activePage() {
        return get().activePage;
      },
      goTo(target, reason = "imperative", event) {
        const current = options();
        if (current.disabled === true) {
          return false;
        }
        const next = clampPage(target, pageCountOf(current.pageCount));
        if (next === rendered()) {
          return false;
        }
        const details = createDetails<PaginationChangeReason>({ reason, event });
        emit("onChange", next, details);
        if (details.canceled) {
          return false;
        }
        // A controlled pagination refuses this write (the kernel's latch); the
        // host still gets the report and decides.
        set({ page: next });
        return true;
      },
      trackFocus(page) {
        const next = clampPage(page, pageCountOf(options().pageCount));
        if (get().activePage !== next) {
          set({ activePage: next });
        }
      },
      focusPage(page) {
        const current = options();
        if (current.disabled === true) {
          return;
        }
        const count = pageCountOf(current.pageCount);
        if (!Number.isInteger(page) || page < 1 || page > count) {
          return;
        }
        set({ activePage: page, focusRequest: get().focusRequest + 1 });
      },
    };
  },
  slots: (_state, options) => {
    const rootDisabled = options.disabled === true;

    const tabIndexOf = (
      current: PaginationState,
      page: number,
    ): number | undefined => {
      if (rootDisabled) {
        // A disabled pagination stops the engine, which removes every tabindex.
        return undefined;
      }
      return current.activePage === page ? 0 : -1;
    };

    /** The arrow/Home/End contract, plus the engine's always-prevent rule. */
    const move = (ctx: { api: PaginationApi }, event: unknown, current: PaginationState): void => {
      if (rootDisabled) {
        return;
      }
      const result = rovingKey(event, rovingItems(options, current), String(ctx.api.activePage), {
        orientation: "horizontal",
        loop: false,
        dir: options.directionForKey?.(event) ?? "ltr",
      });
      if (!result.handled) {
        return;
      }
      preventInputDefault(event);
      if (result.next !== undefined) {
        ctx.api.focusPage(Number(result.next));
      }
    };

    const pageSlot: SlotDefinition<PaginationOptions, PaginationState, PaginationApi> = {
      tag: "button",
      when: (current: PaginationState, _options: PaginationOptions, address: PartAddress) => {
        const page = pageOf(address);
        if (page === undefined) {
          return false;
        }
        return rangeOf(options, current).some(
          (item) => item.type === "page" && item.page === page,
        );
      },
      state: (current: PaginationState, _options: PaginationOptions, address: PartAddress) => {
        const page = pageOf(address) ?? 0;
        const active = page === currentPage(options, current);
        return {
          page,
          current: active,
          state: active ? "current" : "idle",
          active: page === current.activePage,
        };
      },
      attrs: (
        current: PaginationState,
        _options: PaginationOptions,
        address: PartAddress,
      ): Record<string, AttrValue> => {
        const page = pageOf(address);
        if (page === undefined) {
          return {};
        }
        const active = page === currentPage(options, current);
        return {
          type: "button",
          "data-page": page,
          "data-state": active ? "current" : "idle",
          "data-current": active ? "" : undefined,
          "aria-current": active ? "page" : undefined,
          "aria-label": "Page " + page,
          "data-slot": "pagination-link",
          "aria-disabled": rootDisabled ? "true" : undefined,
          disabled: rootDisabled ? true : undefined,
          tabindex: tabIndexOf(current, page),
        };
      },
      on: (
        current: PaginationState,
        _options: PaginationOptions,
        ctx: { api: PaginationApi },
        address: PartAddress,
      ) => {
        const page = pageOf(address);
        if (page === undefined) {
          return {};
        }
        return {
          click: (event) => ctx.api.goTo(page, "item-press", event),
          keydown: (event) => {
            if (rootDisabled) {
              return;
            }
            const key = inputKey(event);
            if (key === "Enter" || key === " " || key === "Spacebar") {
              preventInputDefault(event);
              ctx.api.goTo(page, "item-press", event);
              return;
            }
            move(ctx, event, current);
          },
          focus: () => ctx.api.trackFocus(page),
        };
      },
    };

    const stepSlot = (
      direction: StepDirection,
    ): SlotDefinition<PaginationOptions, PaginationState, PaginationApi> => ({
      tag: "button",
      state: (current: PaginationState) => {
        const spec = stepState(
          direction,
          currentPage(options, current),
          pageCountOf(options.pageCount),
          rootDisabled,
        );
        return {
          direction,
          disabled: spec.disabled,
          state: spec.disabled ? "disabled" : "idle",
          target: spec.target,
        };
      },
      attrs: (current: PaginationState): Record<string, AttrValue> => {
        const spec = stepState(
          direction,
          currentPage(options, current),
          pageCountOf(options.pageCount),
          rootDisabled,
        );
        return {
          type: "button",
          "aria-label": spec.label,
          "data-direction": direction,
          // Both names are spelled per direction and stay literals, so a search
          // for the selector finds them in the source.
          "data-part": direction,
          "data-slot": spec.slot,
          "data-state": spec.disabled ? "disabled" : "idle",
          "aria-disabled": spec.disabled ? "true" : undefined,
          disabled: spec.disabled ? true : undefined,
        };
      },
      on: (_current: PaginationState, _options: PaginationOptions, ctx: { api: PaginationApi }) => {
        // The component reads the page at event time; `api.page` is that read.
        const spec = (): StepState =>
          stepState(direction, ctx.api.page, pageCountOf(options.pageCount), rootDisabled);
        return {
          click: (event) => ctx.api.goTo(spec().target, `${direction}-press`, event),
          keydown: (event) => {
            const key = inputKey(event);
            if (key !== "Enter" && key !== " " && key !== "Spacebar") {
              return;
            }
            const target = spec();
            // A disabled button is refused before the default is claimed, the
            // way the component's root handler checks the attribute first.
            if (target.disabled) {
              return;
            }
            preventInputDefault(event);
            ctx.api.goTo(target.target, `${direction}-press`, event);
          },
        };
      },
    });

    return {
      root: {
        tag: "nav",
        state: (current: PaginationState) => ({
          page: currentPage(options, current),
          pageCount: pageCountOf(options.pageCount),
          siblingCount: siblingCountOf(options.siblingCount),
          boundaryCount: options.boundaryCount ?? 1,
          activePage: current.activePage,
          focusRequest: current.focusRequest,
          disabled: rootDisabled,
        }),
        attrs: (current: PaginationState): Record<string, AttrValue> => ({
          "data-slot": "pagination",
          "aria-label": options.label ?? "Pagination",
          "aria-disabled": rootDisabled ? "true" : undefined,
          "data-page": currentPage(options, current),
          "data-page-count": pageCountOf(options.pageCount),
          "data-disabled": rootDisabled ? "" : undefined,
        }),
        bind: (el, ctx) =>
          bindRovingGroup(el, ctx, {
            selector: "[data-page]",
            valueAttr: "data-page",
            targetValue: (s) => String(s.activePage),
            focusRequest: (s) => s.focusRequest,
          }),
      },
      page: pageSlot,
      ellipsis: {
        tag: "li",
        when: (current: PaginationState, _options: PaginationOptions, address: PartAddress) => {
          const side = address.scope;
          if (side !== "start" && side !== "end") {
            return false;
          }
          return rangeOf(options, current).some(
            (item) => item.type === "ellipsis" && item.side === side,
          );
        },
        state: (_current: PaginationState, _options: PaginationOptions, address: PartAddress) => ({
          side: address.scope ?? "end",
        }),
        attrs: (_current: PaginationState, _options: PaginationOptions, address: PartAddress): Record<string, AttrValue> => ({
          "data-ellipsis": address.scope,
          "data-slot": "pagination-ellipsis",
        }),
      },
      previous: stepSlot("previous"),
      next: stepSlot("next"),
      first: stepSlot("first"),
      last: stepSlot("last"),
    };
  },
  agent: {
    actions: {
      goTo: { args: { page: "number" } },
    },
    contract: ({ api }) => ({
      state: () => String(api.page),
      restore: (value) => {
        const next = Number(value);
        if (!Number.isInteger(next) || next < 1) return false;
        api.goTo(next);
        return true;
      },
    }),
  },
});
