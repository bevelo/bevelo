import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { defineComponent } from "vue";
import { definePrimitive } from "@ui-kit/core";
import { renderPart, usePrimitive } from "../src/headless";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("vue headless kernel contract", () => {
  it("runs slot.bind, writes live attrs without render bump, and vetoes via host preventDefault", async () => {
    const lifecycle: string[] = [];
    const probePrimitive = definePrimitive<
      Record<string, never>,
      { highlighted: number; count: number },
      { highlight(index: number): void; inc(): void }
    >({
      name: "vue-kernel-probe",
      live: ["highlighted"],
      state: () => ({ highlighted: 0, count: 0 }),
      api: ({ get, set, whenKept }) => {
        whenKept(() => {
          lifecycle.push("kept");
          return () => lifecycle.push("released");
        });
        return {
          highlight: (index) => set({ highlighted: index }),
          inc: () => set({ count: get().count + 1 }),
        };
      },
      slots: () => ({
        root: {
          tag: "button",
          role: "button",
          live: (s) => ({ "data-highlighted": String(s.highlighted) }),
          attrs: (s) => ({ "data-count": String(s.count) }),
          press: ({ api }) => api.inc(),
          bind: () => {
            lifecycle.push("bound");
            return () => lifecycle.push("unbound");
          },
        },
      }),
    });

    let capturedHandle!: ReturnType<typeof usePrimitive>;
    let renders = 0;

    const Host = defineComponent({
      props: { veto: Boolean },
      setup(props) {
        const handle = usePrimitive(probePrimitive, {});
        capturedHandle = handle;
        return () => {
          renders += 1;
          return renderPart(handle as never, "root", {
            onClick: props.veto ? (e: Event) => e.preventDefault() : undefined,
          });
        };
      },
    });

    const wrapper = mount(Host, { props: { veto: true } });
    const el = wrapper.element as HTMLElement;
    expect(lifecycle).toEqual(["kept", "bound"]);
    expect(el.getAttribute("data-highlighted")).toBe("0");

    const rendersBefore = renders;
    capturedHandle.api && (capturedHandle.api as { highlight(i: number): void }).highlight(2);
    await wrapper.vm.$nextTick();
    expect(el.getAttribute("data-highlighted")).toBe("2");
    expect(renders).toBe(rendersBefore);

    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(el.getAttribute("data-count")).toBe("0");

    await wrapper.setProps({ veto: false });
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(el.getAttribute("data-count")).toBe("1");

    wrapper.unmount();
    expect(lifecycle).toEqual(["kept", "bound", "unbound", "released"]);
  });
});
