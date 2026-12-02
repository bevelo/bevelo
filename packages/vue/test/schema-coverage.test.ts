// The parity gate: every Vue component that wraps a core primitive accepts every
// option the primitive's schema declares. A value option is covered by a prop
// of the same name; an event option (`onOpenChange`) by the declared emit
// (`openChange`).
//
// The components are found by reading the sources: every file that calls
// `usePrimitive(somePrimitive, …)` is checked, so a new wrapper is covered the
// moment it exists.

import { describe, expect, it } from "vite-plus/test";
import { schemaOptionNames } from "@bevelo/core";
import type { PropSpec } from "@bevelo/core";

const SOURCES = import.meta.glob<string>("../src/*.ts", { eager: true, query: "?raw", import: "default" });
const MODULES = import.meta.glob<Record<string, unknown>>("../src/*.ts", { eager: true });

/** Options Vue spells another way, for every component. */
const EXCLUDED_EVERYWHERE: Record<string, string> = {
  // Content is the default slot.
  children: "a slot",
  // `usePrimitive` seeds ids from Vue's `useId`, which is SSR-stable.
  idSeed: "seeded by useId",
};

/**
 * The component a file exports and the primitive it wraps, when the names do not
 * follow `foo-bar.ts` -> `FooBar` + `fooBarPrimitive`.
 */
const WRAPS: Record<string, readonly { component: string; primitive: string }[]> = {
  "sortable.ts": [{ component: "Sortable", primitive: "sortableStrictPrimitive" }],
  "sortable-engine.ts": [{ component: "SortableEngine", primitive: "sortableStrictPrimitive" }],
  "input-group.ts": [{ component: "InputGroup", primitive: "inputGroupPrimitive" }],
};

/** Files that call `usePrimitive` without being a component wrapper. */
const NOT_WRAPPERS = new Set(["parts.ts", "headless.ts", "date-picker-compound.ts"]);

function pascal(file: string): string {
  return file
    .replace(/\.ts$/u, "")
    .split("-")
    .map((piece) => piece.charAt(0).toUpperCase() + piece.slice(1))
    .join("");
}

function camel(file: string): string {
  const name = pascal(file);
  return name.charAt(0).toLowerCase() + name.slice(1);
}

interface Wrapper {
  readonly file: string;
  readonly component: string;
  readonly primitive: string;
  readonly from: string;
}

function wrappers(): Wrapper[] {
  const out: Wrapper[] = [];
  for (const path of Object.keys(SOURCES).sort()) {
    const file = path.slice("../src/".length);
    if (file.endsWith("-parts.ts") || NOT_WRAPPERS.has(file)) continue;
    const source = SOURCES[path]!;
    if (!/usePrimitive\(/u.test(source)) continue;
    const pairs = WRAPS[file] ?? [{ component: pascal(file), primitive: `${camel(file)}Primitive` }];
    for (const pair of pairs) {
      const from = new RegExp(`import \\{[^}]*\\b${pair.primitive}\\b[^}]*\\} from "([^"]+)"`, "u").exec(source)?.[1];
      out.push({ file, ...pair, from: from ?? "" });
    }
  }
  return out;
}

interface VueComponent {
  readonly props?: Record<string, unknown>;
  readonly emits?: Record<string, unknown> | readonly string[];
}

function covered(component: VueComponent): Set<string> {
  const names = new Set(Object.keys(component.props ?? {}));
  const emits = Array.isArray(component.emits) ? component.emits : Object.keys(component.emits ?? {});
  for (const event of emits) {
    names.add(`on${event.charAt(0).toUpperCase()}${event.slice(1)}`);
  }
  return names;
}

describe("schema coverage", () => {
  const found = wrappers();

  it("finds every wrapper and the primitive it imports", () => {
    expect(found.length).toBeGreaterThan(80);
    expect(found.filter((wrapper) => wrapper.from === "").map((wrapper) => wrapper.file)).toEqual([]);
  });

  for (const wrapper of found) {
    it(`${wrapper.component} accepts every option of ${wrapper.primitive}`, async () => {
      const component = MODULES[`../src/${wrapper.file}`]?.[wrapper.component] as VueComponent | undefined;
      expect(component, `${wrapper.file} exports ${wrapper.component}`).toBeDefined();
      const primitives = (await import(/* @vite-ignore */ wrapper.from)) as Record<
        string,
        { readonly schema: Record<string, PropSpec> }
      >;
      const primitive = primitives[wrapper.primitive];
      expect(primitive, `${wrapper.from} exports ${wrapper.primitive}`).toBeDefined();
      const accepted = covered(component!);
      const missing = schemaOptionNames(primitive!.schema).filter(
        (name) => !(name in EXCLUDED_EVERYWHERE) && !accepted.has(name),
      );
      expect(missing).toEqual([]);
    });
  }
});
