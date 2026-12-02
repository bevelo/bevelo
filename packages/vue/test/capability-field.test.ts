// Field capabilities React offers beyond the primitive: a host control wired to
// the field's ids, custom caption and message content, `dir`, and the ids api.

import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vite-plus/test";
import { h, ref } from "vue";
import type { PrimitiveFieldApi } from "@bevelo/core";
import { Field } from "../src/field";

describe("Field capabilities", () => {
  it("capability(field.composition) wires the host control through the scoped slot and fills the part slots", () => {
    const wrapper = mount(Field, {
      props: { id: "email", label: "Email", hint: "We never share it", error: "Required", invalid: true, required: true },
      slots: {
        default: ({ control }: { control: Record<string, unknown> }) => h("input", { ...control, type: "email" }),
        label: () => h("strong", "Work email"),
      },
    });
    const input = wrapper.get("input").element as HTMLInputElement;
    expect(input.id).toBe("email");
    expect(input.getAttribute("aria-describedby")).toBe("email-hint email-error");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.required).toBe(true);
    expect(input.getAttribute("data-part")).toBe("control");
    const label = wrapper.get("label").element as HTMLLabelElement;
    expect(label.htmlFor).toBe("email");
    expect(label.querySelector("strong")?.textContent).toBe("Work email");
    wrapper.unmount();
  });

  it("capability(field.controller) exposes the ids api on a template ref", () => {
    const fieldRef = ref<{ api: PrimitiveFieldApi } | null>(null);
    const wrapper = mount({
      setup: () => () =>
        h(Field, { ref: fieldRef, id: "name", label: "Name", hint: "Full name" }, {
          default: ({ control }: { control: Record<string, unknown> }) => h("input", control),
        }),
    });
    const api = fieldRef.value?.api;
    expect(api?.controlId()).toBe("name");
    expect(api?.labelId()).toBe("name-label");
    expect(api?.describedBy()).toBe("name-hint");
    wrapper.unmount();
  });

  it("capability(field.dir) sets the reading direction on the root", () => {
    const wrapper = mount(Field, { props: { label: "Name" }, attrs: { dir: "rtl" } });
    expect(wrapper.get("[data-slot='field']").attributes("dir")).toBe("rtl");
    wrapper.unmount();
  });
});
