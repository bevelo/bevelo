import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { defineComponent } from "vue";
import { definePrimitive } from "@bevelo/core";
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
    expect(lifecycle).toEqual(["bound", "kept"]);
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
    expect(lifecycle).toEqual(["bound", "kept", "unbound", "released"]);
  });

  it("isolates per-slot renders via selects across sibling items and live highlights", async () => {
    const itemRenders = [0, 0, 0];
    const listPrimitive = definePrimitive<
      Record<string, never>,
      { selected: number; highlighted: number },
      { highlight(index: number): void; select(index: number): void }
    >({
      name: "vue-selects-probe",
      options: {},
      live: ["highlighted"],
      state: () => ({ selected: 0, highlighted: 0 }),
      api: ({ set }) => ({
        highlight: (index) => set({ highlighted: index }),
        select: (index) => set({ selected: index }),
      }),
      slots: () => ({
        root: { tag: "div", role: "listbox" },
        item: {
          tag: "button",
          role: "option",
          selects: (s, _opts, addr) => [s.selected === addr.index],
          live: (s, _opts, addr) => ({
            "data-highlighted": s.highlighted === addr.index ? "true" : undefined,
          }),
          attrs: (s, _opts, addr) => ({
            "aria-selected": String(s.selected === addr.index),
          }),
        },
      }),
    });

    const ItemRow = defineComponent({
      props: {
        handle: { type: Object, required: true },
        index: { type: Number, required: true },
      },
      setup(props) {
        return () => {
          itemRenders[props.index] = (itemRenders[props.index] ?? 0) + 1;
          return renderPart(
            props.handle as never,
            "item",
            { "data-testid": `vue-item-${props.index}` },
            undefined,
            { index: props.index },
          );
        };
      },
    });

    let sharedApi!: { highlight(i: number): void; select(i: number): void };
    const { h } = await import("vue");
    const Root = defineComponent({
      setup() {
        const handle = usePrimitive(listPrimitive, {});
        sharedApi = handle.api;
        return () =>
          h("div", { role: "listbox" }, [0, 1, 2].map((index) => h(ItemRow, { handle, index })));
      },
    });

    const wrapper = mount(Root);
    const before = [...itemRenders];
    sharedApi.highlight(2);
    await wrapper.vm.$nextTick();
    expect(itemRenders).toEqual(before);

    sharedApi.select(1);
    await wrapper.vm.$nextTick();
    expect(wrapper.find('[data-testid="vue-item-0"]').attributes("aria-selected")).toBe("false");
    expect(wrapper.find('[data-testid="vue-item-1"]').attributes("aria-selected")).toBe("true");
    expect(itemRenders[2]).toBe(before[2]);
    wrapper.unmount();
  });
});
