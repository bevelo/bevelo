// The generated Solid example tree, compiled and mounted.
//
// The examples package typechecks the React tree only (it is a React program), so
// the Solid ports are proved here: vite-plugin-solid compiles each example the way
// a real Solid host would, mounting it proves the port is a real component of this
// adapter, and tsc checks the same files through examples/tsconfig.frameworks.json.
// The curated set is the one examples/scripts/generate-framework-examples.mjs writes.

import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { JSX } from "solid-js";
import { Example as AvatarImage } from "../../../examples/components/avatar/solid/image";
import { Example as ButtonBasic } from "../../../examples/components/button/solid/basic";
import { Example as CheckboxBasic } from "../../../examples/components/checkbox/solid/basic";
import { Example as DialogBasic } from "../../../examples/components/dialog/solid/basic";
import { Example as InputBasic } from "../../../examples/components/input/solid/basic";
import { Example as MenuBasic } from "../../../examples/components/menu/solid/basic";
import { Example as ProgressBasic } from "../../../examples/components/progress/solid/basic";
import { Example as RadioBasic } from "../../../examples/components/radio/solid/basic";
import { Example as SelectBasic } from "../../../examples/components/select/solid/basic";
import { Example as SliderBasic } from "../../../examples/components/slider/solid/basic";
import { Example as SwitchBasic } from "../../../examples/components/switch/solid/basic";
import { Example as TableSortable } from "../../../examples/components/table/solid/sortable";
import { Example as TabsBasic } from "../../../examples/components/tabs/solid/basic";
import { Example as ToastBasic } from "../../../examples/components/toast/solid/basic";
import { Example as TooltipBasic } from "../../../examples/components/tooltip/solid/basic";

const EXAMPLES: readonly (readonly [string, () => JSX.Element])[] = [
  ["avatar/image", AvatarImage],
  ["button/basic", ButtonBasic],
  ["checkbox/basic", CheckboxBasic],
  ["dialog/basic", DialogBasic],
  ["input/basic", InputBasic],
  ["menu/basic", MenuBasic],
  ["progress/basic", ProgressBasic],
  ["radio/basic", RadioBasic],
  ["select/basic", SelectBasic],
  ["slider/basic", SliderBasic],
  ["switch/basic", SwitchBasic],
  ["table/sortable", TableSortable],
  ["tabs/basic", TabsBasic],
  ["toast/basic", ToastBasic],
  ["tooltip/basic", TooltipBasic],
];

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function mountExample(Example: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  // The parameter is capitalised so JSX reads it as a component, which is what
  // makes this the same call a Solid host writes.
  dispose = render(() => <Example />, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
});

describe("generated Solid examples", () => {
  it("has a port for every curated variant", () => {
    expect(EXAMPLES).toHaveLength(15);
  });

  for (const [name, Example] of EXAMPLES) {
    it("compiles and mounts " + name, () => {
      const root = mountExample(Example);
      // The adapter places the instance element inside a container Solid owns, so
      // a mounted port always has at least one element below its root.
      expect(root.querySelector("*")).not.toBeNull();
    });
  }
});
