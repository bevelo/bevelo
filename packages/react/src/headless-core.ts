// Internal non-subscribing primitive core hook shared between `./headless` and `Table`.
import { useId, useRef } from "react";
import { unwatched } from "@bevelo/core";
import type {
  PartAddress,
  PrimitiveFactory,
  PrimitiveInput,
  PrimitiveInstance,
  PrimitiveOptions,
  PrimitivePart,
} from "@bevelo/core";
import { useIsClient, useIsomorphicLayoutEffect } from "./primitive";

export interface HeadlessHandle<
  Options extends PrimitiveOptions,
  State,
  Api,
> {
  readonly instance: PrimitiveInstance<Options, State, Api>;
  readonly api: Api;
  /** The root part's state, or the raw state when it has no root. */
  readonly state: Record<string, unknown>;
  part(name: string, address?: number | PartAddress): PrimitivePart | undefined;
  /**
   * A stable, document-unique seed for ids the primitive generates. It is
   * React's useId cut down to id-safe characters, so it is the same string on
   * a server render and on the first hydration render.
   */
  readonly idSeed: string;
  /** Whether this render may own DOM (false on the server and while hydrating). */
  readonly isClient: boolean;
}

/** One instance plus the facts its lifetime rules need. */
interface Entry<Options extends PrimitiveOptions, State, Api> {
  readonly instance: PrimitiveInstance<Options, State, Api>;
  readonly handle: HeadlessHandle<Options, State, Api>;
}

/** React's useId without the characters an HTML id may not carry. */
function useIdSeed(): string {
  return useId().replace(/[^a-zA-Z0-9_-]/gu, "");
}

export function usePrimitiveCore<
  Options extends PrimitiveOptions,
  State,
  Api,
>(
  primitive: PrimitiveFactory<Options, State, Api>,
  options: PrimitiveInput<Options> = {},
): HeadlessHandle<Options, State, Api> {
  const idSeed = useIdSeed();
  const isClient = useIsClient();
  const supplied = options as Record<string, unknown>;

  // Every option name this host has supplied at least once. A name in here
  // that is absent from the current props is sent as undefined, so removing a
  // prop reaches the primitive instead of leaving its old value behind.
  const seen = useRef<Set<string> | null>(null);
  const seenKeys = (seen.current ??= new Set());
  for (const key in supplied) {
    if (supplied[key] !== undefined) {
      seenKeys.add(key);
    }
  }
  const payload: Record<string, unknown> = { ...supplied };
  for (const key of seenKeys) {
    if (!(key in payload)) {
      payload[key] = undefined;
    }
  }
  // A primitive that takes its id seed from the adapter declares it as an
  // option. The host's own value wins; the seed is only the fallback, and it
  // never reaches the DOM by itself.
  const seeded = primitive.optionNames.includes("idSeed") && payload["idSeed"] === undefined;
  if (seeded) {
    payload["idSeed"] = idSeed;
  }

  const holder = useRef<Entry<Options, State, Api> | null>(null);
  let entry = holder.current;
  if (entry === null) {
    // The initial options are the current props, not `payload`: a prop that
    // was never passed must not override a default with undefined. An explicit
    // undefined is treated the same way here, because React reads `prop={undefined}`
    // as "not supplied"; on a later update it is still sent, so removing a
    // value reaches the primitive.
    const initial: Record<string, unknown> = {};
    for (const key in supplied) {
      const value = supplied[key];
      if (value !== undefined) {
        initial[key] = value;
      }
    }
    if (seeded) {
      initial["idSeed"] = idSeed;
    }
    const instance = unwatched(() => primitive(initial as PrimitiveInput<Options>));
    const handle: HeadlessHandle<Options, State, Api> = {
      instance,
      api: instance.api,
      get state() {
        const root = instance.part("root");
        return (root?.state ?? instance.get()) as Record<string, unknown>;
      },
      part: (name, address) => instance.part(name, address),
      idSeed,
      isClient,
    };
    entry = {
      instance,
      handle,
    };
    holder.current = entry;
  } else {
    const mutable = entry.handle as { idSeed: string; isClient: boolean };
    mutable.idSeed = idSeed;
    mutable.isClient = isClient;
  }
  const instance = entry.instance;

  useIsomorphicLayoutEffect(() => {
    instance.update(payload as PrimitiveInput<Options>);
  });
  useIsomorphicLayoutEffect(() => {
    entry.instance.keep();
    return () => {
      // Release browser-only hooks (`whenKept`) without destroying primitive
      // state so `<Activity mode="hidden">` and StrictMode preserve state across
      // hide/show and remount cycles.
      entry.instance.release();
    };
  }, []);

  return entry.handle;
}
