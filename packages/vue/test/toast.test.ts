// The toaster path: an app calls the store, the region renders it, and a slot
// can render each message with the Toast parts.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, nextTick } from "vue";
import { createToaster, Toast, ToastAction, ToastClose, ToastRegion, ToastTitle } from "../src/toast";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("createToaster + ToastRegion", () => {
  it("shows what the toaster holds and removes a closed message from it", async () => {
    const toaster = createToaster();
    const wrapper = mount(ToastRegion, { props: { toaster }, attachTo: document.body });
    toaster.success("Saved");
    await nextTick();
    expect(document.body.textContent).toContain("Saved");
    const close = document.body.querySelector<HTMLElement>("[data-part='close']")!;
    close.click();
    await nextTick();
    expect(toaster.messages()).toEqual([]);
    expect(wrapper.emitted("dismiss")).toHaveLength(1);
    wrapper.unmount();
  });

  it("settles a promise message to success", async () => {
    const toaster = createToaster();
    await toaster.promise(Promise.resolve(3), { loading: "Saving", success: (n) => `Saved ${n}` , error: "Failed" });
    expect(toaster.items()[0]).toMatchObject({ title: "Saved 3", status: "success" });
  });

  it("renders each message through the default slot and the scoped parts", async () => {
    const toaster = createToaster();
    const undo = vi.fn();
    const wrapper = mount(
      defineComponent({
        setup: () => () =>
          h(ToastRegion, { toaster }, {
            default: () => [h(ToastTitle), h(ToastAction), h(ToastClose, null, () => "Close")],
          }),
      }),
      { attachTo: document.body },
    );
    toaster({ title: "Archived", action: { label: "Undo", onAction: undo } });
    await nextTick();
    expect(document.body.querySelector("[data-part='title']")?.textContent).toBe("Archived");
    document.body.querySelector<HTMLElement>("[data-part='action']")!.click();
    await nextTick();
    expect(undo).toHaveBeenCalledTimes(1);
    expect(toaster.items()).toEqual([]);
    wrapper.unmount();
  });
});

describe("Toast slots", () => {
  it("replaces a message's title and description through the content slot", () => {
    const wrapper = mount(Toast, {
      props: { messages: [{ id: "a", title: "Plain" }] },
      slots: { content: ({ message }: { message: { title: string } }) => `Custom ${message.title}` },
      attachTo: document.body,
    });
    expect(document.body.textContent).toContain("Custom Plain");
    wrapper.unmount();
  });
});
