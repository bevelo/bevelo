import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Comment, Fragment, defineComponent, h } from "vue";
import { Carousel } from "../src/carousel";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("vue carousel slides", () => {
  it("makes one slide per item of a v-for, skipping a false v-if", () => {
    const names = ["One", "Two", "Three", "Four"];
    const Host = defineComponent({
      render: () =>
        h(Carousel, { label: "Gallery" }, {
          default: () => [h(Fragment, null, names.map((name) => h("div", { key: name }, name))), h(Comment, null, "v-if")],
        }),
    });
    const wrapper = mount(Host, { attachTo: document.body });
    const slides = wrapper.findAll('[data-part="slide"]');
    expect(slides.map((slide) => slide.text())).toEqual(names);
    expect(wrapper.find('[data-part="next"]').attributes("disabled")).toBeUndefined();
    wrapper.unmount();
  });
});
