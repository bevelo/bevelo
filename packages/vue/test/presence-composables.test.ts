// usePresence and usePresenceGroup on mounted Vue components, with a runner the test
// settles by hand: an element stays mounted through its exit, reopening mid-exit reverses,
// and a group keeps a leaver in its slot while new members enter around it.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { defineComponent, h, nextTick, shallowRef } from "vue";
import type { PresenceRunner } from "../src/presence";
import { usePresence, usePresenceGroup } from "../src/presence";

afterEach(() => {
  document.body.replaceChildren();
});

interface Run {
  readonly el: Element;
  readonly phase: "entering" | "exiting";
  readonly signal: AbortSignal;
  readonly resolve: () => void;
}

/** A runner whose phases end only when the test resolves them. */
function manualRunner(): { runs: Run[]; runner: PresenceRunner } {
  const runs: Run[] = [];
  const runner: PresenceRunner = (el, phase, signal) => new Promise<void>((resolve) => runs.push({ el, phase, signal, resolve }));
  return { runs, runner };
}

/** Resolves a run and lets the settle and Vue's patch land. */
async function finish(run: Run | undefined): Promise<void> {
  run!.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await nextTick();
}

describe("usePresence on Vue", () => {
  it("enters, keeps the element through its exit, and reverses a reopen mid-exit", async () => {
    const { runs, runner } = manualRunner();
    const open = shallowRef(false);
    const Sheet = defineComponent({
      setup() {
        const presence = usePresence(open, { runner });
        return () => h("section", [presence.mounted.value ? h("div", { ref: presence.ref, class: "sheet" }, "Sheet") : null]);
      },
    });
    const wrapper = mount(Sheet, { attachTo: document.body });
    const sheet = (): HTMLElement | null => (wrapper.element as HTMLElement).querySelector(".sheet");
    expect(sheet()).toBeNull();

    open.value = true;
    await nextTick();
    await nextTick();
    expect(sheet()?.getAttribute("data-state")).toBe("entering");
    expect(runs.map((run) => run.phase)).toEqual(["entering"]);
    await finish(runs[0]);
    expect(sheet()?.getAttribute("data-state")).toBe("open");

    open.value = false;
    await nextTick();
    expect(sheet()?.getAttribute("data-state")).toBe("exiting");
    await finish(runs[1]);
    expect(sheet()).toBeNull();

    open.value = true;
    await nextTick();
    await nextTick();
    await finish(runs[2]);
    open.value = false;
    await nextTick();
    const exit = runs[3]!;
    expect(exit.phase).toBe("exiting");
    open.value = true;
    await nextTick();
    expect(exit.signal.aborted).toBe(true);
    expect(sheet()?.getAttribute("data-state")).toBe("entering");
    await finish(exit);
    expect(sheet()?.getAttribute("data-state")).toBe("entering");
    await finish(runs[4]);
    expect(sheet()?.getAttribute("data-state")).toBe("open");
    wrapper.unmount();
  });
});

describe("usePresenceGroup on Vue", () => {
  it("keeps a leaver in its slot until its exit settles, while new members enter", async () => {
    const { runs, runner } = manualRunner();
    const toasts = shallowRef([{ id: "a" }, { id: "b" }, { id: "c" }]);
    const Toasts = defineComponent({
      setup() {
        const entries = usePresenceGroup(toasts, (toast) => toast.id, { runner, initial: false });
        return () =>
          h("ol", entries.value.map((entry) => h("li", { key: entry.key, ref: entry.ref, "data-id": entry.value.id }, entry.key)));
      },
    });
    const wrapper = mount(Toasts, { attachTo: document.body });
    const rendered = (): string[] =>
      [...(wrapper.element as HTMLElement).querySelectorAll<HTMLElement>("li")].map((li) => `${li.dataset.id}:${li.getAttribute("data-state")}`);
    await nextTick();
    expect(rendered()).toEqual(["a:open", "b:open", "c:open"]);
    expect(runs).toEqual([]);

    toasts.value = [{ id: "d" }, { id: "a" }, { id: "c" }];
    await nextTick();
    await nextTick();
    expect(rendered()).toEqual(["d:entering", "a:open", "b:exiting", "c:open"]);
    const exit = runs.find((run) => run.phase === "exiting")!;
    expect((exit.el as HTMLElement).dataset.id).toBe("b");

    await finish(exit);
    expect(rendered()).toEqual(["d:entering", "a:open", "c:open"]);
    await finish(runs.find((run) => run.phase === "entering"));
    expect(rendered()).toEqual(["d:open", "a:open", "c:open"]);
    wrapper.unmount();
  });
});
