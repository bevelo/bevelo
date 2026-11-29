import { describe, it, expect } from "vite-plus/test";
import { mount } from "@vue/test-utils";
import { Menubar } from "../src/menubar";

describe("menubar smoke", () => {
  it("renders item buttons", () => {
    const wrapper = mount(Menubar, {
      props: { items: [
        { value: "file", label: "File" },
        { value: "edit", label: "Edit" },
      ] },
    });
    const triggers = wrapper.findAll('[data-part="menu-trigger"]');
    expect(triggers.length).toBe(2);
    expect(wrapper.text()).toContain("File");
  });
});
