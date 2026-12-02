// A breadcrumb: the trail from the root to where the user is.
//
// The primitive derives the visible entries (its truncation maths and gap
// marker) and reports them on the root state; this wrapper maps them with
// `<For>` and asks for each entry's role by position. The text of a crumb is the
// wrapper's child, because a slot carries attributes and not content.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { For } from "solid-js";
import type { JSX } from "solid-js";
import { breadcrumbPrimitive } from "@bevelo/core";
import type { BreadcrumbEntry, BreadcrumbItem, PrimitiveOptions } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { hostProps } from "./headless-props";

const BREADCRUMB_OWNED = ["items", "maxItems", "separator", "label", "onNavigate"] as const;

/** The props `Breadcrumb` takes. */
export interface BreadcrumbProps {
  items?: readonly BreadcrumbItem[];
  /** The most entries to show before the middle is replaced by a gap. */
  maxItems?: number;
  /** What sits between two entries; decorative. */
  separator?: string;
  /** The nav's accessible name. */
  label?: string;
  /** Reports a followed link, with the event so the host can route it. */
  onNavigate?: (item: BreadcrumbItem, event: Event) => void;
  class?: string;
  style?: string | JSX.CSSProperties;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}

type PartHandle = HeadlessHandle<PrimitiveOptions, unknown, unknown>;

/**
 * One entry of the trail.
 *
 * Called from `<For>`, so each entry's parts belong to that entry's own scope; a
 * repeated part is addressed by its position in the rendered trail.
 */
function breadcrumbEntry(
  handle: PartHandle,
  entry: BreadcrumbEntry,
  position: number,
  lastIndex: number,
  separator: () => string,
): JSX.Element {
  const gap = entry.kind === "gap";
  const label = entry.kind === "item" ? entry.item.label : undefined;
  const href = entry.kind === "item" ? entry.item.href : undefined;
  const current = entry.kind === "item" && entry.index === lastIndex;
  // One part, three roles: `page` for where the user is, `text` for a crumb with
  // no destination, `link` for the rest. The primitive's `when` decides whether
  // the addressed entry is that role at all.
  const contentName = gap ? "text" : current ? "page" : href === undefined ? "text" : "link";
  const content = usePart(handle, contentName, () => ({ children: label }), undefined, {
    index: position,
  });
  const separatorPart = usePart(
    handle,
    "separator",
    () => ({
      get children() {
        return separator();
      },
    }),
    undefined,
    { index: position },
  );
  const item = usePart(handle, "item", () => ({ children: [content, separatorPart] }), undefined, {
    index: position,
  });
  const ellipsis = usePart(handle, "ellipsis", () => ({ children: "\u2026" }), undefined, {
    index: position,
  });
  return gap ? ellipsis : item;
}

/**
 * A breadcrumb as a labelled navigation landmark: a `<nav>` holding an `<ol>`,
 * one `<li>` per entry, each with its own separator.
 */
export function Breadcrumb(props: BreadcrumbProps): JSX.Element {
  const handle = usePrimitive(breadcrumbPrimitive, () => ({
    ...(props.items === undefined ? {} : { items: props.items }),
    ...(props.maxItems === undefined ? {} : { maxItems: props.maxItems }),
    ...(props.separator === undefined ? {} : { separator: props.separator }),
    ...(props.label === undefined ? {} : { label: props.label }),
    ...(props.onNavigate === undefined
      ? {}
      : {
          onNavigate: (item: BreadcrumbItem, event: unknown) =>
            props.onNavigate?.(item, event as Event),
        }),
  }));
  const state = (): Record<string, unknown> => handle.state();
  const entries = (): readonly BreadcrumbEntry[] =>
    (state()["entries"] as readonly BreadcrumbEntry[] | undefined) ?? [];
  const lastIndex = (): number => (state()["lastIndex"] as number | undefined) ?? -1;
  const separator = (): string => (state()["separator"] as string | undefined) ?? "/";
  // Created once, outside the part's props accessor: a fresh <For> on every read
  // would replace the list's nodes on each state change.
  const trail = (
    <For each={entries()}>
      {(entry, position) =>
        breadcrumbEntry(
          handle as unknown as PartHandle,
          entry,
          position(),
          lastIndex(),
          separator,
        )
      }
    </For>
  );
  const list = usePart(handle as never, "list", () => ({ children: trail }));
  return usePart(handle as never, "root", () => ({
    ...hostProps(props as unknown as Record<string, unknown>, BREADCRUMB_OWNED),
    children: list,
  }));
}
