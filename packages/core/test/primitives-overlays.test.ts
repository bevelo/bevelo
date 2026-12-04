// The overlay kernel of batch B12: tooltip, hover-card and loader on
// definePrimitive.
//
// These tests drive the primitives directly — no React, no Solid — because the
// primitive is where the policy lives: the delays, the one-pending-timer rule,
// the hover gate, the controlled fold, the phase hooks, and the loader's
// minimum-visible time. The adapters are tested where the elements are (React's
// compound-overlays/slots/primitives-behaviour tests already cover the tooltip
// and loader behaviour end to end and must keep passing).
//
// The clocks are injected everywhere, so no test waits for a real timer.

import { describe, expect, it, vi } from "vite-plus/test";
import { hoverCardPrimitive } from "../src/primitives/hover-card";
import { loaderPrimitive, loaderPrimitiveDelay } from "../src/primitives/loader";
import {
  delayOf,
  resolveSchedule,
  scheduleWithTimeout,
  tooltipPrimitive,
} from "../src/primitives/tooltip";
import type { Schedule } from "../src/primitives/tooltip";

interface ManualScheduler {
  schedule: Schedule;
  jobs: { run: () => void; delay: number; cancelled: boolean }[];
  pending(): { run: () => void; delay: number; cancelled: boolean }[];
}

/** A clock the test owns: nothing runs until the test says so. */
function manualScheduler(): ManualScheduler {
  const jobs: { run: () => void; delay: number; cancelled: boolean }[] = [];
  return {
    jobs,
    schedule(run, delay) {
      const job = { run, delay, cancelled: false };
      jobs.push(job);
      return {
        cancel() {
          job.cancelled = true;
        },
      };
    },
    pending() {
      return jobs.filter((job) => !job.cancelled);
    },
  };
}

describe("schedule helpers", () => {
  it("clamps a delay to a usable number", () => {
    expect(delayOf(120)).toBe(120);
    expect(delayOf(-1)).toBe(0);
    expect(delayOf(Number.NaN)).toBe(0);
    expect(delayOf(undefined)).toBe(0);
  });

  it("falls back to the setTimeout scheduler", () => {
    expect(resolveSchedule(undefined)).toBe(scheduleWithTimeout);
  });

  it("schedules and cancels through the default scheduler", async () => {
    let called = 0;
    const handle = scheduleWithTimeout(() => {
      called += 1;
    }, 0);
    expect(called).toBe(0);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(called).toBe(1);
    handle.cancel();
    const second = scheduleWithTimeout(() => {
      called += 1;
    }, 0);
    second.cancel();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(called).toBe(1);
  });
});

describe("tooltipPrimitive rendering", () => {
  it("renders a hidden role=tooltip with a generated id and no tab stop", () => {
    const instance = tooltipPrimitive({ label: "Copy to clipboard" });
    const root = instance.part("root");
    expect(root?.tag).toBe("div");
    expect(root?.attrs["role"]).toBe("tooltip");
    expect(root?.attrs["data-slot"]).toBe("tooltip-content");
    expect(root?.attrs["data-state"]).toBe("closed");
    expect(root?.attrs["hidden"]).toBe(true);
    expect(String(root?.attrs["id"])).toMatch(/^bevelo-tooltip-\d+$/u);
    expect(root?.attrs).not.toHaveProperty("tabindex");
    expect(instance.api.isOpen()).toBe(false);
    // The content slot is always rendered, so a portal target exists before the
    // tooltip ever opens and the host's nodes survive an open/close cycle.
    const content = instance.part("content");
    expect(content?.attrs["data-slot"]).toBe("content");
    instance.dispose();
  });

  it("uses the host id, and the id seed when given", () => {
    const host = tooltipPrimitive({ id: "help-bubble" });
    expect(host.part("root")?.attrs["id"]).toBe("help-bubble");
    host.dispose();

    const seeded = tooltipPrimitive({ idSeed: "r3" });
    expect(seeded.part("root")?.attrs["id"]).toBe("bevelo-tooltip-r3");
    seeded.dispose();
  });

  it("generates a different id for every instance", () => {
    const first = tooltipPrimitive({});
    const second = tooltipPrimitive({});
    expect(first.part("root")?.attrs["id"]).not.toBe(second.part("root")?.attrs["id"]);
    first.dispose();
    second.dispose();
  });

  it("renders the phase hooks the adapter reports", () => {
    const instance = tooltipPrimitive({ defaultOpen: true });
    instance.api.setPhase("entering");
    let attrs = instance.part("root")?.attrs ?? {};
    expect(attrs["data-starting-style"]).toBe("");
    expect(attrs["data-ending-style"]).toBeUndefined();
    expect(attrs["inert"]).toBeUndefined();

    instance.api.setPhase("exiting");
    attrs = instance.part("root")?.attrs ?? {};
    expect(attrs["data-starting-style"]).toBeUndefined();
    expect(attrs["data-ending-style"]).toBe("");
    // A closing bubble is out of the accessibility tree even while it fades; it
    // is not hidden, because the stylesheet has to animate it.
    expect(attrs["inert"]).toBe("");
    expect(attrs["hidden"]).toBeUndefined();

    instance.api.setPhase("idle");
    instance.api.close();
    attrs = instance.part("root")?.attrs ?? {};
    expect(attrs["hidden"]).toBe(true);
    instance.dispose();
  });
});

describe("tooltipPrimitive delays", () => {
  it("waits delayDuration before opening and reports once", () => {
    const clock = manualScheduler();
    const onOpenChange = vi.fn();
    const instance = tooltipPrimitive({ label: "Help", schedule: clock.schedule, onOpenChange });
    instance.api.show();
    expect(instance.api.isOpen()).toBe(false);
    expect(clock.jobs).toHaveLength(1);
    expect(clock.jobs[0]?.delay).toBe(400);
    expect(onOpenChange).not.toHaveBeenCalled();

    clock.jobs[0]?.run();
    expect(instance.api.isOpen()).toBe(true);
    expect(instance.part("root")?.attrs["data-state"]).toBe("open");
    expect(instance.part("root")?.attrs["hidden"]).toBeUndefined();
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(true, { reason: "imperative" });
    instance.dispose();
  });

  it("waits closeDelay before closing", () => {
    const clock = manualScheduler();
    const onOpenChange = vi.fn();
    const instance = tooltipPrimitive({
      defaultOpen: true,
      schedule: clock.schedule,
      onOpenChange,
    });
    instance.api.hide();
    expect(instance.api.isOpen()).toBe(true);
    expect(clock.jobs[0]?.delay).toBe(100);
    clock.jobs[0]?.run();
    expect(instance.api.isOpen()).toBe(false);
    expect(onOpenChange).toHaveBeenLastCalledWith(false, { reason: "imperative" });
    instance.dispose();
  });

  it("honours custom delays", () => {
    const clock = manualScheduler();
    const instance = tooltipPrimitive({
      schedule: clock.schedule,
      delayDuration: 50,
      closeDelay: 75,
    });
    instance.api.show();
    expect(clock.jobs[0]?.delay).toBe(50);
    clock.jobs[0]?.run();
    instance.api.hide();
    expect(clock.jobs[1]?.delay).toBe(75);
    instance.dispose();
  });

  it("keeps one pending delay: show replaces a pending close and hide a pending open", () => {
    const clock = manualScheduler();
    const instance = tooltipPrimitive({ schedule: clock.schedule });
    instance.api.show();
    instance.api.hide();
    expect(clock.jobs[0]?.cancelled).toBe(true);
    expect(clock.pending()).toHaveLength(0);
    instance.dispose();

    const open = tooltipPrimitive({ defaultOpen: true, schedule: clock.schedule });
    open.api.hide();
    open.api.show();
    expect(clock.jobs[1]?.cancelled).toBe(true);
    expect(open.api.isOpen()).toBe(true);
    open.dispose();
  });

  it("does not schedule when shown twice or hidden while closed", () => {
    const clock = manualScheduler();
    const onOpenChange = vi.fn();
    const instance = tooltipPrimitive({
      defaultOpen: true,
      schedule: clock.schedule,
      onOpenChange,
    });
    instance.api.show();
    expect(clock.jobs).toHaveLength(0);
    expect(onOpenChange).not.toHaveBeenCalled();
    instance.dispose();

    const closed = tooltipPrimitive({ schedule: clock.schedule });
    closed.api.hide();
    expect(clock.jobs).toHaveLength(0);
    expect(closed.api.isOpen()).toBe(false);
    closed.dispose();
  });

  it("cancels a pending delay on cancel() and stops responding", () => {
    const clock = manualScheduler();
    const instance = tooltipPrimitive({ schedule: clock.schedule });
    instance.api.show();
    const job = clock.jobs[0];
    instance.api.cancel();
    expect(job?.cancelled).toBe(true);
    job?.run();
    expect(instance.api.isOpen()).toBe(false);
    instance.dispose();
  });
});

describe("tooltipPrimitive hover gate and controlled open", () => {
  it("does not open when the adapter reports that the device cannot hover", () => {
    const clock = manualScheduler();
    const onOpenChange = vi.fn();
    const instance = tooltipPrimitive({
      schedule: clock.schedule,
      onOpenChange,
      canHover: () => false,
    });
    instance.api.show();
    expect(clock.jobs).toHaveLength(0);
    expect(instance.api.isOpen()).toBe(false);
    expect(onOpenChange).not.toHaveBeenCalled();
    instance.dispose();
  });

  it("still follows a controlled open on a device that cannot hover", () => {
    const instance = tooltipPrimitive({ open: false, canHover: () => false });
    instance.update({ open: true });
    expect(instance.api.isOpen()).toBe(true);
    expect(instance.part("root")?.attrs["data-state"]).toBe("open");
    instance.dispose();
  });

  it("reports the gesture without writing a controlled value", () => {
    const clock = manualScheduler();
    const onOpenChange = vi.fn();
    const instance = tooltipPrimitive({
      open: false,
      schedule: clock.schedule,
      onOpenChange,
    });
    instance.api.show();
    clock.jobs[0]?.run();
    // The host's value is the truth: the bubble stays closed until the host
    // sends a new one, but the request reached the callback.
    expect(onOpenChange).toHaveBeenCalledWith(true, { reason: "imperative" });
    expect(instance.api.isOpen()).toBe(false);
    instance.update({ open: true });
    expect(instance.part("root")?.attrs["data-state"]).toBe("open");
    instance.dispose();
  });

  it("closes immediately through the Escape dismissal", () => {
    const clock = manualScheduler();
    const onOpenChange = vi.fn();
    const instance = tooltipPrimitive({
      defaultOpen: true,
      schedule: clock.schedule,
      onOpenChange,
    });
    instance.api.close();
    expect(clock.jobs).toHaveLength(0);
    expect(instance.api.isOpen()).toBe(false);
    expect(onOpenChange).toHaveBeenLastCalledWith(false, { reason: "escape-key" });
    instance.dispose();
  });
});

describe("hoverCardPrimitive", () => {
  it("renders a hidden group panel with its label and no content part", () => {
    const instance = hoverCardPrimitive({ label: "Ada Lovelace" });
    const root = instance.part("root");
    expect(root?.tag).toBe("div");
    expect(root?.attrs["role"]).toBe("group");
    expect(root?.attrs["data-slot"]).toBe("hover-card-content");
    expect(root?.attrs["aria-label"]).toBe("Ada Lovelace");
    expect(root?.attrs["data-state"]).toBe("closed");
    expect(root?.attrs["hidden"]).toBe(true);
    expect(root?.attrs["aria-modal"]).toBeUndefined();
    expect(instance.part("content")).toBeUndefined();
    expect(instance.api.isOpen()).toBe(false);
    instance.dispose();
  });

  it("opens after openDelay and clears hidden", () => {
    const clock = manualScheduler();
    const onOpenChange = vi.fn();
    const instance = hoverCardPrimitive({ label: "Ada", schedule: clock.schedule, onOpenChange });
    instance.api.show();
    expect(clock.jobs[0]?.delay).toBe(300);
    expect(instance.part("root")?.attrs["hidden"]).toBe(true);
    clock.jobs[0]?.run();
    expect(instance.part("root")?.attrs["hidden"]).toBeUndefined();
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: expect.any(String) }));
    instance.dispose();
  });

  it("keeps showing while it exits, and stops when the phase settles", () => {
    const instance = hoverCardPrimitive({ defaultOpen: true });
    instance.api.hide();
    expect(instance.part("root")?.state).toMatchObject({ open: true, showing: true });

    instance.api.close();
    const closing = instance.part("root");
    expect(closing?.state).toMatchObject({ open: false, showing: false });
    expect(closing?.attrs["hidden"]).toBe(true);

    // The adapter reports the exit it observed; the card keeps its content and
    // stays out of the accessibility tree for the length of the animation.
    instance.api.setPhase("exiting");
    const exiting = instance.part("root");
    expect(exiting?.state).toMatchObject({ open: false, showing: true });
    expect(exiting?.attrs["hidden"]).toBeUndefined();
    expect(exiting?.attrs["inert"]).toBe("");
    expect(exiting?.attrs["data-ending-style"]).toBe("");

    instance.api.setPhase("idle");
    expect(instance.part("root")?.state).toMatchObject({ showing: false });
    expect(instance.part("root")?.attrs["hidden"]).toBe(true);
    instance.dispose();
  });

  it("uses its own default delays and honours custom ones", () => {
    const clock = manualScheduler();
    const instance = hoverCardPrimitive({ schedule: clock.schedule });
    instance.api.show();
    expect(clock.jobs[0]?.delay).toBe(300);
    clock.jobs[0]?.run();
    instance.api.hide();
    expect(clock.jobs[1]?.delay).toBe(150);
    instance.dispose();

    const custom = hoverCardPrimitive({ schedule: clock.schedule, openDelay: 30, closeDelay: 40 });
    custom.api.show();
    expect(clock.jobs[2]?.delay).toBe(30);
    custom.dispose();
  });

  it("does not open on a device that cannot hover, and follows a controlled open", () => {
    const clock = manualScheduler();
    const instance = hoverCardPrimitive({ schedule: clock.schedule, canHover: () => false });
    instance.api.show();
    expect(clock.jobs).toHaveLength(0);
    instance.dispose();

    const controlled = hoverCardPrimitive({ open: false, canHover: () => false });
    controlled.update({ open: true });
    expect(controlled.part("root")?.attrs["data-state"]).toBe("open");
    controlled.dispose();
  });

  it("reports a controlled gesture and closes on the Escape dismissal", () => {
    const clock = manualScheduler();
    const onOpenChange = vi.fn();
    const instance = hoverCardPrimitive({
      open: false,
      schedule: clock.schedule,
      onOpenChange,
    });
    instance.api.show();
    clock.jobs[0]?.run();
    expect(onOpenChange).toHaveBeenCalledWith(true, expect.objectContaining({ reason: expect.any(String) }));
    expect(instance.api.isOpen()).toBe(false);
    instance.dispose();

    const open = hoverCardPrimitive({ defaultOpen: true });
    open.api.close();
    expect(open.api.isOpen()).toBe(false);
    open.dispose();
  });
});

describe("loaderPrimitiveDelay", () => {
  it("never waits a negative or unusable number", () => {
    expect(loaderPrimitiveDelay(300)).toBe(300);
    expect(loaderPrimitiveDelay(-1)).toBe(0);
    expect(loaderPrimitiveDelay(Number.NaN)).toBe(0);
  });
});

describe("loaderPrimitive", () => {
  it("stays idle and silent until the host says loading", () => {
    const instance = loaderPrimitive({});
    expect(instance.get().state).toBe("idle");
    expect(instance.api.visible).toBe(false);
    expect(instance.part("spinner")).toBeUndefined();
    expect(instance.part("label")).toBeUndefined();
    expect(instance.part("status")?.attrs["role"]).toBe("status");
    expect(instance.part("status")?.attrs["aria-live"]).toBe("polite");
    instance.dispose();
  });

  it("arms the delay without painting anything yet", () => {
    const clock = manualScheduler();
    const onVisibleChange = vi.fn();
    const instance = loaderPrimitive({
      loading: true,
      schedule: clock.schedule,
      onVisibleChange,
    });
    instance.api.syncLoading();
    expect(instance.get().state).toBe("waiting");
    expect(instance.part("root")?.attrs["data-state"]).toBe("waiting");
    expect(instance.part("root")?.attrs["data-visible"]).toBeUndefined();
    expect(clock.jobs).toHaveLength(1);
    expect(clock.jobs[0]?.delay).toBe(300);
    expect(onVisibleChange).not.toHaveBeenCalled();
    instance.dispose();
  });

  it("paints the spinner and the label once the delay elapses", () => {
    const clock = manualScheduler();
    const onVisibleChange = vi.fn();
    const instance = loaderPrimitive({
      loading: true,
      schedule: clock.schedule,
      onVisibleChange,
    });
    instance.api.syncLoading();
    clock.jobs[0]?.run();
    expect(instance.api.visible).toBe(true);
    expect(instance.part("root")?.attrs["data-state"]).toBe("shown");
    expect(instance.part("root")?.attrs["data-visible"]).toBe("");
    expect(instance.part("spinner")?.attrs["data-slot"]).toBe("spinner");
    expect(instance.part("label")?.attrs["data-slot"]).toBe("loader-label");
    expect(onVisibleChange).toHaveBeenCalledWith(true);
    instance.dispose();
  });

  it("shows immediately when the delay is zero or unusable", () => {
    for (const delay of [0, -40, Number.NaN]) {
      const clock = manualScheduler();
      const instance = loaderPrimitive({ loading: true, delay, schedule: clock.schedule });
      instance.api.syncLoading();
      expect(instance.api.visible).toBe(true);
      expect(clock.jobs).toHaveLength(0);
      instance.dispose();
    }
  });

  it("calls the wait off when the work finishes during the delay", () => {
    const clock = manualScheduler();
    const onVisibleChange = vi.fn();
    const instance = loaderPrimitive({
      loading: true,
      schedule: clock.schedule,
      onVisibleChange,
    });
    instance.api.syncLoading();
    instance.update({ loading: false });
    instance.api.syncLoading();
    expect(clock.jobs[0]?.cancelled).toBe(true);
    expect(instance.get().state).toBe("idle");
    expect(onVisibleChange).not.toHaveBeenCalled();
    instance.dispose();
  });

  it("honours the minimum visible time and reports when it stops", () => {
    let clock = 1_000;
    const scheduler = manualScheduler();
    const onVisibleChange = vi.fn();
    const instance = loaderPrimitive({
      loading: true,
      delay: 0,
      minDuration: 500,
      now: () => clock,
      schedule: scheduler.schedule,
      onVisibleChange,
    });
    instance.api.syncLoading();
    expect(onVisibleChange).toHaveBeenLastCalledWith(true);

    // 100ms later the work finishes; 400ms of the minimum are left.
    clock += 100;
    instance.update({ loading: false });
    instance.api.syncLoading();
    expect(instance.api.visible).toBe(true);
    expect(scheduler.jobs[0]?.delay).toBe(400);
    scheduler.jobs[0]?.run();
    expect(instance.api.visible).toBe(false);
    expect(onVisibleChange).toHaveBeenLastCalledWith(false);
    instance.dispose();
  });

  it("hides at once when the minimum has already passed", () => {
    let clock = 1_000;
    const scheduler = manualScheduler();
    const onVisibleChange = vi.fn();
    const instance = loaderPrimitive({
      loading: true,
      delay: 0,
      minDuration: 100,
      now: () => clock,
      schedule: scheduler.schedule,
      onVisibleChange,
    });
    instance.api.syncLoading();
    clock += 250;
    instance.update({ loading: false });
    instance.api.syncLoading();
    expect(scheduler.jobs).toHaveLength(0);
    expect(instance.api.visible).toBe(false);
    expect(onVisibleChange).toHaveBeenLastCalledWith(false);
    instance.dispose();
  });

  it("does not report a second appearance when a re-render repeats the same loading", () => {
    const clock = manualScheduler();
    const onVisibleChange = vi.fn();
    const instance = loaderPrimitive({
      loading: true,
      delay: 0,
      schedule: clock.schedule,
      onVisibleChange,
    });
    instance.api.syncLoading();
    instance.api.syncLoading();
    instance.update({ label: "Still saving" });
    instance.api.syncLoading();
    expect(onVisibleChange).toHaveBeenCalledTimes(1);
    instance.dispose();
  });

  it("re-arms after a teardown instead of staying silent", () => {
    const clock = manualScheduler();
    const instance = loaderPrimitive({ loading: true, schedule: clock.schedule });
    instance.api.syncLoading();
    instance.api.cancel();
    expect(clock.jobs[0]?.cancelled).toBe(true);
    instance.api.syncLoading();
    expect(clock.jobs).toHaveLength(2);
    expect(clock.jobs[1]?.cancelled).toBe(false);
    instance.dispose();
  });

  it("carries the size on the root and the spinner, and drops the label when empty", () => {
    const instance = loaderPrimitive({ loading: true, delay: 0, size: "sm", label: "" });
    instance.api.syncLoading();
    expect(instance.part("root")?.attrs["data-size"]).toBe("sm");
    expect(instance.part("spinner")?.attrs["data-size"]).toBe("sm");
    expect(instance.part("label")).toBeUndefined();
    instance.dispose();
  });
});
