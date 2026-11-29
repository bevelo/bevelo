// A breadcrumb: the trail from the root to where the user is.
//
// The trail is data (`items`, `maxItems`, `separator`) and the primitive owns
// it; this wrapper maps the entries the root state reports and asks for the
// matching part by position. `onNavigate` is the schema's own name; a host that
// needs a router handler writes it there and gets the followed item with its
// event, so it can preventDefault and push its own route.
//
// The text of a crumb is the wrapper's child: a slot carries attributes, not
// content, so the label and the separator's character are placed here.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { createElement, Fragment } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { breadcrumbPrimitive } from "@ui-kit/core";
import type { BreadcrumbEntry, BreadcrumbItem, PrimitiveOptions } from "@ui-kit/core";
import { hostChannelProps } from "./host-channels";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

/** The props `Breadcrumb` takes. */
export type BreadcrumbProps = {
  items?: readonly BreadcrumbItem[] | undefined;
  /** The most entries to show before the middle is replaced by a gap. */
  maxItems?: number | undefined;
  /** What sits between two entries; decorative. */
  separator?: string | undefined;
  /** The nav's accessible name. */
  label?: string | undefined;
  /** Reports a followed link, with the event so the host can route it. */
  onNavigate?: ((item: BreadcrumbItem, event: Event) => void) | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  ref?: Ref<HTMLElement> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
};

/** What the root state reports, as far as the wrapper reads it. */
interface TrailState {
  readonly entries?: readonly BreadcrumbEntry[];
  readonly lastIndex?: number;
  readonly separator?: string;
}

const NO_ITEMS: readonly BreadcrumbItem[] = [];
const DEFAULT_MAX = 4;

interface EntryViewProps {
  readonly handle: HeadlessHandle<PrimitiveOptions, unknown, unknown>;
  readonly entry: BreadcrumbEntry;
  readonly position: number;
  readonly lastIndex: number;
  readonly separator: string;
}

/**
 * One entry of the trail.
 *
 * It is a component of its own so each entry's hooks are its own: the number of
 * entries changes with the data, and a loop of `usePart` calls in the parent
 * would change the parent's hook count with it.
 */
function BreadcrumbEntryView(props: EntryViewProps): ReactNode {
  const { handle, entry, position, lastIndex, separator } = props;
  const gap = entry.kind === "gap";
  const label = entry.kind === "item" ? entry.item.label : undefined;
  const href = entry.kind === "item" ? entry.item.href : undefined;
  const current = entry.kind === "item" && entry.index === lastIndex;
  // One call, three roles: `page` for where the user is, `text` for a crumb with
  // no destination, `link` for the rest. The primitive's `when` decides whether
  // the addressed entry is that role at all.
  const contentName = gap ? "text" : current ? "page" : href === undefined ? "text" : "link";
  const content = usePart(
    handle,
    contentName,
    { children: label },
    undefined,
    { index: position },
  );
  const separatorPart = usePart(
    handle,
    "separator",
    { children: separator },
    undefined,
    { index: position },
  );
  const item = usePart(
    handle,
    "item",
    { children: createElement(Fragment, null, content, separatorPart) },
    undefined,
    { index: position },
  );
  const ellipsis = usePart(
    handle,
    "ellipsis",
    { children: "\u2026" },
    undefined,
    { index: position },
  );
  return gap ? ellipsis : item;
}

/**
 * A breadcrumb as a labelled navigation landmark.
 *
 * The root is the `<nav>`, the list inside it is the `<ol>`, and every entry is
 * an `<li>` carrying its own separator - the same shape the component renders
 * in every other adapter.
 */
export function Breadcrumb(props: BreadcrumbProps): ReactNode {
  const record = props as unknown as Record<string, unknown>;
  const handle = usePrimitive(breadcrumbPrimitive, {
    items: props.items ?? NO_ITEMS,
    maxItems: props.maxItems ?? DEFAULT_MAX,
    separator: props.separator ?? "/",
    label: props.label ?? "Breadcrumb",
    ...(props.onNavigate === undefined
      ? {}
      : {
          onNavigate: (item: BreadcrumbItem, event: unknown) =>
            props.onNavigate?.(item, event as Event),
        }),
  });
  const capture = props.ref;
  const state = handle.state as TrailState;
  const entries = state.entries ?? [];
  const lastIndex = state.lastIndex ?? -1;
  const separator = state.separator ?? "/";
  const list = usePart(handle as never, "list", {
    children: entries.map((entry, position) =>
      createElement(BreadcrumbEntryView, {
        key: entry.kind === "gap" ? "gap" : "item-" + String(entry.index),
        handle: handle as unknown as HeadlessHandle<PrimitiveOptions, unknown, unknown>,
        entry,
        position,
        lastIndex,
        separator,
      }),
    ),
  });
  return usePart(
    handle as never,
    "root",
    {
      ...hostChannelProps(record),
      ref: capture,
      children: list,
    },
    props.render as never,
  );
}
