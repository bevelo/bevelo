import { createContext, Fragment, isValidElement } from "react";
import type { CSSProperties, ReactElement, ReactNode } from "react";
import type { HeadlessHandle } from "../headless";

/** Options passed when opening an imperative overlay controller. */
export interface OverlayOpenOptions<TPayload = unknown> {
  readonly payload?: TPayload | undefined;
  readonly anchor?: Element | null | undefined;
}

/** Resolution returned by `controller.open(...)` when the overlay closes. */
export interface OverlayResult<TReturn = unknown> {
  readonly reason: string;
  readonly returnValue?: TReturn | undefined;
}

/** Snapshot stored on an overlay controller for detached triggers and panels. */
export interface OverlayControllerState<TPayload = unknown> {
  readonly open: boolean;
  readonly payload: TPayload | undefined;
  readonly anchor: HTMLElement | null;
}

/** Controller handle for openable compound overlays. */
export interface OverlayController<TPayload = unknown, TReturn = unknown> {
  open(options?: OverlayOpenOptions<TPayload>): Promise<OverlayResult<TReturn>>;
  close(returnValue?: TReturn, reason?: string): void;
  toggle(options?: OverlayOpenOptions<TPayload>): void;
  /** @internal */
  _attach(handlers: {
    open: (options?: OverlayOpenOptions<TPayload>) => void;
    close: (returnValue?: TReturn, reason?: string) => void;
    toggle: (options?: OverlayOpenOptions<TPayload>) => void;
  }): () => void;
  /** @internal */
  _getState(): OverlayControllerState<TPayload>;
  /** @internal */
  _setState(next: OverlayControllerState<TPayload>): void;
  /** @internal */
  _subscribe(fn: () => void): () => void;
  /** @internal */
  _resolve(reason: string, returnValue?: TReturn): void;
}

/** Creates an imperative controller for a compound Dialog, Popover, Tooltip, Drawer, or AlertDialog. */
export function createOverlayController<TPayload = unknown, TReturn = unknown>(): OverlayController<
  TPayload,
  TReturn
> {
  let api: {
    open: (options?: OverlayOpenOptions<TPayload>) => void;
    close: (returnValue?: TReturn, reason?: string) => void;
    toggle: (options?: OverlayOpenOptions<TPayload>) => void;
  } | null = null;
  let pending: {
    action: "open" | "close";
    options?: OverlayOpenOptions<TPayload> | undefined;
    returnValue?: TReturn | undefined;
    reason?: string | undefined;
  } | null = null;
  let pendingResolve: ((result: OverlayResult<TReturn>) => void) | null = null;
  let state: OverlayControllerState<TPayload> = {
    open: false,
    payload: undefined,
    anchor: null,
  };
  const listeners = new Set<() => void>();

  const notify = () => {
    for (const fn of listeners) fn();
  };

  const resolvePending = (reason: string, returnValue?: TReturn) => {
    const fn = pendingResolve;
    if (!fn) return;
    pendingResolve = null;
    fn(returnValue === undefined ? { reason } : { reason, returnValue });
  };

  return {
    open(options) {
      resolvePending("replaced");
      const nextAnchor = asHTMLElement(options?.anchor);
      const anchor = nextAnchor ?? state.anchor;
      state = {
        open: true,
        payload: options && "payload" in options ? options.payload : state.payload,
        anchor,
      };
      notify();
      const promise = new Promise<OverlayResult<TReturn>>((resolve) => {
        pendingResolve = resolve;
      });
      if (api) api.open(options);
      else pending = { action: "open", options };
      return promise;
    },
    close(returnValue, reason = "imperative") {
      if (api) api.close(returnValue, reason);
      else {
        pending = { action: "close", returnValue, reason };
        resolvePending(reason, returnValue);
      }
    },
    toggle(options) {
      if (api) api.toggle(options);
    },
    _attach(next) {
      api = next;
      if (pending?.action === "open") next.open(pending.options);
      else if (pending?.action === "close") next.close(pending.returnValue, pending.reason);
      pending = null;
      return () => {
        if (api === next) api = null;
      };
    },
    _getState() {
      return state;
    },
    _setState(next) {
      if (
        state.open === next.open &&
        Object.is(state.payload, next.payload) &&
        state.anchor === next.anchor
      ) {
        return;
      }
      state = next;
      notify();
    },
    _subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    _resolve(reason, returnValue) {
      resolvePending(reason, returnValue);
    },
  };
}

/** SSR-safe narrowing of a DOM value to `HTMLElement | null`. */
export function asHTMLElement(value: unknown): HTMLElement | null {
  return typeof HTMLElement !== "undefined" && value instanceof HTMLElement ? value : null;
}

/** True when a single React child is an SVG or icon element rather than an interactive trigger element. */
export function isIconOnlyChild(node: ReactElement<Record<string, unknown>>): boolean {
  if (node.type === "svg") return true;
  if (node.props["aria-hidden"] === true || node.props["aria-hidden"] === "true") return true;
  const typeObj = node.type as
    | {
        displayName?: string;
        name?: string;
        render?: { displayName?: string; name?: string };
        type?: { displayName?: string; name?: string };
      }
    | string;
  if (typeof typeObj === "string") {
    return typeObj !== "button" && typeObj !== "a";
  }
  const label =
    typeObj?.displayName ??
    typeObj?.name ??
    typeObj?.render?.displayName ??
    typeObj?.render?.name ??
    typeObj?.type?.displayName ??
    typeObj?.type?.name ??
    "";
  if (label.endsWith("Icon")) {
    return true;
  }
  // Minified or forwardRef icon components (e.g. Lucide icons) carry no children or interactive props.
  const p = node.props;
  if (
    p["children"] === undefined &&
    p["label"] === undefined &&
    p["onClick"] === undefined &&
    p["href"] === undefined &&
    p["role"] === undefined &&
    p["tabIndex"] === undefined
  ) {
    return true;
  }
  return false;
}

/** Flattens a ReactNode tree to its plain text label. */
export function nodeText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number" || typeof node === "bigint") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map((child) => nodeText(child as ReactNode)).join("");
  }
  if (isValidElement(node)) {
    return nodeText((node.props as Record<string, unknown>)["children"] as ReactNode);
  }
  return "";
}

/** Extracts data-* and aria-* attributes from a props bag. */
export function pickDOMAttrs(props: Record<string, unknown> | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!props) return out;
  for (const [key, value] of Object.entries(props)) {
    if (value !== undefined && (key.startsWith("data-") || key.startsWith("aria-"))) {
      out[key] = value;
    }
  }
  return out;
}

/** Combines optional CSS class names. */
export function joinClassNames(...parts: ReadonlyArray<string | undefined | false | null>): string | undefined {
  const kept = parts.filter((p): p is string => typeof p === "string" && p.length > 0);
  return kept.length > 0 ? kept.join(" ") : undefined;
}

/** Collects matching direct/fragment-wrapped elements of `type`. */
export function collectParts(
  node: ReactNode,
  type: unknown,
  out: ReactElement<Record<string, unknown>>[] = [],
): ReactElement<Record<string, unknown>>[] {
  if (node === null || node === undefined || typeof node === "boolean") return out;
  if (Array.isArray(node)) {
    for (const child of node) collectParts(child as ReactNode, type, out);
    return out;
  }
  if (!isValidElement(node)) return out;
  const el = node as ReactElement<Record<string, unknown>>;
  if (el.type === type) {
    out.push(el);
  } else if (el.type === Fragment) {
    collectParts(el.props["children"] as ReactNode, type, out);
  }
  return out;
}

/** Item descriptor shared across `items` props and list data builders. */
export type ListDataItem =
  | string
  | {
      readonly value: string;
      readonly label?: string | undefined;
      readonly disabled?: boolean | undefined;
      readonly group?: string | undefined;
      readonly type?: string | undefined;
      readonly [key: string]: unknown;
    }
  | { readonly type: "separator" }
  | {
      readonly type: "group";
      readonly label?: string | undefined;
      readonly items: readonly (
        | string
        | {
            readonly value: string;
            readonly label?: string | undefined;
            readonly disabled?: boolean | undefined;
            readonly group?: string | undefined;
            readonly [key: string]: unknown;
          }
      )[];
    };

/** Flattens structured `ListDataItem[]` (strings, groups, separators) into flat options. */
export function flattenListData(
  items: readonly ListDataItem[] | undefined,
): { value: string; label: string; disabled?: boolean; group?: string }[] {
  if (!items) return [];
  const out: { value: string; label: string; disabled?: boolean; group?: string }[] = [];
  const pushItem = (
    entry:
      | string
      | {
          readonly value: string;
          readonly label?: string | undefined;
          readonly disabled?: boolean | undefined;
          readonly group?: string | undefined;
        },
    fallbackGroup?: string,
  ) => {
    if (typeof entry === "string") {
      out.push({
        value: entry,
        label: entry,
        ...(fallbackGroup === undefined ? {} : { group: fallbackGroup }),
      });
      return;
    }
    const group = entry.group ?? fallbackGroup;
    out.push({
      value: entry.value,
      label: typeof entry.label === "string" ? entry.label : entry.value,
      ...(entry.disabled === true ? { disabled: true } : {}),
      ...(group === undefined ? {} : { group }),
    });
  };
  for (const entry of items) {
    if (typeof entry !== "string" && entry.type === "separator") continue;
    if (typeof entry !== "string" && entry.type === "group" && "items" in entry && Array.isArray(entry.items)) {
      const group = typeof entry.label === "string" ? entry.label : undefined;
      for (const child of entry.items) {
        pushItem(child, group);
      }
      continue;
    }
    pushItem(entry as Exclude<ListDataItem, { readonly type: "separator" } | { readonly type: "group" }>);
  }
  return out;
}

/** Splits `text` into matched and unmatched segments for `query` highlighting. */
export function buildMatchSegments(
  text: string,
  query: string,
): readonly { readonly text: string; readonly match: boolean }[] {
  const q = query.trim();
  if (!q) return [{ text, match: false }];
  const lower = text.toLowerCase();
  const qLower = q.toLowerCase();
  const idx = lower.indexOf(qLower);
  if (idx === -1) return [{ text, match: false }];
  const segments: { readonly text: string; readonly match: boolean }[] = [];
  if (idx > 0) segments.push({ text: text.slice(0, idx), match: false });
  segments.push({ text: text.slice(idx, idx + q.length), match: true });
  if (idx + q.length < text.length) segments.push({ text: text.slice(idx + q.length), match: false });
  return segments;
}

export interface ToggleGroupScope {
  readonly handle: HeadlessHandle<Record<string, unknown>, unknown, unknown>;
  readonly indexByValue: ReadonlyMap<string, number>;
}

export const ToggleGroupScopeContext = createContext<ToggleGroupScope | null>(null);

/** Reads optional style/className/DOM attribute props from a part element. */
export function partSurfaceProps(el: ReactElement<Record<string, unknown>> | undefined): {
  className?: string;
  style?: CSSProperties;
  attrs: Record<string, unknown>;
} {
  if (!el) return { attrs: {} };
  const p = el.props;
  return {
    ...(typeof p["className"] === "string" ? { className: p["className"] } : {}),
    ...(p["style"] && typeof p["style"] === "object" ? { style: p["style"] as CSSProperties } : {}),
    attrs: pickDOMAttrs(p),
  };
}
