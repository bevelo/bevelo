// The inline command list: `<Command>` with rows composed in its slot filters,
// highlights and runs them with the same keyboard as the React list.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, nextTick, ref } from "vue";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandItemText,
  CommandList,
  CommandPage,
  CommandShortcut,
  CommandStatus,
} from "../src/command";
import type { CommandApi } from "../src/command";

afterEach(() => {
  document.body.innerHTML = "";
});

function options(): HTMLElement[] {
  return [...document.body.querySelectorAll<HTMLElement>('[role="option"]')];
}

function highlighted(): string | undefined {
  return document.body.querySelector<HTMLElement>("[data-highlighted]")?.dataset["value"];
}

async function type(text: string): Promise<void> {
  const field = document.body.querySelector<HTMLInputElement>('[data-part="input"]')!;
  field.value = text;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  await nextTick();
  await nextTick();
}

async function press(key: string): Promise<KeyboardEvent> {
  const field = document.body.querySelector<HTMLInputElement>('[data-part="input"]')!;
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  field.dispatchEvent(event);
  await nextTick();
  return event;
}

describe("Command inline list", () => {
  it("capability(command.compound) filters rows, hides empty groups, moves the highlight and runs with Enter", async () => {
    const onRun = vi.fn();
    const wrapper = mount(
      defineComponent({
        setup: () => () =>
          h(Command, { onRun }, () => [
            h(CommandInput, { "aria-label": "Search" }),
            h(CommandEmpty, null, () => "No results"),
            h(CommandList, null, () => [
              h(CommandGroup, { label: "Navigation" }, () => [
                h(CommandItem, { value: "home" }, () => "Go home"),
                h(CommandItem, { value: "inbox", shortcut: "mod+i" }, () => ["Open inbox", h(CommandShortcut)]),
              ]),
              h(CommandGroup, { label: "Account" }, () => [
                h(CommandItem, { value: "calc", disabled: true }, () => "Calculator"),
                h(CommandItem, { value: "out" }, () => "Sign out"),
              ]),
            ]),
          ]),
      }),
      { attachTo: document.body },
    );
    await nextTick();
    const region = document.body.querySelector('[role="region"]')!;
    expect(region.getAttribute("aria-label")).toBe("Command");
    expect(options().map((row) => row.dataset["value"])).toEqual(["home", "inbox", "calc", "out"]);
    expect(highlighted()).toBe("home");
    expect(document.body.querySelector('[data-part="option-shortcut"]')?.textContent).toBe("mod+i");
    expect(document.body.querySelector('[data-part="empty"]')).toBeNull();

    expect((await press("ArrowDown")).defaultPrevented).toBe(true);
    expect(highlighted()).toBe("inbox");
    await press("ArrowDown");
    expect(highlighted()).toBe("out");
    await press("ArrowDown");
    expect(highlighted()).toBe("home");
    await press("End");
    await press("Enter");
    expect(onRun).toHaveBeenLastCalledWith("out");

    await type("inbox");
    expect(options().map((row) => row.dataset["value"])).toEqual(["inbox"]);
    expect(document.body.querySelectorAll('[role="group"]:not([hidden])')).toHaveLength(1);
    expect(highlighted()).toBe("inbox");

    await type("sign");
    expect(options().map((row) => row.dataset["value"])).toEqual(["out"]);
    expect([...document.body.querySelectorAll('[role="group"]:not([hidden])')].map((group) => group.textContent)).toEqual([
      "AccountSign out",
    ]);

    await type("zzz");
    expect(options()).toHaveLength(0);
    expect(document.body.querySelector('[data-part="empty"]')?.textContent).toBe("No results");

    await type("");
    options()[0]!.click();
    expect(onRun).toHaveBeenLastCalledWith("home");
    wrapper.unmount();
  });

  it("capability(command.highlight) reports pointer and keyboard highlights with the row's index", async () => {
    const onHighlight = vi.fn();
    const wrapper = mount(Command, {
      props: { onHighlight },
      slots: {
        default: () => [
          h(CommandInput),
          h(CommandList, null, () => ["a", "b", "c"].map((value) => h(CommandItem, { value, key: value }, () => value))),
        ],
      },
      attachTo: document.body,
    });
    await nextTick();
    await press("ArrowUp");
    expect(onHighlight).toHaveBeenLastCalledWith("c", { index: 2 });
    options()[1]!.dispatchEvent(new Event("pointermove", { bubbles: true }));
    await nextTick();
    expect(onHighlight).toHaveBeenLastCalledWith("b", { index: 1 });
    expect(highlighted()).toBe("b");
    wrapper.unmount();
  });

  it("capability(command.pages) pushes a row's page, reports the stack and shows only the top page", async () => {
    const pages = ref<string[]>([]);
    const onPagesChange = vi.fn((next: string[]) => {
      pages.value = next;
    });
    const onPageChange = vi.fn();
    const wrapper = mount(
      defineComponent({
        setup: () => () =>
          h(Command, { pages: pages.value, onPagesChange, onPageChange }, () => [
            h(CommandInput),
            h(CommandList, null, () => [
              h(CommandPage, null, () => [h(CommandItem, { value: "theme", page: "theme" }, () => "Change theme…")]),
              h(CommandPage, { value: "theme" }, () => [
                h(CommandItem, { value: "light" }, () => "Light"),
                h(CommandItem, { value: "dark" }, () => "Dark"),
              ]),
            ]),
          ]),
      }),
      { attachTo: document.body },
    );
    await nextTick();
    expect(options().map((row) => row.dataset["value"])).toEqual(["theme"]);
    await press("Enter");
    await nextTick();
    expect(onPagesChange).toHaveBeenLastCalledWith(["theme"]);
    expect(onPageChange).toHaveBeenLastCalledWith("theme");
    expect(options().map((row) => row.dataset["value"])).toEqual(["light", "dark"]);
    expect(highlighted()).toBe("light");
    wrapper.unmount();
  });

  it("capability(command.controller) drives pages, highlight, query, run and focus through the exposed api", async () => {
    const controller: { api?: CommandApi } = {};
    const onRun = vi.fn();
    const wrapper = mount(Command, {
      props: { controller, onRun },
      slots: {
        default: () => [
          h(CommandInput),
          h(CommandList, null, () => [
            h(CommandPage, null, () => [h(CommandItem, { value: "theme", page: "theme" }, () => "Change theme…")]),
            h(CommandPage, { value: "theme" }, () =>
              ["light", "dark", "system"].map((value) => h(CommandItem, { value, key: value }, () => value)),
            ),
          ]),
        ],
      },
      attachTo: document.body,
    });
    await nextTick();
    const api = controller.api!;
    expect((wrapper.vm as unknown as { api: CommandApi }).api).toBe(api);
    api.push("theme");
    await nextTick();
    await nextTick();
    api.setValue("dark");
    await nextTick();
    expect(highlighted()).toBe("dark");
    expect(api.run()).toBe(true);
    expect(onRun).toHaveBeenLastCalledWith("dark");
    api.setQuery("li");
    await nextTick();
    expect(api.query()).toBe("li");
    expect(options().map((row) => row.dataset["value"])).toEqual(["light"]);
    api.focus();
    expect(document.activeElement).toBe(document.body.querySelector('[data-part="input"]'));
    api.pop();
    await nextTick();
    await nextTick();
    api.setQuery("");
    await nextTick();
    expect(options().map((row) => row.dataset["value"])).toEqual(["theme"]);
    wrapper.unmount();
    expect(controller.api).toBeUndefined();
  });

  it("capability(command.status) hands the list state to CommandStatus and CommandEmpty", async () => {
    const status = ref("loading");
    const wrapper = mount(
      defineComponent({
        setup: () => () =>
          h(Command, { status: status.value, filter: false }, () => [
            h(CommandInput),
            h(CommandStatus, null, {
              default: (state: { loading: boolean; count: number }) => (state.loading ? "Searching…" : `${state.count} issues`),
            }),
            h(CommandEmpty, null, {
              default: (state: { loading: boolean; query: string }) => (state.loading ? null : `No issues match “${state.query}”.`),
            }),
            h(CommandList),
          ]),
      }),
      { attachTo: document.body },
    );
    await nextTick();
    const live = document.body.querySelector('[role="status"]')!;
    expect(live.getAttribute("aria-live")).toBe("polite");
    expect(live.textContent).toBe("Searching…");
    expect(document.body.querySelector('[data-part="empty"]')).toBeNull();
    status.value = "idle";
    await nextTick();
    expect(live.textContent).toBe("0 issues");
    expect(document.body.querySelector('[data-part="empty"]')?.textContent).toBe("No issues match “”.");
    wrapper.unmount();
  });

  it("capability(command.items) hands structured items to the list slot", async () => {
    const wrapper = mount(Command, {
      props: { items: ["Alpha", { value: "b", label: "Beta" }] },
      slots: {
        default: () =>
          h(CommandList, null, {
            default: ({ items }: { items: readonly (string | { value: string; label?: string })[] }) =>
              items.map((entry) => {
                const value = typeof entry === "string" ? entry : entry.value;
                const label = typeof entry === "string" ? entry : (entry.label ?? entry.value);
                return h(CommandItem, { value, key: value }, () => label);
              }),
          }),
      },
      attachTo: document.body,
    });
    await nextTick();
    expect(options().map((row) => row.textContent)).toEqual(["Alpha", "Beta"]);
    wrapper.unmount();
  });

  it("capability(command.item-state) marks an async row pending, reports a rejection, and splits its text around the query", async () => {
    let fail: (reason: unknown) => void = () => {};
    const onSelect = vi.fn(() => new Promise<void>((_resolve, reject) => (fail = reject)));
    const wrapper = mount(Command, {
      slots: {
        default: () => [
          h(CommandInput),
          h(CommandList, null, () => [
            h(CommandItem, { value: "sync", onSelect }, {
              default: (state: { pending: boolean; error: unknown }) => [
                h(CommandItemText, null, {
                  default: ({ segments }: { segments: readonly { text: string; match: boolean }[] }) =>
                    segments.map((segment) => (segment.match ? h("strong", segment.text) : segment.text)),
                }),
                state.pending ? h("i", "busy") : state.error === undefined ? null : h("em", "failed"),
              ],
            }),
          ]),
        ],
      },
      attachTo: document.body,
    });
    await nextTick();
    await nextTick();
    await type("yn");
    expect(document.body.querySelector("strong")?.textContent).toBe("yn");
    options()[0]!.click();
    await nextTick();
    expect(onSelect).toHaveBeenCalledWith("sync");
    expect(options()[0]!.hasAttribute("data-pending")).toBe(true);
    fail(new Error("offline"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();
    expect(options()[0]!.hasAttribute("data-pending")).toBe(false);
    expect(document.body.querySelector("em")?.textContent).toBe("failed");
    wrapper.unmount();
  });

  it("capability(command.controller) exposes the palette's api with no-op page methods", async () => {
    const controller: { api?: CommandApi } = {};
    const wrapper = mount(Command, {
      props: { controller, groups: [{ id: "g", label: "G", items: [{ id: "a", label: "Alpha" }] }] },
      attachTo: document.body,
    });
    await nextTick();
    expect(controller.api?.isOpen()).toBe(false);
    controller.api?.open();
    await nextTick();
    expect(controller.api?.isOpen()).toBe(true);
    expect(() => controller.api?.push("x")).not.toThrow();
    wrapper.unmount();
  });
});
