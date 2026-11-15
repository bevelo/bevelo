// The generated Vue example tree, compiled and mounted.
//
// The examples package typechecks the React tree only (it is a React program), so
// the Vue ports are proved here instead: @vitejs/plugin-vue compiles every .vue
// file the way a real Vue host would, and mounting it proves the port is a real
// component of this adapter rather than a file on disk. The curated set is the one
// examples/scripts/generate-framework-examples.mjs writes.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { Component } from "vue";
import AvatarImage from "../../../examples/components/avatar/vue/image.vue";
import ButtonBasic from "../../../examples/components/button/vue/basic.vue";
import CheckboxBasic from "../../../examples/components/checkbox/vue/basic.vue";
import DialogBasic from "../../../examples/components/dialog/vue/basic.vue";
import InputBasic from "../../../examples/components/input/vue/basic.vue";
import MenuBasic from "../../../examples/components/menu/vue/basic.vue";
import ProgressBasic from "../../../examples/components/progress/vue/basic.vue";
import RadioBasic from "../../../examples/components/radio/vue/basic.vue";
import SelectBasic from "../../../examples/components/select/vue/basic.vue";
import SliderBasic from "../../../examples/components/slider/vue/basic.vue";
import SwitchBasic from "../../../examples/components/switch/vue/basic.vue";
import TableSortable from "../../../examples/components/table/vue/sortable.vue";
import TabsBasic from "../../../examples/components/tabs/vue/basic.vue";
import ToastBasic from "../../../examples/components/toast/vue/basic.vue";
import TooltipBasic from "../../../examples/components/tooltip/vue/basic.vue";

const EXAMPLES: readonly (readonly [string, Component])[] = [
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

afterEach(() => {
  document.body.innerHTML = "";
});

describe("generated Vue examples", () => {
  it("has a port for every curated variant", () => {
    expect(EXAMPLES).toHaveLength(15);
  });

  for (const [name, Example] of EXAMPLES) {
    it("compiles and mounts " + name, () => {
      const wrapper = mount(Example);
      // The adapter places the instance element inside a container Vue owns, so
      // a mounted port always has at least one element below its root.
      expect(wrapper.element.querySelector("*")).not.toBeNull();
      wrapper.unmount();
    });
  }
});
