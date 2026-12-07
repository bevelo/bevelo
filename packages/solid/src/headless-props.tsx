// Shared internal helpers for Solid adapters and composition surfaces.
//
// `hostProps` copies the host's element props while leaving out wrapper-owned
// names; `hostDataProps` picks class, style, data-* and aria-* attributes;
// `requireScope` enforces composition context boundaries; `assignRef`,
// `withState`, `liveState` and `renderUntrackedChildren` remove repeated
// ref/render-prop boilerplate across wrappers.
//
// Internal: not exported from any public subpath.
import { untrack, useContext } from "solid-js";
import type { Accessor, Context, JSX } from "solid-js";
export { descriptionNodes } from "./description-content";

/**
 * The host's element props, minus the names the wrapper owns.
 *
 * `children` is skipped before it is read: it is a getter that creates the
 * host's child components, and reading it while building the attribute map
 * would create them again.
 */
export function hostProps(
  props: Record<string, unknown>,
  owned: readonly string[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(props)) {
    if (key === "children" || key === "render" || owned.includes(key)) {
      continue;
    }
    const value = props[key];
    if (value === undefined) {
      continue;
    }
    out[key] = value;
  }
  return out;
}

/** The host's own element props: `class`, `style`, `data-*`, `aria-*`, plus optional extra keys. */
export function hostDataProps(
  props: Record<string, unknown>,
  extraKeys?: readonly string[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (props["class"] !== undefined) out["class"] = props["class"];
  if (props["style"] !== undefined) out["style"] = props["style"];
  if (extraKeys !== undefined) {
    for (const key of extraKeys) {
      if (props[key] !== undefined) out[key] = props[key];
    }
  }
  for (const key of Object.keys(props)) {
    if (key.startsWith("data-") || key.startsWith("aria-")) {
      out[key] = props[key];
    }
  }
  return out;
}

const CHANNEL_EXTRA = ["className"] as const;

/** The host's own channels: `class`, `className`, `style`, and `data-*`/`aria-*` attributes. */
export function hostChannels(props: Record<string, unknown>): Record<string, unknown> {
  return hostDataProps(props, CHANNEL_EXTRA);
}

/** Whether a host content prop is present (not `undefined`, `null`, `false`, or `""`). */
export function isPresent(value: unknown): boolean {
  return value !== undefined && value !== null && value !== false && value !== "";
}

/** Sets a ref from either form a host may pass: a callback or a `{ current }` box. */
export function assignRef(ref: unknown, node: HTMLElement | null): void {
  if (typeof ref === "function") {
    (ref as (value: HTMLElement | null) => void)(node);
    return;
  }
  if (ref !== null && typeof ref === "object") {
    (ref as { current?: unknown }).current = node;
  }
}

/** Reads a required composition context or throws an actionable boundary error. */
export function requireScope<T>(
  context: Context<T | undefined>,
  part: string,
  root: string,
  detail = ".",
): T {
  const value = useContext(context);
  if (value === undefined) {
    throw new Error(`<${part}> must be rendered inside <${root}>${detail}`);
  }
  return value;
}

export type StateChildren<State> = JSX.Element | ((state: State) => JSX.Element);

/** Calls a function child tracked, or returns plain JSX children as-is. */
export function withState<State>(
  children: StateChildren<State> | undefined,
  state: State,
): JSX.Element {
  return typeof children === "function"
    ? (children as (state: State) => JSX.Element)(state)
    : children;
}

/** Calls a function child once, untracked, with a live-reading state object. */
export function renderUntrackedChildren<State>(
  children: StateChildren<State> | undefined,
  state: State,
): JSX.Element {
  return typeof children === "function"
    ? untrack(() => (children as (state: State) => JSX.Element)(state))
    : children;
}

/** An object whose fields read the accessor's current value, for a function child to read live. */
export function liveState<State extends object>(read: Accessor<State>): State {
  return new Proxy({} as State, {
    get: (_target, key) => read()[key as keyof State],
    has: (_target, key) => key in read(),
    ownKeys: () => Reflect.ownKeys(read()),
    getOwnPropertyDescriptor: (_target, key) => ({
      enumerable: true,
      configurable: true,
      value: read()[key as keyof State],
    }),
  });
}
