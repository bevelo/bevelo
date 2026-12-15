/**
 * @stable
 *
 * A presentational list: the primitive owns the contract every event's elements
 * carry — the status hook and word, the ISO check that decides `datetime`, the
 * `data-last` flag that hides the trailing rail — and this wrapper places the
 * host's events, because a slot carries attributes and not content.
 *
 * The wrapper still renders the component's own root element rather than a
 * container: a timeline is placed inside a page or a panel, where a wrapper adds
 * a block-level node the caller did not ask for.
 */
import {
  createContext,
  createElement,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactNode, Ref } from "react";
import { createRovingFocus, createTimelinePositions } from "@bevelo/dom";
import type { RovingFocus, TimelinePositions } from "@bevelo/dom";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import * as TimelineParts from "./timeline-parts";
import { timelinePrimitive } from "@bevelo/core";
import type {
  PrimitiveOptions,
  TimelineItem as TimelineItemData,
  TimelineOrientation,
  TimelineStatus as CoreTimelineStatus,
} from "@bevelo/core";
import { hostChannelProps } from "./host-channels";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { mergeRefs, type PartElementProps, type PrimitiveState, type RenderProp } from "./primitive";

export type TimelineStatus = CoreTimelineStatus | "current" | "upcoming";

/** The props `Timeline` takes. */
export type TimelineProps = {
  items?: readonly TimelineItemData[] | undefined;
  orientation?: TimelineOrientation | undefined;
  /** Accessible feed role mode for dynamic streams. */
  feed?: boolean | undefined;
  /** Marks feed updates in progress. */
  busy?: boolean | undefined;
  /** Whether the arrow keys wrap from the last event to the first. Defaults to true. */
  loop?: boolean | undefined;
  /** Compound children (`<TimelineItem>`, etc.). */
  children?: ReactNode | undefined;
  controller?: Controller<TimelineController> | undefined;
  /** The list's accessible name. An empty name leaves the list unnamed. */
  label?: string | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  ref?: Ref<HTMLElement> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const NO_ITEMS: readonly TimelineItemData[] = [];

interface RowProps {
  readonly handle: HeadlessHandle<PrimitiveOptions, unknown, unknown>;
  readonly item: TimelineItemData;
  readonly index: number;
}

/** The status word an item shows next to its colour hook. */
function statusWord(status: CoreTimelineStatus | undefined): CoreTimelineStatus {
  return status ?? "pending";
}

/**
 * One event.
 *
 * Its own component because the number of events changes with the data: a loop of
 * `usePart` calls in the parent would change the parent's hook count with it.
 */
function TimelineRow(props: RowProps): ReactNode {
  const { handle, item, index } = props;
  const icon = usePart(
    handle,
    "icon",
    { children: descriptionNodes(item.icon) },
    undefined,
    { index },
  );
  const connector = usePart(handle, "connector", {}, undefined, { index });
  const title = usePart(handle, "title", { children: item.title }, undefined, { index });
  // The status as a word, not just a colour: the item must be readable when the
  // stylesheet is not.
  const status = usePart(
    handle,
    "status",
    { children: statusWord(item.status) },
    undefined,
    { index },
  );
  const description = usePart(
    handle,
    "description",
    { children: item.description },
    undefined,
    { index },
  );
  const time = usePart(handle, "time", { children: item.time }, undefined, { index });
  return usePart(
    handle,
    "item",
    {
      children: createElement(
        Fragment,
        null,
        icon,
        connector,
        title,
        status,
        description,
        time,
      ),
    },
    undefined,
    { index },
  );
}

/**
 * An ordered list of events.
 *
 * The root is the `<ol>`; each event is an `<li>` with a marker, a connector, a
 * title, the status word, an optional description and an optional `<time>`.
 */
interface TimelineSurface {
  readonly orientation: TimelineOrientation;
  readonly feed: boolean;
}

const TimelineCompoundContext = /* @__PURE__ */ createContext<TimelineSurface | null>(null);

const ITEM_SELECTOR = '[data-slot="timeline-item"]';

/** The parts an event names itself and describes itself with, in reading order. */
const DESCRIBING_PARTS = ["time", "description"] as const;

type TimelinePartName = "title" | (typeof DESCRIBING_PARTS)[number];

interface TimelineItemSurface {
  readonly status: TimelineStatus | undefined;
  readonly orientation: TimelineOrientation;
  readonly idOf: (part: TimelinePartName) => string;
  readonly register: (part: TimelinePartName) => () => void;
}

const TimelineItemContext = /* @__PURE__ */ createContext<TimelineItemSurface | null>(null);

/**
 * An event's status as boolean hooks, so a stylesheet and a spec can select one
 * state without reading an attribute's value.
 */
function statusFlags(status: TimelineStatus | undefined): Record<string, string | undefined> {
  return {
    "data-complete": status === "complete" ? "" : undefined,
    "data-current": status === "current" ? "" : undefined,
    "data-upcoming": status === "upcoming" ? "" : undefined,
  };
}

/** The attributes every part inside an event carries: its status and the list's direction. */
function insideItemProps(item: TimelineItemSurface | null): Record<string, string | undefined> {
  return {
    ...statusFlags(item?.status),
    ...(item === null ? {} : { "data-orientation": item.orientation }),
  };
}

export function Timeline(props: TimelineProps): ReactNode {
  const {
    items = NO_ITEMS,
    orientation = "vertical",
    feed = false,
    busy,
    loop = true,
    children,
    controller,
    label,
    ref: hostRef,
    ...rest
  } = props;
  const listRef = useRef<HTMLElement | null>(null);
  const mergedRef = useMemo(
    () => (hostRef ? mergeRefs(listRef, hostRef) : listRef),
    [hostRef],
  );
  const rovingRef = useRef<RovingFocus | undefined>(undefined);
  const controllerApi = useMemo<TimelineController>(
    () => ({
      focus: (target) => {
        const rootEl = listRef.current;
        if (!rootEl) return;
        const rows = [...rootEl.querySelectorAll<HTMLElement>(`${ITEM_SELECTOR}, li`)];
        const index =
          target === undefined
            ? rows.findIndex((el) => el.getAttribute("tabindex") === "0")
            : typeof target === "number"
              ? target
              : rows.findIndex((el) => el.dataset["value"] === target);
        const row = rows[index];
        if (!row) return;
        const roving = rovingRef.current;
        if (roving) {
          roving.focus(index);
          return;
        }
        row.setAttribute("tabindex", "-1");
        row.focus();
      },
    }),
    [],
  );
  useControllerAttach(controller, controllerApi);

  const compound = children !== undefined;
  const feedRef = useRef(feed);
  feedRef.current = feed;
  const positionsRef = useRef<TimelinePositions | undefined>(undefined);
  // The tab stop and the event marks are written onto the page, not rendered:
  // a view that rendered them would undo the engine's patch on its next commit.
  useEffect(() => {
    const el = listRef.current;
    if (!compound || el === null) {
      return undefined;
    }
    const positions = createTimelinePositions(el, { feed: () => feedRef.current });
    const roving = createRovingFocus(el, {
      itemSelector: ITEM_SELECTOR,
      orientation,
      loop,
      itemTargetOnly: true,
      pageKeys: feed,
    });
    positionsRef.current = positions;
    rovingRef.current = roving;
    return () => {
      positionsRef.current = undefined;
      rovingRef.current = undefined;
      roving.destroy();
      positions.destroy();
    };
  }, [compound, orientation, loop, feed]);
  useEffect(() => {
    positionsRef.current?.refresh();
    rovingRef.current?.refresh();
  });

  const surface = useMemo<TimelineSurface>(() => ({ orientation, feed }), [orientation, feed]);

  const handle = usePrimitive(timelinePrimitive, {
    items,
    orientation,
    label: label ?? "Timeline",
  });

  if (children !== undefined) {
    const channel = hostChannelProps(rest as unknown as Record<string, unknown>);
    const rootAriaLabel = (rest as Record<string, unknown>)["aria-label"] as string | undefined;
    return createElement(
      TimelineCompoundContext.Provider,
      { value: surface },
      createElement(
        // A feed is a div: `role="feed"` on an `<ol>` is a role the element does
        // not allow, and its articles are not list items either.
        feed ? "div" : "ol",
        {
          "data-slot": "timeline",
          "data-part": "timeline",
          "data-orientation": orientation,
          ...(feed ? { role: "feed" } : {}),
          ...(busy !== undefined ? { "aria-busy": busy ? "true" : "false" } : {}),
          ...channel,
          ...(rootAriaLabel ?? label ? { "aria-label": rootAriaLabel ?? label } : {}),
          ref: mergedRef,
        },
        children,
      ),
    );
  }

  return usePart(
    handle,
    "root",
    {
      ...(feed ? { role: "feed" } : {}),
      ...(busy !== undefined ? { "aria-busy": busy ? "true" : "false" } : {}),
      ...hostChannelProps(props as unknown as Record<string, unknown>),
      ref: mergedRef,
      children: items.map((item, index) =>
        createElement(TimelineRow, {
          key: item.id,
          handle: handle as unknown as HeadlessHandle<PrimitiveOptions, unknown, unknown>,
          item,
          index,
        }),
      ),
    },
    props.render,
  );
}

export interface TimelineController {
  /** Focuses an event by its position or its value, or the one holding the tab stop. */
  focus(target?: number | string): void;
}
/** Creates an imperative controller for a `Timeline`. */
export function createTimelineController(): Controller<TimelineController> {
  return createController<TimelineController>();
}

/**
 * Whether the part is in the page, so an event never names or describes itself
 * with an id that resolves to nothing.
 */
function useRegisteredPart(part: TimelinePartName): TimelineItemSurface | null {
  const item = useContext(TimelineItemContext);
  const register = item?.register;
  useEffect(() => register?.(part), [register, part]);
  return item;
}

export function TimelineItem({
  value,
  status,
  children,
  ...rest
}: ComponentPropsWithoutRef<"li"> & {
  readonly value?: string | undefined;
  readonly status?: TimelineStatus | undefined;
}): ReactNode {
  const surface = useContext(TimelineCompoundContext);
  const seed = useId().replace(/[^a-zA-Z0-9_-]/gu, "");
  const [present, setPresent] = useState<readonly TimelinePartName[]>([]);
  const register = useCallback((part: TimelinePartName) => {
    setPresent((parts) => (parts.includes(part) ? parts : [...parts, part]));
    return () => {
      setPresent((parts) => parts.filter((entry) => entry !== part));
    };
  }, []);
  const idOf = useCallback((part: TimelinePartName) => `ui-timeline-${seed}-${part}`, [seed]);
  const itemSurface = useMemo<TimelineItemSurface>(
    () => ({ status, orientation: surface?.orientation ?? "vertical", idOf, register }),
    [status, surface?.orientation, idOf, register],
  );
  const describedBy = DESCRIBING_PARTS.filter((part) => present.includes(part))
    .map(idOf)
    .join(" ");
  const itemProps = {
    ...(value !== undefined ? { "data-value": value } : {}),
    ...(status !== undefined ? { "data-status": status } : {}),
    ...rest,
  };
  if (!surface) {
    return TimelineParts.TimelineItemPart({ ...itemProps, children });
  }
  return createElement(
    TimelineItemContext.Provider,
    { value: itemSurface },
    createElement(
      surface.feed ? "div" : "li",
      {
        "data-slot": "timeline-item",
        "data-part": "item",
        ...(surface.feed ? { role: "article" } : {}),
        ...(status === "current" ? { "aria-current": "step" } : {}),
        ...(present.includes("title") ? { "aria-labelledby": idOf("title") } : {}),
        ...(describedBy === "" ? {} : { "aria-describedby": describedBy }),
        ...insideItemProps(itemSurface),
        ...itemProps,
      },
      children,
    ),
  );
}
export function TimelineConnector(props: ComponentPropsWithoutRef<"div">): ReactNode {
  const item = useContext(TimelineItemContext);
  if (useContext(TimelineCompoundContext)) {
    return createElement("div", {
      "data-slot": "timeline-connector",
      "data-part": "connector",
      "aria-hidden": "true",
      ...insideItemProps(item),
      ...props,
    });
  }
  return TimelineParts.TimelineConnectorPart(props);
}
export function TimelineTitle(props: ComponentPropsWithoutRef<"div">): ReactNode {
  const item = useRegisteredPart("title");
  if (useContext(TimelineCompoundContext)) {
    return createElement("div", {
      "data-slot": "timeline-title",
      "data-part": "title",
      ...(item === null ? {} : { id: item.idOf("title") }),
      ...insideItemProps(item),
      ...props,
    });
  }
  return TimelineParts.TimelineTitlePart(props);
}
export function TimelineStatus(props: ComponentPropsWithoutRef<"div">): ReactNode {
  const item = useContext(TimelineItemContext);
  if (useContext(TimelineCompoundContext)) {
    return createElement("div", {
      "data-slot": "timeline-status",
      "data-part": "status",
      ...insideItemProps(item),
      ...props,
    });
  }
  return TimelineParts.TimelineStatusPart(props);
}
export function TimelineTime(props: ComponentPropsWithoutRef<"time">): ReactNode {
  const item = useRegisteredPart("time");
  if (useContext(TimelineCompoundContext)) {
    return createElement("time", {
      "data-slot": "timeline-time",
      "data-part": "time",
      ...(item === null ? {} : { id: item.idOf("time") }),
      ...insideItemProps(item),
      ...props,
    });
  }
  return TimelineParts.TimelineTimePart(props);
}
export function TimelineDescription(props: ComponentPropsWithoutRef<"div">): ReactNode {
  const item = useRegisteredPart("description");
  if (useContext(TimelineCompoundContext)) {
    return createElement("div", {
      "data-slot": "timeline-description",
      "data-part": "description",
      ...(item === null ? {} : { id: item.idOf("description") }),
      ...insideItemProps(item),
      ...props,
    });
  }
  return TimelineParts.TimelineDescriptionPart(props);
}
export function TimelineMarker(props: ComponentPropsWithoutRef<"div">): ReactNode {
  const item = useContext(TimelineItemContext);
  return createElement("div", {
    "data-slot": "timeline-marker",
    "data-part": "icon",
    "aria-hidden": "true",
    ...insideItemProps(item),
    ...props,
  });
}

// The compatibility names for this entry.
export * from "./compat/timeline";
