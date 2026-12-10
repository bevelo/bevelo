// The shared types and prop utilities of the primitive layer.
//
// The headless runtime in ./headless creates the instance, renders the parts and
// owns composition. This file holds what that runtime and its hosts share: the
// state snapshot shape, the render-prop types, the element renderer the escape
// hatch uses, and the mergeProps/mergeRefs utilities a host uses to combine its
// props with the kit's.
//
// @stable — follows semver.

import { cloneElement, createElement, isValidElement, useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import type {
  ComponentPropsWithRef,
  CSSProperties,
  ElementType,
  ReactElement,
  ReactNode,
  Ref,
} from "react";

export interface PrimitiveState {
  /** data-state, the machine's name for the current state. */
  readonly state: string | undefined;
  readonly disabled: boolean;
  /** The button-style pending state (data-pending / data-state="pending"). */
  readonly pending: boolean;
  readonly busy: boolean;
  readonly open: boolean;
  readonly pressed: boolean | "mixed";
  readonly checked: boolean | "mixed";
  readonly selected: boolean;
  readonly expanded: boolean;
  /** A field's current value (aria-valuenow prefers the typed value attribute). */
  readonly value: string | undefined;
  /** Any further data-* flag or value, camelCased. */
  readonly [key: string]: unknown;
}

/**
 * What a render function receives as its first argument: the props to spread on
 * its own element.
 *
 * It is deliberately open (unknown values, a ref): the tag is the host's
 * choice, so the adapter cannot name the element's prop types. A host that wants
 * the typing of a particular element writes the tag in the render function and
 * spreads this; PartProps<Tag, State> is the closed version for a component that
 * knows its tag.
 */
export interface PartElementProps<_State = PrimitiveState> {
  // Deliberately open: a render function spreads these on a tag the kit does not
  // know, so the values are the element's own props and checking them against one
  // tag's types here would refuse the tag the host chose. The ref is in this bag
  // too (it is written at runtime): a typed ref would not be assignable to every
  // tag's own ref type.
  [key: string]: unknown;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  children?: ReactNode;
}

/**
 * The props one part accepts: the element's own, plus the two channels a host
 * uses to replace the part's content or its element.
 *
 * Separate from PartElementProps because a function child is a kit idea, not an
 * element attribute: a function spread on an <a> would be a React warning.
 */
export type PartHostBaseProps<State = PrimitiveState> = {
  className?: string | undefined;
  style?: CSSProperties | undefined;
  children?: ReactNode | ((state: State) => ReactNode);
  render?: RenderProp<PartElementProps<State>, State> | undefined;
};

export type PartHostProps<State = PrimitiveState> = PartHostBaseProps<State> & Record<string, unknown>;

/** The props a component built on the primitive layer inherits. */
export type PartProps<Tag extends ElementType = "div", State = PrimitiveState> = Omit<
  ComponentPropsWithRef<Tag>,
  "children" | "ref"
> & {
  children?: ReactNode | ((state: State) => ReactNode);
  render?: RenderProp<PartElementProps<State>, State>;
  ref?: ComponentPropsWithRef<Tag>["ref"];
};

/** An element or function that replaces a part's element. */

export type RenderProp<TProps = PartElementProps, TState = PrimitiveState> =
  | ReactElement<unknown>
  | ((props: TProps, state: TState) => ReactNode);

/**
 * A render value transported across a boundary whose exact part state is opaque.
 * `never` is the bottom type here: every concrete render function is assignable
 * to it, while the single invocation boundary in renderElement re-establishes
 * the concrete state the adapter already carries at runtime.
 */
export type OpaqueRenderProp = RenderProp<PartElementProps<never>, never>;

function resolveLazy<T>(value: T): T {
  let current = value;
  let lazy = current as { $$typeof?: symbol; _payload?: unknown; _init?: (payload: unknown) => T } | undefined;
  while (lazy?.$$typeof === Symbol.for("react.lazy") && typeof lazy._init === "function") {
    current = lazy._init(lazy._payload);
    lazy = current as typeof lazy;
  }
  return current;
}

export function renderElement<State = PrimitiveState>(
  tag: string,
  partProps: PartHostProps<State>,
  render?: OpaqueRenderProp | undefined,
  state?: State,
): ReactNode {
  if (typeof render === "function") {
    // The host's element receives the props to spread; a function child is the
    // default view's business, not the render function's. TypeScript has no
    // existential type for "the state this opaque render was written for";
    // this is the adapter's single invocation boundary for that limitation.
    return (render as (props: PartElementProps<State>, state: State) => ReactNode)(
      partProps as PartElementProps<State>,
      state as State,
    );
  }
  const props = partProps as Record<string, unknown>;
  const { children, render: _ignored, style, ...rest } = props;
  const content =
    typeof children === "function"
      ? (children as (value: State) => ReactNode)(state as State)
      : (children as ReactNode);
  const element = resolveLazy(render);
  if (element !== undefined && isValidElement(element)) {
    const resolvedProps = {
      ...(style === undefined ? rest : { ...rest, style }),
      ...(content === undefined ? {} : { children: content }),
    };
    const merged = mergeProps(resolvedProps, element.props as Record<string, unknown>);
    return cloneElement(element, merged);
  }
  // A string style never reaches here: usePart removes it and writes the declaration on the
  // node, because React's CSS parser drops custom properties. An object style is the host's
  // own and React handles it.
  return createElement(tag, style === undefined ? rest : { ...rest, style }, content);
}

// ---------------------------------------------------------------------------
// mergeProps / mergeRefs
// ---------------------------------------------------------------------------

const EVENT_PROP = /^on[A-Z]/u;

function isEventProp(name: string, value: unknown): boolean {
  return EVENT_PROP.test(name) && typeof value === "function";
}

function mergeStyle(
  previous: unknown,
  next: unknown,
): Record<string, unknown> | string | undefined {
  if (typeof previous === "string" || typeof next === "string") {
    return next as string | undefined;
  }
  if (previous === undefined || previous === null) {
    return next as Record<string, unknown> | undefined;
  }
  if (next === undefined || next === null) {
    return previous as Record<string, unknown>;
  }
  return { ...(previous as Record<string, unknown>), ...(next as Record<string, unknown>) };
}

/** The keys any member of a union declares. */
type KeysOfUnion<Union> = Union extends unknown ? keyof Union : never;

/**
 * What mergeProps returns: the sources' props joined with later-wins per key.
 * Not an intersection - a key both sides set would become never - so each key
 * takes the winning source's type, with an index signature for host extras.
 */
export type MergedProps<Sources extends readonly unknown[]> = Sources extends readonly [
  infer First,
  ...infer Rest,
]
  ? Rest extends readonly []
  ? WidenFunctions<NonNullable<First>>
  : Omit<NonNullable<First>, Extract<KeysOfUnion<Rest[number]>, string>> &
  MergedProps<Rest>
  : Record<string, unknown>;

/**
 * Merged handlers accept whatever the element passes: the merged value forwards
 * to both sources, so one side's precise signature would be a guess.
 */
type WidenFunctions<Props> = {
  [K in keyof Props]: Props[K] extends (...args: never[]) => unknown
  ? (...args: unknown[]) => unknown
  : Props[K];
};

/**
 * Merges prop objects the way a kit component wants them merged.
 *
 * Later wins, with four exceptions that make composition work instead of
 * silently dropping one side: className joins; style merges per property; ref
 * chains through mergeRefs; and an onX handler wraps, earlier (kit) first, later
 * (host) second, same arguments. undefined in a later source does not clobber an
 * earlier value, so a host that leaves a prop out gets the kit's default.
 */
export function mergeProps<const Sources extends readonly (object | null | undefined)[]>(
  ...sources: Sources
): MergedProps<Sources> {
  const merged: Record<string, unknown> = {};
  const refs: unknown[] = [];

  for (const source of sources) {
    if (source === null || source === undefined) {
      continue;
    }
    for (const name in source) {
      const value = (source as Record<string, unknown>)[name];
      if (value === undefined) {
        continue;
      }
      if (name === "ref") {
        refs.push(value);
        continue;
      }
      if ((name === "className" || name === "class") && typeof value === "string") {
        const previous = merged[name];
        merged[name] =
          typeof previous === "string" && previous !== "" ? previous + " " + value : value;
        continue;
      }
      if (name === "style") {
        merged[name] = mergeStyle(merged[name], value);
        continue;
      }
      const previous = merged[name];
      if (isEventProp(name, value) && isEventProp(name, previous)) {
        const first = previous as (...args: unknown[]) => unknown;
        const second = value as (...args: unknown[]) => unknown;
        merged[name] = (...args: unknown[]) => {
          first(...args);
          return second(...args);
        };
        continue;
      }
      merged[name] = value;
    }
  }

  if (refs.length === 1) {
    merged["ref"] = refs[0];
  } else if (refs.length > 1) {
    merged["ref"] = mergeRefs(...(refs as Ref<unknown>[]));
  }
  return merged as MergedProps<Sources>;
}

/**
 * One callback ref for several.
 *
 * Container refs, kit refs and host refs all want the same node; a merge keeps
 * them all fed instead of the last one winning. Both callback refs and
 * { current } boxes are accepted.
 */
export function mergeRefs<T>(
  ...refs: readonly (Ref<T> | null | undefined)[]
): (value: T | null) => void {
  return (value) => {
    for (const ref of refs) {
      if (ref === null || ref === undefined) {
        continue;
      }
      if (typeof ref === "function") {
        ref(value);
        continue;
      }
      (ref as { current: T | null }).current = value;
    }
  };
}

const subscribeNothing = (): (() => void) => () => {};
const getClientSnapshot = (): boolean => true;
const getServerSnapshot = (): boolean => false;

/**
 * Whether this render may own DOM.
 *
 * True on a client render, false during React's server render and during the
 * pass React hydrates with the server snapshot. That is React's own answer, so
 * it stays correct when a DOM global exists for a reason other than a browser
 * (a jsdom prerender, a test) — the case `typeof document` gets wrong.
 */
export function useIsClient(): boolean {
  return useSyncExternalStore(subscribeNothing, getClientSnapshot, getServerSnapshot);
}

/** Layout effect on the client, effect on the server (where neither runs). */
export const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;
