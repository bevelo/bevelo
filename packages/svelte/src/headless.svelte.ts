// The Svelte headless runtime: the mirror of Vue's `headless.ts`, in runes.
//
// A primitive instance is renderer-free; this module owns the three things a
// Svelte adapter needs from it:
//
// - `usePrimitive` creates the instance, keeps its options current as props
//   change (including resending `undefined` when a previously supplied prop is
//   removed), injects `idSeed`, and exposes a reactive `revision`.
// - `partProps` turns one part into spreadable element props: attributes as
//   they are, listeners as Svelte's lowercase event props, host props merged
//   with host-first listener chaining (host `preventDefault()` vetoes kit).
// - `bindPartAction` connects mounted DOM elements to Core's `bindPart` (`slot.bind`,
//   `slot.live`, and `agent.ts` registration).
//
// @internal — the adapters are the public surface.
// @experimental — the strict adapter surface follows the primitives; it becomes @stable when they do.

import { getContext, onDestroy, setContext, untrack } from "svelte";
import { createSubscriber } from "svelte/reactivity";
import { bindPart, layerRoot, unwatched } from "@bevelo/core";
import type {
  BoundPartHandle,
  PartAddress,
  PrimitiveFactory,
  PrimitiveInput,
  PrimitiveOptions,
  PrimitivePart,
} from "@bevelo/core";

const PORTAL_TARGET_KEY = Symbol("bevelo.svelte.portal-target");
let nextSeed = 0;

/** Provide a custom portal target container for descendant Svelte overlays. */
export function setPortalTarget(target: () => HTMLElement | undefined): void {
  setContext(PORTAL_TARGET_KEY, target);
}

/** Read the nearest ancestor portal target, if provided during component init. */
export function getPortalTarget(): (() => HTMLElement | undefined) | undefined {
  try {
    return getContext<(() => HTMLElement | undefined) | undefined>(PORTAL_TARGET_KEY);
  } catch {
    return undefined;
  }
}

export interface PrimitiveHandle<Api = unknown> {
  readonly instance: {
    update(options: PrimitiveInput<never>): void;
    subscribe(notify: () => void): () => void;
    subscribeLive(notify: () => void): () => void;
    subscribePart(name: string, notify: () => void, address?: number | PartAddress): () => void;
    keep(): void;
    release(): void;
    dispose(): void;
    get(): unknown;
    part(name: string, address?: number | PartAddress): PrimitivePart | undefined;
  };
  readonly api: Api;
  /** Reactive revision: read it in derived state or a template to track the machine. */
  readonly revision: number;
  /** The root part's state, or the machine state when there is no root. */
  readonly state: unknown;
  part(name: string, address?: number | PartAddress): PrimitivePart | undefined;
}

/** Creates the instance and keeps it fed. The options source re-runs in an
 * effect, so any `$props` it reads stay live; an `undefined` value is absence
 * and never overrides a default, while a previously seen option that disappears
 * is resent as `undefined`. */
export function usePrimitive<Options extends PrimitiveOptions, State, Api>(
  primitive: PrimitiveFactory<Options, State, Api>,
  options: () => PrimitiveInput<Options>,
  explicitIdSeed?: string,
): PrimitiveHandle<Api> {
  const sanitizedExplicit = explicitIdSeed?.replace(/[^a-zA-Z0-9_-]/gu, "");
  const idSeed =
    sanitizedExplicit !== undefined && sanitizedExplicit !== ""
      ? sanitizedExplicit
      : `sv${(nextSeed += 1)}`;
  const seedsIds = primitive.optionNames.includes("idSeed");

  const initial: Record<string, unknown> = {};
  const seen = new Set<string>();
  for (const [key, value] of Object.entries(options() as Record<string, unknown>)) {
    if (value !== undefined) {
      seen.add(key);
      initial[key] = value;
    }
  }
  if (seedsIds && initial["idSeed"] === undefined) {
    initial["idSeed"] = idSeed;
  }
  const instance = unwatched(() =>
    primitive(initial as never),
  ) as unknown as PrimitiveHandle<Api>["instance"];

  let revision = $state(0);
  const unsubscribe = instance.subscribe(() => {
    untrack(() => {
      revision += 1;
    });
  });

  const partSubscribers = new Map<string, () => void>();

  const trackPart = (name: string, address?: number | PartAddress): void => {
    const key =
      typeof address === "number"
        ? `${name}:${address}:`
        : `${name}:${address?.index ?? ""}:${address?.scope ?? ""}`;
    let subscribe = partSubscribers.get(key);
    if (subscribe === undefined) {
      subscribe = createSubscriber((update) =>
        instance.subscribePart(name, () => update(), address),
      );
      partSubscribers.set(key, subscribe);
    }
    subscribe();
  };

  if (typeof document !== "undefined") {
    instance.keep();
  }

  $effect(() => {
    const given = options() as Record<string, unknown>;
    const payload: Record<string, unknown> = {};
    for (const key of Object.keys(given)) {
      const value = given[key];
      if (value !== undefined) {
        seen.add(key);
        payload[key] = value;
      }
    }
    for (const key of seen) {
      if (!(key in payload)) {
        payload[key] = undefined;
      }
    }
    if (seedsIds && payload["idSeed"] === undefined) {
      payload["idSeed"] = idSeed;
    }
    instance.update(payload as never);
  });

  onDestroy(() => {
    unsubscribe();
    partSubscribers.clear();
    instance.release();
    instance.dispose();
  });

  return {
    instance,
    api: (instance as unknown as { api: Api }).api,
    get revision() {
      return revision;
    },
    get state() {
      revision;
      return instance.part("root")?.state ?? instance.get();
    },
    part(name, address) {
      trackPart(name, address);
      return instance.part(name, address);
    },
  };
}

/**
 * Splits a component's remaining props into the primitive's options and the
 * attributes for its root element. An event option also arrives under Svelte's
 * lowercase spelling (`onchange` for `onChange`); the schema spelling wins when
 * a host passes both. Older event names pass through as options, and the kernel
 * folds them onto their canonical name.
 */
export function splitOptions<Options extends PrimitiveOptions>(
  primitive: PrimitiveFactory<Options, unknown, unknown>,
  props: Record<string, unknown>,
): { readonly options: PrimitiveInput<Options>; readonly attrs: Record<string, unknown> } {
  const { names, lowercase } = optionIndex(primitive);
  const options: Record<string, unknown> = {};
  const attrs: Record<string, unknown> = {};
  for (const key of Object.keys(props)) {
    const value = props[key];
    if (names.has(key)) {
      options[key] = value;
      continue;
    }
    const event = lowercase.get(key);
    if (event === undefined) {
      attrs[key] = value;
    } else if (value !== undefined && props[event] === undefined) {
      options[event] = value;
    }
  }
  return { options: options as PrimitiveInput<Options>, attrs };
}

interface OptionIndex {
  readonly names: ReadonlySet<string>;
  /** Svelte's lowercase event spelling -> the schema's event option. */
  readonly lowercase: ReadonlyMap<string, string>;
}

const optionIndexes = new WeakMap<object, OptionIndex>();

function optionIndex(primitive: { readonly optionNames: readonly string[] }): OptionIndex {
  let index = optionIndexes.get(primitive);
  if (index === undefined) {
    const lowercase = new Map<string, string>();
    for (const name of primitive.optionNames) {
      if (name.startsWith("on") && name !== name.toLowerCase()) {
        lowercase.set(name.toLowerCase(), name);
      }
    }
    index = { names: new Set(primitive.optionNames), lowercase };
    optionIndexes.set(primitive, index);
  }
  return index;
}

/** Svelte's event prop for one of the kernel's lowercase event names. */
function eventProp(name: string): string {
  return "on" + name;
}

/**
 * One part as spreadable element props. Attributes pass as they are (dropping
 * `undefined` and `false`; `true` collapses to the empty string). Listeners
 * become Svelte event props; host listeners run first so `preventDefault()`
 * cleanly vetoes kit handlers.
 */
export function partProps(
  part: PrimitivePart | undefined,
  host: Record<string, unknown> = {},
): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  if (part !== undefined) {
    for (const [key, value] of Object.entries(part.attrs)) {
      if (value === undefined || value === false) continue;
      props[key] = value === true ? "" : value;
    }
    for (const [event, listener] of Object.entries(part.on)) {
      if (typeof listener === "function") {
        props[eventProp(event)] = listener;
      }
    }
  }
  for (const [key, value] of Object.entries(host)) {
    if (value === undefined) continue;
    if (key === "class" && props["class"] !== undefined) {
      props["class"] = String(props["class"]) + " " + String(value);
      continue;
    }
    const existing = props[key];
    if (key.startsWith("on") && typeof value === "function" && typeof existing === "function") {
      const kit = existing as (event: Event) => void;
      const hostListener = value as (event: Event) => void;
      props[key] = (event: Event) => {
        const prevented = (): boolean =>
          (event as { defaultPrevented?: boolean } | undefined)?.defaultPrevented === true;
        const wasPrevented = prevented();
        hostListener(event);
        if (!wasPrevented && prevented()) {
          return;
        }
        kit(event);
      };
      continue;
    }
    props[key] = value;
  }
  return props;
}

/** Svelte action attaching Core's `bindPart` (`slot.bind`, `slot.live`, `agent`). */
export function bindPartAction(
  node: HTMLElement,
  params: {
    readonly handle: PrimitiveHandle<unknown>;
    readonly name: string;
    readonly address?: PartAddress | undefined;
    readonly revision?: number | undefined;
  },
): {
  update(next: {
    readonly handle: PrimitiveHandle<unknown>;
    readonly name: string;
    readonly address?: PartAddress | undefined;
    readonly revision?: number | undefined;
  }): void;
  destroy(): void;
} {
  let current = params;
  let bound: BoundPartHandle = bindPart(
    current.handle.instance as never,
    current.name,
    node,
    current.address,
    { attaches: "all" },
  );
  return {
    update(next) {
      if (next.handle !== current.handle || next.name !== current.name) {
        bound.dispose();
        current = next;
        bound = bindPart(
          current.handle.instance as never,
          current.name,
          node,
          current.address,
          { attaches: "all" },
        );
      } else {
        current = next;
        bound.sync(next.address);
      }
    },
    destroy() {
      bound.dispose();
    },
  };
}

/** The portal as a Svelte action, honoring ancestor `setPortalTarget` if set. */
export function portal(node: HTMLElement, explicit?: HTMLElement): { destroy(): void } {
  const fromContext = getPortalTarget()?.();
  const target = explicit ?? fromContext ?? layerRoot(node.ownerDocument ?? document);
  target.append(node);
  return {
    destroy() {
      node.remove();
    },
  };
}
