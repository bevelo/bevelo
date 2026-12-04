// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { act, query, resetAgentRefs, snapshot } from "../src/agent";
import { bindPart } from "../src/kernel/bind";
import { unwatched } from "../src/kernel/keep";
import { definePrimitive } from "../src/primitive";

afterEach(() => {
  document.body.innerHTML = "";
  resetAgentRefs();
});

describe("kernel schema, live, selects, bind, keep, and agent contract", () => {
  it("derives optionNames and schema from typed options definition", async () => {
    const factory = definePrimitive<
      {
        open?: boolean;
        value?: string;
        onClick?: () => void;
      },
      { open: boolean; value: string }
    >({
      name: "kernel-schema-test",
      options: {
        open: "boolean",
        value: "string",
        onClick: "callback",
      },
      state: (opts) => ({ open: opts.open ?? false, value: opts.value ?? "" }),
      slots: () => ({}),
    });

    expect(factory.optionNames).toEqual(
      expect.arrayContaining(["open", "value", "onClick"]),
    );
    expect(factory.schema).toMatchObject({
      open: "boolean",
      value: "string",
      onClick: "callback",
    });
  });

  it("writes live state directly to bound DOM without bumping render version", async () => {
    const listPrimitive = definePrimitive<
      { label?: string },
      { label: string; highlighted: string | null },
      { highlight(id: string | null): void; rename(label: string): void }
    >({
      name: "kernel-live-test",
      options: { label: "string" },
      defaults: { label: "Fruits" },
      live: ["highlighted"],
      state: (opts) => ({ label: opts.label ?? "", highlighted: null }),
      api: ({ set }) => ({
        highlight: (id) => set({ highlighted: id }),
        rename: (label) => set({ label }),
      }),
      slots: () => ({
        root: {
          tag: "div",
          role: "listbox",
          attrs: (s) => ({ "aria-label": s.label }),
        },
        item: {
          tag: "div",
          role: "option",
          selects: (s, _opts, address) => [s.highlighted === String(address.index)],
          live: (s, _opts, address) => ({
            "data-highlighted": s.highlighted === String(address.index) ? "" : undefined,
          }),
        },
      }),
    });

    const instance = listPrimitive({});
    const versionBefore = instance.version();
    let renderCalls = 0;
    const unsubRender = instance.subscribe(() => {
      renderCalls += 1;
    });

    let item0Calls = 0;
    let item1Calls = 0;
    const unsub0 = instance.subscribePart("item", () => {
      item0Calls += 1;
    }, { index: 0 });
    const unsub1 = instance.subscribePart("item", () => {
      item1Calls += 1;
    }, { index: 1 });

    const el0 = document.createElement("div");
    const el1 = document.createElement("div");
    document.body.append(el0, el1);

    const bound0 = bindPart(instance, "item", el0, { index: 0 });
    const bound1 = bindPart(instance, "item", el1, { index: 1 });

    expect(el0.getAttribute("role")).toBe("option");
    expect(el0.hasAttribute("data-highlighted")).toBe(false);

    // Highlight changes only write live DOM attrs; zero render notifications.
    instance.api.highlight("1");
    expect(instance.version()).toBe(versionBefore);
    expect(renderCalls).toBe(0);
    expect(el0.hasAttribute("data-highlighted")).toBe(false);
    expect(el1.getAttribute("data-highlighted")).toBe("");

    // Render state change bumps version and notifies render subscribers,
    // while `selects` suppresses re-notification for items whose slice stayed constant.
    instance.api.rename("Citrus");
    expect(instance.version()).toBe(versionBefore + 1);
    expect(renderCalls).toBe(1);
    expect(item0Calls).toBe(0);
    expect(item1Calls).toBe(1);

    bound0.dispose();
    bound1.dispose();
    unsub0();
    unsub1();
    unsubRender();
    instance.dispose();
  });

  it("defers whenKept and slot.bind while asleep until woken, and honors keep/release/dispose", async () => {
    const events: string[] = [];
    const lazyPrimitive = definePrimitive<
      { eager?: boolean },
      { open: boolean },
      { open(): void }
    >({
      name: "kernel-lifecycle-test",
      options: { eager: "boolean" },
      asleep: (opts) => opts.eager !== true,
      state: () => ({ open: false }),
      api: ({ set, whenKept, onDestroy }) => {
        whenKept(() => {
          events.push("kept:start");
          return () => events.push("kept:stop");
        });
        onDestroy(() => {
          events.push("destroyed");
        });
        return {
          open() {
            set({ open: true });
          },
        };
      },
      slots: () => ({
        trigger: {
          tag: "div",
          role: "button",
          press: ({ api }) => api.open(),
          bind: () => {
            events.push("slot:bind");
            return () => events.push("slot:unbind");
          },
        },
      }),
    });

    const instance = unwatched(() => lazyPrimitive({}));
    const el = document.createElement("div");
    document.body.append(el);
    const bound = bindPart(instance, "trigger", el);

    // Instance is unwatched and asleep: neither kept hooks nor slot.bind ran yet.
    expect(instance.isAwake()).toBe(false);
    expect(events).toEqual([]);

    instance.keep();
    expect(events).toEqual([]);

    // Pressing wakes the instance, runs slot.bind, kept hook, and press handler.
    const part = instance.part("trigger")!;
    part.on["keydown"]?.(new KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
    expect(instance.isAwake()).toBe(true);
    expect(instance.get().open).toBe(true);
    expect(events).toEqual(["kept:start", "slot:bind"]);

    instance.release();
    expect(events).toEqual(["kept:start", "slot:bind", "kept:stop"]);

    instance.keep();
    expect(events).toEqual(["kept:start", "slot:bind", "kept:stop", "kept:start"]);

    bound.dispose();
    instance.dispose();
    expect(events).toEqual([
      "kept:start",
      "slot:bind",
      "kept:stop",
      "kept:start",
      "slot:unbind",
      "kept:stop",
      "destroyed",
    ]);
  });

  it("registers root bound element with agent registry and exposes declared actions", async () => {
    const toggled = vi.fn();
    const togglePrimitive = definePrimitive<
      { label?: string; onToggle?: (next: boolean) => void },
      { pressed: boolean },
      { toggle(): void; internalHelper(): void }
    >({
      name: "kernel-agent-toggle",
      options: { label: "string", onToggle: "callback" },
      defaults: { label: "Mute" },
      agent: { actions: { toggle: {} } },
      state: () => ({ pressed: false }),
      api: ({ get, set, emit }) => ({
        toggle() {
          const next = !get().pressed;
          set({ pressed: next });
          emit("onToggle", next);
        },
        internalHelper() {},
      }),
      slots: () => ({
        root: {
          tag: "button",
          role: "button",
          attrs: (s, opts) => ({
            type: "button",
            "aria-label": opts.label,
            "aria-pressed": String(s.pressed),
          }),
          press: ({ api }) => api.toggle(),
        },
      }),
    });

    const instance = togglePrimitive({ onToggle: toggled });
    const button = document.createElement("button");
    button.setAttribute("type", "button");
    button.setAttribute("aria-label", "Mute");
    button.setAttribute("aria-pressed", "false");
    document.body.append(button);

    instance.subscribe(() => button.setAttribute("aria-pressed", String(instance.get().pressed)));
    const bound = bindPart(instance, "root", button, undefined, { attaches: [] });
    const snap = snapshot();
    expect(snap.outline.join("\n")).toContain("[kernel-agent-toggle]");
    const node = query({ text: "Mute" })[0];
    expect(node).toBeDefined();
    expect(node?.component).toBe("kernel-agent-toggle");
    expect(node?.actions).toEqual(["toggle()"]);

    const res = await act({ kind: "invoke", ref: node!.ref, action: "toggle" });
    expect(res.ok).toBe(true);
    expect(toggled).toHaveBeenCalledWith(true);

    bound.dispose();
    instance.dispose();
  });

  it("invokes live() once per render update and avoids re-registering listeners on state updates", async () => {
    const liveCalls: number[] = [];
    const clickCalls: number[] = [];
    const widget = definePrimitive<Record<string, never>, { count: number }, { inc(): void }>({
      name: "kernel-bind-perf",
      state: () => ({ count: 0 }),
      live: ["count"],
      api: ({ get, set }) => ({
        inc() {
          set({ count: get().count + 1 });
        },
      }),
      slots: () => ({
        root: {
          tag: "button",
          live: (s) => {
            liveCalls.push(s.count);
            return { "data-count": String(s.count) };
          },
          on: () => ({
            click: () => {
              clickCalls.push(1);
            },
          }),
        },
      }),
    });

    const el = document.createElement("button");
    const addSpy = vi.spyOn(el, "addEventListener");
    const removeSpy = vi.spyOn(el, "removeEventListener");
    const instance = widget();
    const bound = bindPart(instance, "root", el, undefined, { attaches: [] });

    expect(addSpy).toHaveBeenCalledTimes(1);
    expect(removeSpy).toHaveBeenCalledTimes(0);
    liveCalls.length = 0;

    instance.api.inc();
    expect(liveCalls).toEqual([1]);
    expect(el.getAttribute("data-count")).toBe("1");

    instance.update({});
    expect(addSpy).toHaveBeenCalledTimes(1);
    expect(removeSpy).toHaveBeenCalledTimes(0);

    el.click();
    expect(clickCalls).toEqual([1]);

    bound.dispose();
    expect(removeSpy).toHaveBeenCalledTimes(1);
    instance.dispose();
  });
});
