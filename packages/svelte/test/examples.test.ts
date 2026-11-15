// The generated Svelte example tree, compiled and mounted.
//
// The examples package typechecks the React tree only (it is a React program), so
// the Svelte ports are proved here: @sveltejs/vite-plugin-svelte compiles every
// .svelte file the way a real Svelte host would, and mounting it proves the port
// is a real component of this adapter. The curated set is the one
// examples/scripts/generate-framework-examples.mjs writes.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import AvatarImage from "../../../examples/components/avatar/svelte/image.svelte";
import ButtonBasic from "../../../examples/components/button/svelte/basic.svelte";
import CheckboxBasic from "../../../examples/components/checkbox/svelte/basic.svelte";
import DialogBasic from "../../../examples/components/dialog/svelte/basic.svelte";
import InputBasic from "../../../examples/components/input/svelte/basic.svelte";
import MenuBasic from "../../../examples/components/menu/svelte/basic.svelte";
import ProgressBasic from "../../../examples/components/progress/svelte/basic.svelte";
import RadioBasic from "../../../examples/components/radio/svelte/basic.svelte";
import SelectBasic from "../../../examples/components/select/svelte/basic.svelte";
import SliderBasic from "../../../examples/components/slider/svelte/basic.svelte";
import SwitchBasic from "../../../examples/components/switch/svelte/basic.svelte";
import TableSortable from "../../../examples/components/table/svelte/sortable.svelte";
import TabsBasic from "../../../examples/components/tabs/svelte/basic.svelte";
import ToastBasic from "../../../examples/components/toast/svelte/basic.svelte";
import TooltipBasic from "../../../examples/components/tooltip/svelte/basic.svelte";

const EXAMPLES = [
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
] as const;

afterEach(() => {
  document.body.innerHTML = "";
});

describe("generated Svelte examples", () => {
  it("has a port for every curated variant", () => {
    expect(EXAMPLES).toHaveLength(15);
  });

  for (const [name, Example] of EXAMPLES) {
    it("compiles and mounts " + name, () => {
      const target = document.createElement("div");
      document.body.append(target);
      const app = mount(Example, { target });
      // Svelte 5 runs a mount's effects in a microtask, and the adapter places the
      // element in onMount, so settle them before asserting.
      flushSync();
      expect(target.querySelector("*")).not.toBeNull();
      flushSync(() => unmount(app));
      target.remove();
    });
  }
});
