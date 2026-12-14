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
//   with host-first listener chaining (host `preventDefault()` vetoes kit),
//   and an attachment that connects the element to Core's `bindPart`
//   (`slot.bind`, `slot.live`, and `agent.ts` registration). Every element
//   that spreads a part is bound, the way React's `usePart` and Vue's
//   `renderPart` bind every part they render.
//
// Internal: not exported from any public subpath.

import { getContext, onDestroy, setContext, untrack } from "svelte";
import { createAttachmentKey } from "svelte/attachments";
import { createSubscriber } from "svelte/reactivity";
import { bindPart, layerRoot, unwatched } from "@bevelo/core";
import type {
  BoundPartHandle,
  PartAddress,
  PrimitiveFactory,
  PrimitiveFieldApi,
  PrimitiveInput,
  PrimitiveOptions,
  PrimitivePart,
} from "@bevelo/core";

const PORTAL_TARGET_KEY = Symbol("bevelo.svelte.portal-target");
const FIELD_KEY = Symbol("bevelo.svelte.field");
let nextSeed = 0;

/** Publish a `Field`'s handle to the components inside it, so it names their controls. */
export function setField(handle: PrimitiveHandle<PrimitiveFieldApi>): void {
  setContext(FIELD_KEY, handle);
}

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

/** Creates an optional Svelte context pair (`provide`, `read`). */
export function createContextScope<T>(description: string): readonly [(value: T) => void, () => T | undefined] {
  const key = Symbol(description);
  return [
    (value: T) => setContext(key, value),
    () => getContext<T | undefined>(key),
  ];
}

/** Creates a required Svelte context pair (`provide`, `require`) with a clear error when misplaced. */
export function createRequiredScope<T>(
  description: string,
  missing: (part: string) => string,
): readonly [(value: T) => void, (part?: string) => T] {
  const key = Symbol(description);
  return [
    (value: T) => setContext(key, value),
    (part = "") => {
      const value = getContext<T | undefined>(key);
      if (value === undefined) throw new Error(missing(part));
      return value;
    },
  ];
}

/** A reactive version counter: `track()` registers a read, `bump()` invalidates it. */
export function createTracker(): { track(): void; bump(): void } {
  let version = $state(0);
  return {
    track: () => void version,
    bump: () => {
      version = untrack(() => version) + 1;
    },
  };
}

/** Calls a host handler a part chains after its own. */
export function chain(handler: unknown, event: Event): void {
  if (typeof handler === "function") (handler as (event: Event) => void)(event);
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
  /** The `Field` this component renders inside, which names its controls. */
  readonly field?: PrimitiveHandle<PrimitiveFieldApi> | undefined;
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
    const key = JSON.stringify(
      typeof address === "number"
        ? [name, address, null, null]
        : [name, address?.index ?? null, address?.id ?? null, address?.scope ?? null],
    );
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

  const handle: PrimitiveHandle<Api> = {
    instance,
    api: (instance as unknown as { api: Api }).api,
    field: getContext<PrimitiveHandle<PrimitiveFieldApi> | undefined>(FIELD_KEY),
    get revision() {
      return revision;
    },
    get state() {
      revision;
      return instance.part("root")?.state ?? instance.get();
    },
    part(name, address) {
      trackPart(name, address);
      const part = instance.part(name, address);
      if (part !== undefined) {
        partBindings.set(part, { handle, name, address: normalizeAddress(address) });
      }
      return part;
    },
  };
  return handle;
}

/**
 * Splits a component's remaining props into the primitive's options and the
 * attributes for its root element.
 */
export function splitOptions<Options extends PrimitiveOptions>(
  primitive: PrimitiveFactory<Options, unknown, unknown>,
  props: Record<string, unknown>,
): { readonly options: PrimitiveInput<Options>; readonly attrs: Record<string, unknown> } {
  const names = optionNames(primitive);
  const options: Record<string, unknown> = {};
  const attrs: Record<string, unknown> = {};
  for (const key of Object.keys(props)) {
    if (names.has(key)) {
      options[key] = props[key];
    } else {
      attrs[key] = props[key];
    }
  }
  return { options: options as PrimitiveInput<Options>, attrs };
}

const optionNameSets = new WeakMap<object, ReadonlySet<string>>();

function optionNames(primitive: { readonly optionNames: readonly string[] }): ReadonlySet<string> {
  let names = optionNameSets.get(primitive);
  if (names === undefined) {
    names = new Set(primitive.optionNames);
    optionNameSets.set(primitive, names);
  }
  return names;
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
  const props: Record<string | symbol, unknown> = {};
  if (part !== undefined) {
    const binding = partBindings.get(part);
    if (binding !== undefined) {
      const { key, attach } = attachmentFor(binding);
      props[key] = attach;
    }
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
  // A control inside a `Field` with no name of its own is named and described by it.
  const owner = part === undefined ? undefined : partBindings.get(part)?.handle;
  const field = owner?.field;
  if (part !== undefined && field !== undefined && field.instance !== owner?.instance) {
    void field.revision;
    Object.assign(props, field.api.linksFor(part.tag, props as Record<string, unknown>));
  }
  return props;
}

interface PartBinding {
  readonly handle: PrimitiveHandle<unknown>;
  readonly name: string;
  readonly address: PartAddress | undefined;
}

/** Which handle, part name and address produced a part, for `partProps`. */
const partBindings = new WeakMap<PrimitivePart, PartBinding>();

function normalizeAddress(address: number | PartAddress | undefined): PartAddress | undefined {
  if (typeof address === "number") {
    return { index: address };
  }
  if (address === undefined || (address.index === undefined && address.id === undefined && address.scope === undefined)) {
    return undefined;
  }
  return {
    ...(address.index === undefined ? {} : { index: address.index }),
    ...(address.id === undefined ? {} : { id: address.id }),
    ...(address.scope === undefined ? {} : { scope: address.scope }),
  };
}

type PartAttachment = { readonly key: symbol; readonly attach: (node: Element) => () => void };

// Svelte re-runs an attachment whenever its key or function changes, so one
// part keeps the same pair across renders: otherwise every state change would
// unbind and rebind the element.
const attachments = new WeakMap<object, Map<string, PartAttachment>>();

function attachmentFor(binding: PartBinding): PartAttachment {
  const { handle, name, address } = binding;
  let byPart = attachments.get(handle.instance);
  if (byPart === undefined) {
    byPart = new Map();
    attachments.set(handle.instance, byPart);
  }
  const id = JSON.stringify([name, address?.index ?? null, address?.id ?? null, address?.scope ?? null]);
  let entry = byPart.get(id);
  if (entry === undefined) {
    entry = {
      key: createAttachmentKey(),
      attach(node) {
        if (!(node instanceof HTMLElement)) {
          return () => {};
        }
        const bound: BoundPartHandle = untrack(() =>
          bindPart(handle.instance as never, name, node, address, { attaches: "all" }),
        );
        $effect(() => {
          void handle.revision;
          untrack(() => bound.sync(address));
        });
        return () => bound.dispose();
      },
    };
    byPart.set(id, entry);
  }
  return entry;
}

/** The portal as a Svelte action, honoring ancestor `setPortalTarget` if set. */
export function portal(
  node: HTMLElement,
  explicit?: HTMLElement | DocumentFragment | undefined,
): { destroy(): void } {
  const fromContext = getPortalTarget()?.();
  const target = explicit ?? fromContext ?? layerRoot(node.ownerDocument ?? document);
  target.append(node);
  return {
    destroy() {
      node.remove();
    },
  };
}
