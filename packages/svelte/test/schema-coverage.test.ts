// The parity gate: every public Svelte component accepts every option its
// primitive's schema declares and forwards it to the instance. Each component
// mounts with every schema option present (as `undefined`); the component's
// first `usePrimitive` call is its own instance, and the keys of the options
// object it builds must cover the schema.

import { flushSync, mount, unmount } from "svelte";
import type { Component } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { schemaOptionNames } from "@bevelo/core";
import type { PrimitiveFactory } from "@bevelo/core";
import manifest from "../package.json" with { type: "json" };

interface Recorded {
  readonly primitive: PrimitiveFactory<never, unknown, unknown>;
  readonly keys: ReadonlySet<string>;
}

const recorded: Recorded[] = [];

vi.mock("../src/headless.svelte.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/headless.svelte.js")>();
  const usePrimitive: typeof actual.usePrimitive = (primitive, options, seed) => {
    const keys = new Set(Object.keys(options()));
    recorded.push({ primitive: primitive as never, keys });
    return actual.usePrimitive(primitive, options, seed);
  };
  return { ...actual, usePrimitive };
});

/**
 * Public components that are not one primitive's options: `icon` draws a glyph,
 * `preferences` is a settings store, and the strict sortable board takes the
 * host's own binding instead of a primitive instance.
 */
const NOT_PRIMITIVE_BACKED = new Set(["icon", "sortable-board-strict"]);

/**
 * Schema options a component sets itself and does not take from the host,
 * as `component:option`, each with the reason.
 */
const ADAPTER_OWNED = new Map<string, string>([]);

/** Props a component needs to mount at all. */
const REQUIRED: Record<string, Record<string, unknown>> = {
  icon: { name: "check" },
};

const modules = import.meta.glob<{ default: Component<Record<string, unknown>> }>("../src/*.svelte", {
  eager: true,
});

const components = Object.entries(manifest.exports)
  .filter(([, target]) => target.endsWith(".svelte"))
  .map(([subpath, target]) => ({
    name: subpath.slice(2),
    component: modules[target.replace("./src/", "../src/")]!.default,
  }))
  .filter(({ name }) => !NOT_PRIMITIVE_BACKED.has(name));

const apps: Record<string, unknown>[] = [];

afterEach(async () => {
  for (const app of apps.splice(0)) {
    await unmount(app);
  }
  flushSync();
  document.body.innerHTML = "";
});

function firstPrimitive(name: string, component: Component<Record<string, unknown>>): Recorded {
  recorded.length = 0;
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(component, { target, props: REQUIRED[name] ?? {} }));
  flushSync();
  const first = recorded[0];
  if (first === undefined) throw new Error(`${name} created no primitive instance`);
  return first;
}

describe("svelte schema coverage", () => {
  it.each(components)("$name forwards every schema option", ({ name, component }) => {
    const { primitive } = firstPrimitive(name, component);
    const options = schemaOptionNames(primitive.schema as never);
    recorded.length = 0;
    const target = document.createElement("div");
    document.body.append(target);
    const props = { ...Object.fromEntries(options.map((option) => [option, undefined])), ...REQUIRED[name] };
    apps.push(mount(component, { target, props }));
    flushSync();
    const own = recorded.find((entry) => entry.primitive === primitive);
    const missing = options.filter(
      (option) => !own?.keys.has(option) && !ADAPTER_OWNED.has(`${name}:${option}`),
    );
    expect(missing, `${name} (${primitive.name}) drops schema options`).toEqual([]);
  });
});
