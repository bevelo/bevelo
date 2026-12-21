// Shared helpers for the compound components: overlay controllers, panel
// labelling, registered surfaces and small DOM and class-name utilities.
//
// Internal: not exported from any public subpath.

import {
  Fragment,
  createContext,
  createElement,
  isValidElement,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CSSProperties, DOMAttributes, ReactElement, ReactNode, Ref } from "react";
import { flushSync } from "react-dom";
import { shallowEqualRecord } from "@bevelo/runtime/equal";
import { listen } from "@bevelo/runtime/events";
import { notifyListeners } from "@bevelo/runtime/store";
import type { HeadlessHandle } from "./headless";
import type { PrimitiveState } from "./primitive";
import type { RegisterEntry } from "./compound-registry";
import { comboboxFuzzySegments, comboboxMatchSegments } from "@bevelo/core";
import type { ChangeSource, PositionAnchor, ToggleGroupItem } from "@bevelo/core";

/**
 * Reports an open change once its render has settled: the host callback runs
 * after React has committed the new open state, so a listener that reads the
 * DOM sees the state it was given.
 */
export function useOpenChangeComplete(
  open: boolean | undefined,
  callback: ((open: boolean) => void) | undefined,
): void {
  const previous = useRef<boolean | undefined>(open);
  const latest = useRef(callback);
  latest.current = callback;
  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = open;
    if (open === undefined || last === undefined || last === open || callback === undefined) {
      return undefined;
    }
    const settled = open;
    const timer = setTimeout(() => latest.current?.(settled), 0);
    return () => clearTimeout(timer);
  }, [open, callback]);
}

/** Options passed when opening an imperative overlay controller. */
export interface OverlayOpenOptions<TPayload = unknown> {
  readonly payload?: TPayload | undefined;
  readonly anchor?: PositionAnchor | null | undefined;
  /** Closes the overlay when aborted, and resolves the open promise. An already aborted signal opens nothing. */
  readonly signal?: AbortSignal | undefined;
}

/** Resolution returned by `controller.open(...)` when the overlay closes. */
export interface OverlayResult<TReturn = unknown> {
  readonly reason: string;
  /** How the user closed it: "keyboard", "mouse", "touch", or "programmatic" with no event. */
  readonly source: ChangeSource;
  readonly returnValue?: TReturn | undefined;
}

/** Why a trigger asked: its press or its shortcut, and the event behind it. */
export interface OverlayPressDetails {
  readonly reason: string;
  readonly event?: Event | undefined;
}

/** What an overlay root hands its controller. */
export interface OverlayControllerHandlers<TPayload = unknown, TReturn = unknown> {
  open: (options?: OverlayOpenOptions<TPayload>) => void;
  close: (returnValue?: TReturn, reason?: string) => void;
  toggle: (options?: OverlayOpenOptions<TPayload>, details?: OverlayPressDetails) => void;
  /** A pointer entered or left a trigger connected through the controller. */
  hover?: ((event: PointerEvent, trigger: HTMLElement, options: OverlayOpenOptions<TPayload>) => void) | undefined;
}

/** Snapshot stored on an overlay controller for detached triggers and panels. */
export interface OverlayControllerState<TPayload = unknown> {
  readonly open: boolean;
  readonly payload: TPayload | undefined;
  readonly anchor: PositionAnchor | null;
}

/** Controller handle for openable compound overlays. */
export interface OverlayController<TPayload = unknown, TReturn = unknown> {
  open(options?: OverlayOpenOptions<TPayload>): Promise<OverlayResult<TReturn>>;
  close(returnValue?: TReturn, reason?: string): void;
  toggle(options?: OverlayOpenOptions<TPayload>): void;
  /** @internal A trigger connected through the controller was pressed. */
  _press(options: OverlayOpenOptions<TPayload> | undefined, details: OverlayPressDetails): void;
  /** @internal The pointer entered or left a trigger connected through the controller. */
  _hover(event: PointerEvent, trigger: HTMLElement, options: OverlayOpenOptions<TPayload>): void;
  /** @internal */
  _attach(handlers: OverlayControllerHandlers<TPayload, TReturn>): () => void;
  /** @internal */
  _getState(): OverlayControllerState<TPayload>;
  /** @internal */
  _setState(next: OverlayControllerState<TPayload>): void;
  /** @internal */
  _subscribe(fn: () => void): () => void;
  /** @internal */
  _resolve(reason: string, returnValue?: TReturn, source?: ChangeSource): void;
}

/** Creates an imperative controller for a compound Dialog, Popover, Tooltip, Drawer, or AlertDialog. */
export function createOverlayController<TPayload = unknown, TReturn = unknown>(): OverlayController<
  TPayload,
  TReturn
> {
  let api: OverlayControllerHandlers<TPayload, TReturn> | null = null;
  let pending: {
    action: "open" | "close";
    options?: OverlayOpenOptions<TPayload> | undefined;
    returnValue?: TReturn | undefined;
    reason?: string | undefined;
  } | null = null;
  let pendingResolve: ((result: OverlayResult<TReturn>) => void) | null = null;
  // Removes the abort listener of the open that is still pending.
  let pendingAbort: (() => void) | null = null;
  let state: OverlayControllerState<TPayload> = {
    open: false,
    payload: undefined,
    anchor: null,
  };
  const listeners = new Set<() => void>();

  const resolvePending = (
    reason: string,
    returnValue?: TReturn,
    source: ChangeSource = "programmatic",
  ) => {
    const fn = pendingResolve;
    if (!fn) return;
    pendingResolve = null;
    const detach = pendingAbort;
    pendingAbort = null;
    detach?.();
    fn(returnValue === undefined ? { reason, source } : { reason, source, returnValue });
  };

  const close = (returnValue?: TReturn, reason = "imperative") => {
    if (api) api.close(returnValue, reason);
    else {
      pending = { action: "close", returnValue, reason };
      resolvePending(reason, returnValue);
    }
  };

  return {
    open(options) {
      const signal = options?.signal;
      if (signal?.aborted) {
        // Opens nothing: the caller's signal was already aborted when it asked.
        return Promise.resolve({ reason: "imperative", source: "programmatic" } as OverlayResult<TReturn>);
      }
      resolvePending("replaced");
      const anchor = options?.anchor ?? state.anchor;
      state = {
        open: true,
        payload: options && "payload" in options ? options.payload : state.payload,
        anchor,
      };
      notifyListeners(listeners);
      const promise = new Promise<OverlayResult<TReturn>>((resolve) => {
        pendingResolve = resolve;
      });
      if (signal !== undefined) {
        pendingAbort = listen(signal, "abort", () => close(undefined, "imperative"), { once: true });
      }
      if (api) api.open(options);
      else pending = { action: "open", options };
      return promise;
    },
    close,
    toggle(options) {
      if (api) api.toggle(options);
    },
    _press(options, details) {
      if (api) api.toggle(options, details);
    },
    _hover(event, trigger, options) {
      api?.hover?.(event, trigger, options);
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
      notifyListeners(listeners);
    },
    _subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    _resolve(reason, returnValue, source) {
      resolvePending(reason, returnValue, source);
    },
  };
}

/**
 * Applies a controller's open or close. Inside a DOM event React commits it
 * with the event's other updates, after the handler has run. Outside one, such
 * as a timer or a promise callback, it commits before the call returns, so the
 * panel and its layer are in the page for whatever the caller does next.
 */
export function commitControllerChange(change: () => void): void {
  if (typeof window !== "undefined" && window.event === undefined) flushSync(change);
  else change();
}

/** SSR-safe narrowing of a DOM value to `HTMLElement | null`. */
export function asHTMLElement(value: unknown): HTMLElement | null {
  return typeof HTMLElement !== "undefined" && value instanceof HTMLElement ? value : null;
}

/** Assigns a value to either a callback ref or a mutable ref object. */
export function assignRef<T>(ref: Ref<T> | undefined, value: T | null): void {
  if (ref === null || ref === undefined) return;
  if (typeof ref === "function") {
    ref(value);
    return;
  }
  (ref as { current: T | null }).current = value;
}

/** Returns the single non-Fragment React element in `children`, unwrapping 1-item arrays. */
export function singleElementChild(
  children: ReactNode,
): ReactElement<Record<string, unknown>> | undefined {
  if (Array.isArray(children)) {
    return children.length === 1 ? singleElementChild(children[0] as ReactNode) : undefined;
  }
  return isValidElement(children) && children.type !== Fragment
    ? (children as ReactElement<Record<string, unknown>>)
    : undefined;
}

/** Default closed/idle PrimitiveState snapshot with optional field overrides. */
export function idlePartState(overrides?: Partial<PrimitiveState>): PrimitiveState {
  return {
    state: "closed",
    disabled: false,
    pending: false,
    busy: false,
    open: false,
    pressed: false,
    checked: false,
    selected: false,
    expanded: false,
    value: undefined,
    ...overrides,
  };
}

/** Returns a non-null compound context value or throws a `<part>` inside `<root>` error. */
export function requireScope<T>(value: T | null, part: string, root: string): T {
  if (value === null) {
    throw new Error(`<${part}> must be rendered inside <${root}>.`);
  }
  return value;
}

/** Returns a shallow copy of `source` omitting keys whose value is `undefined`. */
export function definedProps(source: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key in source) {
    if (!Object.hasOwn(source, key)) continue;
    const value = source[key];
    if (value !== undefined) out[key] = value;
  }
  return out;
}

/** Normalizes host props (`data-*` booleans to `""`/omitted, `aria-*` booleans to `"true"`/`"false"`). */
export function hostElementProps(props: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const name in props) {
    if (!Object.hasOwn(props, name)) continue;
    const value = props[name];
    if (value === undefined) continue;
    if (name.startsWith("data-")) {
      if (value === false) continue;
      out[name] = value === true ? "" : value;
      continue;
    }
    if (name.startsWith("aria-")) {
      out[name] = value === true ? "true" : value === false ? "false" : value;
      continue;
    }
    out[name] = value;
  }
  return out;
}

/** Renders a decorative icon `<span>` with optional RTL `data-mirror` flag. */
export function renderMirrorIcon(
  mirror: boolean | undefined,
  props: Record<string, unknown>,
  extra: Record<string, unknown>,
): ReactNode {
  return createElement("span", {
    ...extra,
    "aria-hidden": "true",
    ...(mirror ? { "data-mirror": "" } : {}),
    ...props,
  });
}

/** Watches `pointermove` across the corridor between `from` and `to`, calling `onLeave` once outside. */
export function watchPointerBridge(
  from: Element,
  to: Element,
  clientX: number,
  clientY: number,
  inside: (a: DOMRect, b: DOMRect) => (x: number, y: number) => boolean,
  onLeave: (event: PointerEvent) => void,
): (() => void) | undefined {
  if (!to.isConnected || !Number.isFinite(clientX)) return undefined;
  const check = inside(from.getBoundingClientRect(), to.getBoundingClientRect());
  if (!check(clientX, clientY)) return undefined;
  return listen(to.ownerDocument, "pointermove", (move) => {
    if (!check(move.clientX, move.clientY)) onLeave(move);
  });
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

/**
 * What a part component is, for the walks below.
 *
 * `decoration` is a part whose content is an icon, a check or a shortcut hint:
 * `nodeText` skips it, so an SVG `<title>` or an emoji never reaches the item's
 * label, and from there its typeahead, its search or the text a value shows.
 * `icon` is the decoration a trigger can show beside the chosen value. `row` is
 * a component declaring one row, which a field reads before its list is in the
 * page.
 */
const DECORATION = Symbol.for("bevelo.decoration");
const ITEM_ICON = Symbol.for("bevelo.itemIcon");
const LIST_ITEM = Symbol.for("bevelo.listItem");

function mark<Part>(part: Part, ...keys: readonly symbol[]): Part {
  for (const key of keys) (part as Record<symbol, unknown>)[key] = true;
  return part;
}

function marked(type: unknown, key: symbol): boolean {
  return (
    (typeof type === "function" || (typeof type === "object" && type !== null)) &&
    (type as Record<symbol, unknown>)[key] === true
  );
}

declare const process: { readonly env: { readonly NODE_ENV?: string } };

/** Whether this is a development build; checks `NODE_ENV !== "production"`. */
export function isDevelopment(): boolean {
  try {
    return process.env.NODE_ENV !== "production";
  } catch {
    return false;
  }
}

/** Marks a part component as decoration. Returns it, so it can wrap a declaration. */
export function asDecoration<Part>(part: Part): Part {
  return mark(part, DECORATION);
}

/** Marks a part component as an item's icon, which is decoration too. */
export function asItemIcon<Part>(part: Part): Part {
  return mark(part, DECORATION, ITEM_ICON);
}

/** Marks a component as one row of a list. */
export function asListItem<Part>(part: Part): Part {
  return mark(part, LIST_ITEM);
}

/** Whether this element type declares one row of a list. */
export function isListItem(type: unknown): boolean {
  return marked(type, LIST_ITEM);
}

/** What an item put in its icon part, if it placed one anywhere in its content. */
export function iconNode(node: ReactNode): ReactNode {
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = iconNode(child as ReactNode);
      if (hit !== undefined) return hit;
    }
    return undefined;
  }
  if (!isValidElement(node)) return undefined;
  const kids = (node.props as Record<string, unknown>)["children"] as ReactNode;
  return marked(node.type, ITEM_ICON) ? (kids ?? null) : iconNode(kids);
}

/** Whether any item among these children placed an icon part. */
export function hasItemIcon(node: ReactNode): boolean {
  return iconNode(node) !== undefined;
}

/** Flattens a ReactNode tree to its plain text label, optionally skipping matched elements. */
export function nodeText(
  node: ReactNode,
  skip?: (element: ReactElement) => boolean,
): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number" || typeof node === "bigint") {
    return String(node);
  }
  if (Array.isArray(node)) {
    let out = "";
    for (const child of node) out += nodeText(child as ReactNode, skip);
    return out;
  }
  if (isValidElement(node)) {
    if (skip?.(node) || marked(node.type, DECORATION)) return "";
    return nodeText((node.props as Record<string, unknown>)["children"] as ReactNode, skip);
  }
  return "";
}

/** Extracts data-* and aria-* attributes from a props bag. */
export function pickDOMAttrs(props: Record<string, unknown> | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!props) return out;
  for (const key in props) {
    if (!Object.hasOwn(props, key)) continue;
    const value = props[key];
    if (value !== undefined && (key.startsWith("data-") || key.startsWith("aria-"))) {
      out[key] = value;
    }
  }
  return out;
}

/** The DOM event handlers a panel element accepts from its host. */
export type PanelEventHandlers = Pick<
  DOMAttributes<HTMLElement>,
  Exclude<keyof DOMAttributes<HTMLElement>, "children" | "dangerouslySetInnerHTML">
>;

/**
 * The event handlers a panel element takes from its host: every `on*` function
 * the host wrote. A panel composes these with the handlers it writes itself, so
 * a host's `onKeyDown` on the panel runs alongside the panel's own.
 */
export function pickPanelHandlers(props: Record<string, unknown> | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!props) return out;
  for (const key in props) {
    if (!Object.hasOwn(props, key) || !key.startsWith("on")) continue;
    const value = props[key];
    if (typeof value === "function") {
      out[key] = value;
    }
  }
  return out;
}

const PLACEMENT_KEYS = [
  "placement",
  "offset",
  "side",
  "align",
  "alignOffset",
  "padding",
  "boundary",
  "arrowPadding",
] as const;

/**
 * The positioning props a popup surface takes, read from a root and then its
 * content part: a value the content sets wins, and an unset one is left out.
 */
export function pickPlacement(...sources: readonly (object | undefined)[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const source of sources) {
    if (source === undefined) continue;
    for (const key of PLACEMENT_KEYS) {
      const value = (source as Record<string, unknown>)[key];
      if (value !== undefined) out[key] = value;
    }
  }
  return out;
}

/** Combines optional CSS class names. */
export function joinClassNames(...parts: ReadonlyArray<string | undefined | false | null>): string | undefined {
  const kept = parts.filter((p): p is string => typeof p === "string" && p.length > 0);
  return kept.length > 0 ? kept.join(" ") : undefined;
}

/** Object option descriptor shared across `items` props and list data builders. */
export type ListDataOptionObject = {
  readonly value: string;
  readonly label?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly group?: string | undefined;
  readonly type?: string | undefined;
  readonly [key: string]: unknown;
};

/** Option descriptor shared across `items` props and list data builders. */
export type ListDataOption = string | ListDataOptionObject;

/** Item descriptor shared across `items` props and list data builders. */
export type ListDataItem =
  | ListDataOption
  | { readonly type: "separator" }
  | {
      readonly type: "group";
      readonly label?: string | undefined;
      readonly items: readonly ListDataOption[];
    };

/** A run of an item's label, marked when the query matched it. */
export type MatchSegment = { readonly text: string; readonly match: boolean };

/**
 * Splits `text` into matched and unmatched runs for `query` highlighting, the
 * way the list filters: case and accents folded, contiguous by default and each
 * letter in order when the list ranks fuzzily.
 */
export function buildMatchSegments(text: string, query: string, fuzzy = false): readonly MatchSegment[] {
  return fuzzy ? comboboxFuzzySegments(text, query) : comboboxMatchSegments(text, query);
}

/** An item's label with each matched run in `<mark>`, for the list item text parts. */
export function markSegments(segments: readonly MatchSegment[]): ReactNode[] {
  return segments.map((segment, index) =>
    segment.match ? createElement("mark", { key: index }, segment.text) : segment.text,
  );
}

/**
 * What an item text part marks and shows: its own string content, else its
 * item's label. A node child is the host's own markup and is shown untouched.
 */
export function itemTextToMark(children: unknown, label: string | undefined): string | undefined {
  return typeof children === "string" ? children : children === undefined ? label : undefined;
}

export interface ToggleGroupScope {
  readonly handle: HeadlessHandle<Record<string, unknown>, unknown, unknown>;
  readonly indexByValue: ReadonlyMap<string, number>;
  readonly register: RegisterEntry<ToggleGroupItem>;
}

/** A grouped toggle's item, read from its props the same way by the group's walk and by the toggle. */
export function toggleGroupEntry(props: Readonly<Record<string, unknown>>, value: string): ToggleGroupItem {
  const label =
    typeof props["aria-label"] === "string"
      ? props["aria-label"]
      : typeof props["label"] === "string"
        ? props["label"]
        : nodeText(props["children"] as ReactNode) || value;
  return { value, label, ...(props["disabled"] === true ? { disabled: true } : {}) };
}

export const ToggleGroupScopeContext = /* @__PURE__ */ createContext<ToggleGroupScope | null>(null);

/** The ids a panel's title and description parts render with. */
export interface PanelLabelIds {
  /**
   * The title's id. `undefined` until the first commit, when the panel is
   * assumed titled; `null` once mounted with no title.
   */
  readonly title: string | null | undefined;
  readonly description: string | null | undefined;
}

/** What a panel publishes so its title and description parts can name it. */
export interface PanelLabelling {
  readonly ids: PanelLabelIds;
  readonly register: (kind: "title" | "description", id: string) => () => void;
  /** Turns a part that has not registered into `null`: the panel has none. */
  readonly settle: () => void;
  /** Back to unsettled, for a panel whose content left the page. */
  readonly reset: () => void;
}

const UNSETTLED_LABELS: PanelLabelIds = { title: undefined, description: undefined };

/**
 * Tracks the title and description a panel renders, at any depth below it.
 *
 * The parts register from a layout effect, which runs before the owner's, so
 * the owner's mount effect turns a missing part into `null` in the same commit.
 * A server render and the first client render while hydrating see `undefined` for both.
 *
 * A panel whose content mounts only while it is open passes `settleOnMount:
 * false` and settles from inside its content instead (`usePanelLabelsSettled`),
 * so each open starts unsettled.
 */
export function usePanelLabelling({ settleOnMount = true }: { readonly settleOnMount?: boolean } = {}): PanelLabelling {
  const [ids, setIds] = useState<PanelLabelIds>(UNSETTLED_LABELS);
  const register = useCallback((kind: "title" | "description", id: string) => {
    setIds((prev) => (prev[kind] === id ? prev : { ...prev, [kind]: id }));
    return () => setIds((prev) => (prev[kind] === id ? { ...prev, [kind]: null } : prev));
  }, []);
  const settle = useCallback(() => {
    setIds((prev) =>
      prev.title !== undefined && prev.description !== undefined
        ? prev
        : { title: prev.title ?? null, description: prev.description ?? null },
    );
  }, []);
  const reset = useCallback(() => setIds(UNSETTLED_LABELS), []);
  useLayoutEffect(() => {
    if (settleOnMount) settle();
  }, [settleOnMount, settle]);
  return useMemo(() => ({ ids, register, settle, reset }), [ids, register, settle, reset]);
}

/**
 * Settles a panel's labels once the content it renders has mounted, and
 * unsettles them when it leaves. Call it after the title and description in
 * the content, so their registrations run first.
 */
export function usePanelLabelsSettled(labelling: PanelLabelling): void {
  const { settle, reset } = labelling;
  useLayoutEffect(() => {
    settle();
    return reset;
  }, [settle, reset]);
}

/** Registers a title or description id with the panel above it, if any. */
export function usePanelLabel(
  labelling: PanelLabelling | null | undefined,
  kind: "title" | "description",
  id: string | undefined,
): void {
  const register = labelling?.register;
  useLayoutEffect(() => {
    if (register === undefined || id === undefined) return undefined;
    return register(kind, id);
  }, [register, kind, id]);
}

/** The aria-labelledby / aria-describedby a panel carries for its registered parts. */
export function panelLabelAttrs(ids: PanelLabelIds): Record<string, string> {
  return {
    ...(typeof ids.title === "string" ? { "aria-labelledby": ids.title } : {}),
    ...(typeof ids.description === "string" ? { "aria-describedby": ids.description } : {}),
  };
}

/** Whether a node holds a React element anywhere in its arrays. */
function holdsElement(node: unknown): boolean {
  if (Array.isArray(node)) return node.some(holdsElement);
  return isValidElement(node);
}

/** What a root with both a parts shape and a whole-component shape decides. */
export interface CompoundShape {
  /** True when the children are parts; false when they are the panel's content. */
  readonly compound: boolean;
  /** Called by each part from a layout effect; returns its unregister. */
  readonly register: () => () => void;
}

/**
 * Decides whether a root's children are its parts or the whole component's content.
 *
 * Before the first commit the children's shape decides: a React element among
 * them means parts. From then on the parts decide: each one registers from a
 * layout effect, so a part wrapped in the host's own component counts, and
 * element children that register nothing become the panel's content.
 */
export function useCompoundShape(children: unknown): CompoundShape {
  const parts = useRef(0);
  const [registered, setRegistered] = useState<boolean | undefined>(undefined);
  const register = useCallback(() => {
    parts.current += 1;
    return () => {
      parts.current -= 1;
    };
  }, []);
  useLayoutEffect(() => {
    const next = parts.current > 0;
    setRegistered((prev) => (prev === next ? prev : next));
  });
  return { compound: registered ?? holdsElement(children), register };
}

/** Registers a part with its dual-shape root, if any. */
export function useCompoundPart(register: (() => () => void) | undefined): void {
  useLayoutEffect(() => register?.(), [register]);
}

/** The className, style and data-/aria- attributes a marker part hands its owner. */
export interface SurfaceProps {
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
  readonly attrs: Record<string, unknown>;
}

/** Reads a part's className, style and DOM attributes out of its props. */
export function surfaceProps(props: object): SurfaceProps {
  const p = props as Record<string, unknown>;
  return {
    ...(typeof p["className"] === "string" ? { className: p["className"] } : {}),
    ...(p["style"] && typeof p["style"] === "object" ? { style: p["style"] as CSSProperties } : {}),
    attrs: pickDOMAttrs(p),
  };
}

function sameSurfaceProps(a: SurfaceProps | undefined, b: SurfaceProps | undefined): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  return a.className === b.className && shallowEqualRecord(a.style, b.style) && shallowEqualRecord(a.attrs, b.attrs);
}

/**
 * Holds the surface props a marker part (a backdrop, say) registers with its owner.
 *
 * The part registers from a layout effect, so its className reaches the owner
 * before the first paint of a client render, and with hydration after a server one.
 */
export function useRegisteredSurface(): readonly [
  SurfaceProps | undefined,
  (next: SurfaceProps | undefined) => void,
] {
  const [surface, setSurface] = useState<SurfaceProps | undefined>(undefined);
  const update = useCallback((next: SurfaceProps | undefined) => {
    setSurface((prev) => (sameSurfaceProps(prev, next) ? prev : next));
  }, []);
  return [surface, update] as const;
}

/** Registers a marker part's surface props with its owner while it is mounted. */
export function useSurfaceRegistration(
  update: ((next: SurfaceProps | undefined) => void) | undefined,
  props: object,
): void {
  const next = surfaceProps(props);
  useLayoutEffect(() => {
    update?.(next);
  });
  useLayoutEffect(() => {
    if (update === undefined) return undefined;
    return () => update(undefined);
  }, [update]);
}
