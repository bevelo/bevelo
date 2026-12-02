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
import { createContext, createElement, Fragment, useContext, useMemo, useRef } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactNode, Ref } from "react";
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
  /** Wraps keyboard navigation across timeline items. */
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
const TimelineCompoundContext = createContext<boolean>(false);

export function Timeline(props: TimelineProps): ReactNode {
  const {
    items = NO_ITEMS,
    orientation = "vertical",
    feed = false,
    busy,
    loop: _loop,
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
  const controllerApi = useMemo<TimelineController>(
    () => ({
      focus: (target) => {
        const rootEl = listRef.current;
        if (!rootEl) return;
        const rows = [...rootEl.querySelectorAll<HTMLElement>('[data-slot="timeline-item"], li')];
        const row =
          typeof target === "number"
            ? rows[target]
            : rows.find((el) => el.dataset["value"] === target);
        if (row) {
          row.setAttribute("tabindex", "-1");
          row.focus();
        }
      },
    }),
    [],
  );
  useControllerAttach(controller, controllerApi);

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
      { value: true },
      createElement(
        "ol",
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
    handle as never,
    "root",
    {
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
    props.render as never,
  );
}

export interface TimelineController {
  focus(target: number | string): void;
}
/** Creates an imperative controller for a `Timeline`. */
export function createTimelineController(): Controller<TimelineController> {
  return createController<TimelineController>();
}

export function TimelineItem({
  value,
  status,
  ...rest
}: ComponentPropsWithoutRef<"li"> & {
  readonly value?: string | undefined;
  readonly status?: TimelineStatus | undefined;
}): ReactNode {
  const compound = useContext(TimelineCompoundContext);
  const itemProps = {
    ...(value !== undefined ? { "data-value": value } : {}),
    ...(status !== undefined ? { "data-status": status } : {}),
    ...rest,
  };
  if (compound) {
    return createElement("li", { "data-slot": "timeline-item", "data-part": "item", ...itemProps });
  }
  return TimelineParts.TimelineItem(itemProps as never);
}
export function TimelineConnector(props: ComponentPropsWithoutRef<"div">): ReactNode {
  if (useContext(TimelineCompoundContext)) {
    return createElement("div", { "data-slot": "timeline-connector", "data-part": "connector", "aria-hidden": "true", ...props });
  }
  return TimelineParts.TimelineConnector(props as never);
}
export function TimelineTitle(props: ComponentPropsWithoutRef<"div">): ReactNode {
  if (useContext(TimelineCompoundContext)) {
    return createElement("div", { "data-slot": "timeline-title", "data-part": "title", ...props });
  }
  return TimelineParts.TimelineTitle(props as never);
}
export function TimelineStatus(props: ComponentPropsWithoutRef<"div">): ReactNode {
  if (useContext(TimelineCompoundContext)) {
    return createElement("div", { "data-slot": "timeline-status", "data-part": "status", ...props });
  }
  return TimelineParts.TimelineStatus(props as never);
}
export function TimelineTime(props: ComponentPropsWithoutRef<"time">): ReactNode {
  if (useContext(TimelineCompoundContext)) {
    return createElement("time", { "data-slot": "timeline-time", "data-part": "time", ...props });
  }
  return TimelineParts.TimelineTime(props as never);
}
export function TimelineDescription(props: ComponentPropsWithoutRef<"div">): ReactNode {
  if (useContext(TimelineCompoundContext)) {
    return createElement("div", { "data-slot": "timeline-description", "data-part": "description", ...props });
  }
  return TimelineParts.TimelineDescription(props as never);
}
export function TimelineMarker(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { "data-part": "icon", ...props });
}

export {
  TimelineIcon,
} from "./timeline-parts";
export type { TimelineRootProps } from "./timeline-parts";
