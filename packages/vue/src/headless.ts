// The Vue adapter for the headless primitive kernel.
//
// Nothing here creates the kit's DOM. The host renders every part; this module
// turns a primitive's part() result into Vue vnode props, merges the host's
// props and offers the composition surface: usePrimitive, usePart and renderPart.
//
// What a host gets from one part, and how:
//
// - **Accessors, not values.** `handle.part(name)` reads the instance's revision
//   before it reads the part, so a render function that calls it re-runs when
//   the primitive's state changes. `usePrimitive`'s options are read the same
//   way: pass a getter and Vue's reactivity is what tells the adapter a prop
//   changed.
//
// - **The primitive's attributes as Vue vnode props.** Vue patches `class`,
//   string `style`, `aria-*` and `data-*` as they are, and reads `value` /
//   `checked` on form elements as properties, which is exactly the kernel's
//   spelling; no translation table is needed. `undefined` and `false` are
//   dropped, so an attribute a primitive turns off disappears.
//
// - **The primitive's listeners as Vue event props.** Vue's patchEvent reads
//   `on` plus the capitalized event name (`onClick`, `onKeydown`,
//   `onPointerdown`), which is a mechanical mapping of the kernel's lowercase
//   event names. Vue owns attachment and removal; a listener identity change
//   re-binds through the vnode patch.
//
// - **Refs merged, not replaced.** A host ref and the part's own are chained
//   into one function; both see the node.
//
// Internal: not exported from any public subpath.

import { Teleport, h, inject, onBeforeUnmount, onMounted, ref, shallowRef, useId, watchEffect } from "vue";
import type { Ref, ShallowRef, VNodeChild } from "vue";
import { bindPart, unwatched } from "@bevelo/core";
import type {
  BoundPartHandle,
  PartAddress,
  PrimitivePart,
  PrimitiveFactory,
  PrimitiveInput,
  PrimitiveInstance,
  PrimitiveOptions,
} from "@bevelo/core";
import { usePortalTarget } from "./portal";
import { fieldKey } from "./field-context";
import type { FieldHandle } from "./field-context";

/** One instance's handle: the instance, plus reactive readers. */
export interface HeadlessHandle<Options extends PrimitiveOptions, State, Api> {
  readonly instance: PrimitiveInstance<Options, State, Api>;
  readonly api: Api;
  readonly mounted: { value: boolean };
  /**
   * Whether the component is mounted. Internal: listeners dispatch through
   * this flag so a detached element can no longer reach the primitive — Vue
   * keeps an invoker on the element rather than removing it at unmount, and
   * without the gate a click on a detached node would still fire handlers.
   */
  readonly live: { current: boolean };
  /** Reads the revision, then the part: calling inside a render tracks it. */
  part(name: string, address?: number | { index?: number; id?: string; scope?: string; portal?: boolean }): ReturnType<PrimitiveInstance<Options, State, Api>["part"]>;
  /** The instance's revision, for a reader that needs the raw signal. */
  readonly revision: Ref<number>;
  /** Reads the revision, then the root part's state: calling inside a render tracks it. */
  readonly state: Record<string, unknown>;
  /** The `<Field>` this component renders inside, which names its controls. */
  readonly field: FieldHandle | null;
}

type OptionsSource<_Options> = (() => Record<string, unknown>) | Record<string, unknown>;

function resolveOptions(source: OptionsSource<PrimitiveOptions>): Record<string, unknown> {
  return typeof source === "function" ? source() : source;
}

/**
 * Creates a primitive instance for this component. Options update in place; the
 * instance notifies once, the revision bumps, and every part reads the new
 * state. There is no element and no DOM ownership.
 *
 * An option that was given once and then removed is resent as `undefined`
 * rather than dropped, because the host's options are the source of truth on
 * every update.
 */
export function usePrimitive<Options extends PrimitiveOptions, State, Api>(
  primitive: PrimitiveFactory<Options, State, Api>,
  options: OptionsSource<Options> = {},
): HeadlessHandle<Options, State, Api> {
  const idSeed = useId().replace(/[^a-zA-Z0-9_-]/gu, "");
  const seedsIds = primitive.optionNames.includes("idSeed");

  // The initial options are the current ones, not the update payload: an option
  // passed as undefined is not a value, and must not override a default.
  const initial: Record<string, unknown> = {};
  {
    const given = resolveOptions(options as OptionsSource<PrimitiveOptions>);
    for (const key of Object.keys(given)) {
      const value = given[key];
      if (value !== undefined) {
        initial[key] = value;
      }
    }
    if (seedsIds && initial["idSeed"] === undefined) {
      initial["idSeed"] = idSeed;
    }
  }
  const instance = unwatched(() => primitive(initial as PrimitiveInput<Options>));

  const revision = ref(0);
  const bump = (): void => {
    revision.value += 1;
  };
  const seen = new Set<string>();

  watchEffect(() => {
    const given = resolveOptions(options as OptionsSource<PrimitiveOptions>);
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
    instance.update(payload as PrimitiveInput<Options>);
    // `update` notifies for a state change, but a host that swapped a callback
    // only stores the new function. Bumping here makes the parts re-read either
    // way.
    bump();
  });

  const live = { current: true };
  const unsubscribe = instance.subscribe(bump);
  const partTicks = new Map<string, { readonly tick: ShallowRef<number>; readonly unsub: () => void }>();

  const readPartTick = (name: string, address?: PartAddress): void => {
    const key = JSON.stringify([name, address?.index ?? null, address?.id ?? null, address?.scope ?? null]);
    let entry = partTicks.get(key);
    if (entry === undefined) {
      const tick = shallowRef(0);
      const unsub = instance.subscribePart(
        name,
        () => {
          tick.value += 1;
        },
        address,
      );
      entry = { tick, unsub };
      partTicks.set(key, entry);
    }
    void entry.tick.value;
  };

  const mounted = shallowRef(false);
  onMounted(() => {
    mounted.value = true;
    instance.keep();
  });
  onBeforeUnmount(() => {
    live.current = false;
    unsubscribe();
    for (const entry of partTicks.values()) {
      entry.unsub();
    }
    partTicks.clear();
    const boundMap = partBindings.get(instance);
    if (boundMap !== undefined) {
      for (const entry of boundMap.values()) {
        entry.bound?.dispose();
        entry.bound = null;
        entry.node = null;
      }
      boundMap.clear();
    }
    instance.release();
    instance.dispose();
  });

  const handle: HeadlessHandle<Options, State, Api> = {
    instance,
    api: instance.api,
    mounted,
    live,
    revision,
    field: inject(fieldKey, null),
    get state() {
      void revision.value;
      return (instance.part("root")?.state ?? instance.get()) as Record<string, unknown>;
    },
    part(name, address) {
      const normalized = typeof address === "number" ? { index: address } : address;
      readPartTick(name, normalized);
      return instance.part(name, address);
    },
  };
  return handle;
}

/** Vue's event prop for one of the kernel's lowercase event names. */
function eventProp(name: string): string {
  return "on" + name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * The part's vnode props: attributes as they are (dropping `undefined` and
 * `false`), listeners as Vue event props. The host's own props merge after, so a
 * host `class` joins the part's and a host attribute the part does not own lands
 * beside it.
 */
export function partProps(
  part: PrimitivePart<unknown>,
  host: Record<string, unknown> = {},
): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(part.attrs)) {
    if (value === undefined || value === false) continue;
    props[key] = value;
  }
  for (const [event, listener] of Object.entries(part.on)) {
    if (typeof listener === "function") {
      props[eventProp(event)] = listener;
    }
  }
  for (const [key, value] of Object.entries(host)) {
    if (value === undefined) continue;
    if (key === "class" && props["class"] !== undefined) {
      props["class"] = [props["class"], value];
      continue;
    }
    // A host listener on an event the primitive also handles runs first so
    // host `preventDefault()` cleanly vetoes the kit handler.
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

const partBindings = new WeakMap<
  object,
  Map<string, { node: HTMLElement | null; bound: BoundPartHandle | null }>
>();

function partBindEntry(
  instance: object,
  key: string,
): { node: HTMLElement | null; bound: BoundPartHandle | null } {
  let map = partBindings.get(instance);
  if (map === undefined) {
    map = new Map();
    partBindings.set(instance, map);
  }
  let entry = map.get(key);
  if (entry === undefined) {
    entry = { node: null, bound: null };
    map.set(key, entry);
  }
  return entry;
}

/**
 * Renders one part: the primitive's tag, the merged props, the host's children.
 * A part the shape excludes renders nothing. `hostProps` may carry `ref`; the
 * caller's ref chains after the part's own.
 */
export function renderPart<Options extends PrimitiveOptions, State, Api>(
  handle: HeadlessHandle<Options, State, Api>,
  name: string,
  hostProps: Record<string, unknown> = {},
  children?: VNodeChild,
  address?: number | { index?: number; id?: string; scope?: string; portal?: boolean },
): VNodeChild {
  const part = handle.part(name, address);
  if (part === undefined) return null;
  // `children` is the render argument, not a prop; `ref` passes through in the
  // host props, because the kernel's parts carry none and the caller's ref is
  // how the adapter tracks the node for focus, measurement and the layer.
  const { children: _hostChildren, tag: hostTag, ref: hostRef, ...rest } = hostProps;
  const normalizedAddress: PartAddress | undefined =
    typeof address === "number"
      ? { index: address }
      : address === undefined
        ? undefined
        : {
            ...(address.index === undefined ? {} : { index: address.index }),
            ...(address.id === undefined ? {} : { id: address.id }),
            ...(address.scope === undefined ? {} : { scope: address.scope }),
          };
  const bindKey = JSON.stringify([name, normalizedAddress?.index ?? null, normalizedAddress?.id ?? null, normalizedAddress?.scope ?? null]);
  const bindEntry = partBindEntry(handle.instance, bindKey);
  const props = partProps(part, rest);
  props["ref"] = (node: unknown) => {
    const el =
      typeof HTMLElement !== "undefined" && node instanceof HTMLElement ? node : null;
    if (el !== bindEntry.node) {
      bindEntry.bound?.dispose();
      bindEntry.bound = null;
      bindEntry.node = el;
      if (el !== null) {
        bindEntry.bound = bindPart(handle.instance, name, el, normalizedAddress, {
          attaches: "all",
        });
      }
    } else if (el !== null) {
      bindEntry.bound?.sync(normalizedAddress);
    }
    if (typeof hostRef === "function") {
      (hostRef as (target: unknown) => void)(node);
    } else if (hostRef !== null && typeof hostRef === "object" && "value" in hostRef) {
      (hostRef as { value: unknown }).value = node;
    }
  };
  // Dispatch every listener through the live gate: Vue's invoker survives
  // unmount on the element itself, so unmount must revoke rather than detach.
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith("on") && typeof value === "function" && !Object.prototype.hasOwnProperty.call(rest, key)) {
      const listener = value as (event: never) => void;
      props[key] = (event: never) => {
        if (handle.live.current) {
          listener(event);
        }
      };
    }
  }
  // A host `tag` replaces the part's own, the readOnly-star case: same part,
  // same attributes, an element that cannot be activated.
  const tag = typeof hostTag === "string" ? hostTag : part.tag;
  const field = handle.field;
  if (field !== null && field.instance !== (handle.instance as unknown)) {
    void field.revision.value;
    Object.assign(props, field.api.linksFor(tag, props));
  }
  const vnode = h(tag, props, children === undefined || children === null ? undefined : (children));
  // A portalled part renders into the layer root (or the host's container),
  // the way React's createPortal does per part. The address flag is the
  // caller's spelling until the kernel owns a portal flag.
  const at = typeof address === "object" && address !== null ? (address as { portal?: boolean }).portal === true : false;
  const flagged = (part as { readonly portal?: boolean }).portal === true;
  if ((at || flagged) && handle.mounted.value) {
    return h(Teleport, { to: usePortalTarget() }, [vnode]);
  }
  return vnode;
}
