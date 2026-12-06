// The headless primitives for the Popover, ColorPicker and Toast batch.
//
// The adapter suites (packages/react/test and packages/solid/test) are the fuller
// ones — they cover the elements and the platform helpers. This file pins the
// kernel contract those suites build on: state, the api, the part attributes and
// the timers, without an adapter in the way.

import { describe, expect, it, vi } from "vite-plus/test";
import { popoverPrimitive } from "../src/primitives/popover";
import { colorPickerPrimitive } from "../src/primitives/color-picker";
import { toastPrimitive } from "../src/primitives/toast";
import type { ToastMessage, ToastSchedule } from "../src/primitives/toast";

describe("popover primitive", () => {
  it("starts closed, exposes the panel as the root and hides it", () => {
    const instance = popoverPrimitive({});
    const root = instance.part("root");
    expect(root?.tag).toBe("div");
    expect(root?.attrs["data-state"]).toBe("closed");
    expect(root?.attrs["data-slot"]).toBe("popover-content");
    expect(root?.attrs["hidden"]).toBe(true);
    expect(root?.attrs["role"]).toBeUndefined();
    expect(root?.attrs["tabindex"]).toBe(-1);
    expect(instance.api.isOpen()).toBe(false);
  });

  it("opens, reports once and closes again", () => {
    const onOpenChange = vi.fn();
    const instance = popoverPrimitive({ onOpenChange, label: "Filters" });
    instance.api.open();
    expect(instance.api.isOpen()).toBe(true);
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    expect(instance.part("root")?.attrs["role"]).toBe("dialog");
    expect(instance.part("root")?.attrs["aria-label"]).toBe("Filters");
    expect(instance.part("root")?.attrs["hidden"]).toBeUndefined();

    instance.api.open();
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    instance.api.close();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(instance.part("root")?.attrs["data-state"]).toBe("closed");
  });

  it("holds the phase the adapter reports", () => {
    const instance = popoverPrimitive({ defaultOpen: true });
    instance.api.close();
    instance.api.setPhase("exiting");
    expect(instance.part("root")?.attrs["data-ending-style"]).toBe("");
    expect(instance.part("root")?.attrs["inert"]).toBe(true);
    expect(instance.part("root")?.state["showing"]).toBe(true);
    instance.api.setPhase("idle");
    expect(instance.part("root")?.attrs["hidden"]).toBe(true);
  });

  it("is a veto: no opens, a reconcile that closes and reports once", () => {
    const onOpenChange = vi.fn();
    const instance = popoverPrimitive({ defaultOpen: true, onOpenChange });
    expect(instance.api.isOpen()).toBe(true);

    instance.update({ disabled: true });
    instance.api.reconcile();
    expect(instance.api.isOpen()).toBe(false);
    expect(instance.part("root")?.attrs["data-state"]).toBe("closed");
    expect(instance.part("root")?.attrs["data-disabled"]).toBe("");
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);

    // A second reconcile reports nothing new.
    instance.api.reconcile();
    expect(onOpenChange).toHaveBeenCalledTimes(1);

    instance.api.open();
    instance.api.toggle();
    expect(instance.api.isOpen()).toBe(false);
    expect(onOpenChange).toHaveBeenCalledTimes(1);
  });

  it("follows a controlled value and reports a gesture without applying it", () => {
    const onOpenChange = vi.fn();
    const instance = popoverPrimitive({ open: false, onOpenChange });
    instance.api.open();
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    expect(instance.part("root")?.attrs["data-state"]).toBe("closed");
    instance.update({ open: true });
    expect(instance.part("root")?.attrs["data-state"]).toBe("open");
  });
});

describe("color-picker primitive", () => {
  it("starts on the default colour and exposes the whole shape's parts", () => {
    const instance = colorPickerPrimitive({ defaultValue: "#ff0000", label: "Accent" });
    expect(instance.api.value()).toBe("#ff0000");
    const root = instance.part("root");
    expect(root?.attrs["data-color"]).toBe("#ff0000");
    expect(root?.attrs["data-state"]).toBe("closed");
    expect(instance.part("trigger")?.attrs["aria-label"]).toBe("Accent");
    expect(instance.part("trigger")?.attrs["aria-expanded"]).toBe("false");
    expect(instance.part("trigger-swatch")?.attrs["style"]).toContain("#ff0000");
    expect(instance.part("value")?.state["text"]).toBe("#ff0000");
    expect(instance.part("panel")?.attrs["hidden"]).toBe(true);
    // The composed-only parts do not exist in the whole shape.
    expect(instance.part("swatch")).toBeUndefined();
    expect(instance.part("alpha-slider")).toBeUndefined();
    expect(instance.part("channel-input", 0)).toBeUndefined();
  });

  it("commits an HSV colour and reports the hex, once per change", () => {
    const onChange = vi.fn();
    const instance = colorPickerPrimitive({ defaultValue: "#ff0000", onChange });
    instance.api.commit({ h: 120, s: 1, v: 1, a: 1 });
    expect(instance.api.value()).toBe("#00ff00");
    expect(onChange).toHaveBeenCalledWith("#00ff00", expect.objectContaining({ reason: "imperative" }));

    // The same colour again is not a change.
    instance.api.commit({ h: 120, s: 1, v: 1, a: 1 });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("keeps the hue when the hex does not move (End at 360)", () => {
    const instance = colorPickerPrimitive({ defaultValue: "#ff0000" });
    const slider = instance.part("slider");
    slider?.on.keydown?.(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    expect(instance.get()).toMatchObject({ value: "#ff0000" });
    expect(instance.api.getHsv().h).toBe(360);
    expect(instance.part("slider")?.attrs["aria-valuenow"]).toBe(360);
  });

  it("steps the square and the hue from the keyboard", () => {
    const instance = colorPickerPrimitive({ defaultValue: "#ff0000" });
    instance.part("area")?.on.keydown?.(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }),
    );
    expect(instance.api.getHsv().s).toBe(0.99);
    instance.part("slider")?.on.keydown?.(
      new KeyboardEvent("keydown", { key: "ArrowRight", shiftKey: true, bubbles: true }),
    );
    expect(Math.round(instance.api.getHsv().h)).toBe(10);
  });

  it("writes an rgb channel and keeps the others", () => {
    const instance = colorPickerPrimitive({ defaultValue: "#000000" });
    instance.api.setChannel("red", 255);
    expect(instance.api.value()).toBe("#ff0000");
    instance.api.setChannel("blue", 255);
    expect(instance.api.value()).toBe("#ff00ff");
  });

  it("follows a controlled value through update and refuses edits while disabled", () => {
    const onChange = vi.fn();
    const instance = colorPickerPrimitive({ value: "#ff0000", onChange });
    instance.update({ value: "#00ff00" });
    expect(instance.api.value()).toBe("#00ff00");
    expect(instance.part("root")?.attrs["data-color"]).toBe("#00ff00");

    instance.update({ value: "#00ff00", disabled: true });
    instance.api.commit({ h: 0, s: 1, v: 1, a: 1 });
    expect(instance.api.value()).toBe("#00ff00");
    expect(onChange).not.toHaveBeenCalled();
    expect(instance.part("input")?.attrs["disabled"]).toBe(true);
  });

  it("opens and closes, and renders the composed parts with indexed addresses", () => {
    const instance = colorPickerPrimitive({
      parts: true,
      defaultValue: "#ff0000",
      presets: ["#0000ff", "#00ff00"],
      label: "Accent",
    });
    const root = instance.part("root");
    expect(root?.attrs["role"]).toBe("group");
    expect(root?.attrs["aria-label"]).toBe("Accent");
    expect(instance.part("panel")).toBeUndefined();
    expect(instance.part("swatch")?.attrs["role"]).toBe("img");
    expect(instance.part("alpha-slider")?.attrs["aria-label"]).toBe("Alpha");
    expect(instance.part("channel-input", 1)?.attrs["data-channel"]).toBe("green");
    expect(instance.part("channel-input", 3)?.attrs["data-channel"]).toBe("alpha");
    expect(instance.part("channel-input", 4)).toBeUndefined();
    expect(instance.part("swatch-item", 1)?.attrs["data-preset"]).toBe("#00ff00");
    // The current colour marks its preset.
    expect(instance.part("swatch-item", 0)?.attrs["data-selected"]).toBeUndefined();
    expect(instance.part("swatch-item", 2)).toBeUndefined();

    instance.api.open();
    expect(instance.api.isOpen()).toBe(true);
    instance.api.toggle();
    expect(instance.api.isOpen()).toBe(false);
  });

  it("commits a preset press through the indexed part", () => {
    const onChange = vi.fn();
    const instance = colorPickerPrimitive({
      parts: true,
      presets: ["#0000ff"],
      onChange,
    });
    instance.part("swatch-item", 0)?.on.click?.(new Event("click"));
    expect(onChange).toHaveBeenCalledWith("#0000ff", expect.objectContaining({ reason: "item-press" }));
  });
});

describe("toast primitive", () => {
  const message = (overrides: Partial<ToastMessage> = {}): ToastMessage => ({
    id: "one",
    title: "Saved",
    ...overrides,
  });

  interface Scheduled {
    readonly run: () => void;
    readonly ms: number;
    cancelled: boolean;
  }

  function scheduler(): { schedule: ToastSchedule; scheduled: Scheduled[] } {
    const scheduled: Scheduled[] = [];
    return {
      scheduled,
      schedule: (run, ms) => {
        const entry: Scheduled = { run, ms, cancelled: false };
        scheduled.push(entry);
        return {
          cancel() {
            entry.cancelled = true;
          },
        };
      },
    };
  }

  it("renders a labelled region and one item per message", () => {
    const instance = toastPrimitive({
      messages: [message({ id: "a" }), message({ id: "b", title: "Later", status: "error" })],
    });
    const root = instance.part("root");
    expect(root?.attrs["role"]).toBe("region");
    expect(root?.attrs["aria-label"]).toBe("Notifications");
    expect(root?.attrs["data-position"]).toBe("bottom-right");
    expect(instance.part("toast", 0)?.attrs["data-id"]).toBe("a");
    expect(instance.part("toast", 0)?.attrs["data-front"]).toBe("");
    expect(instance.part("toast", 1)?.attrs["role"]).toBe("alert");
    expect(instance.part("toast", 2)).toBeUndefined();
    expect(instance.part("title", 1)?.state["label"]).toBeUndefined();
    expect(instance.part("close", 0)?.attrs["aria-label"]).toBe("Dismiss");
  });

  it("dismisses once, snapshots the message and reports it", () => {
    const onDismiss = vi.fn();
    const instance = toastPrimitive({ messages: [message()], onDismiss });
    instance.api.dismiss("one");
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledWith("one");
    const item = instance.part("toast", 0);
    expect(item?.attrs["data-state"]).toBe("closed");
    expect(item?.attrs["inert"]).toBe(true);
    // The closing node keeps its chrome (it is the snapshot the exit fades);
    // `inert` is what takes it out of the tree.
    expect(instance.part("close", 0)).toBeDefined();

    instance.api.dismiss("one");
    expect(onDismiss).toHaveBeenCalledTimes(1);

    instance.api.settle("one");
    expect(instance.part("toast", 0)).toBeUndefined();
  });

  it("prunes a dismissed id the host removed, so it can show again", () => {
    const instance = toastPrimitive({ messages: [message()] });
    instance.api.dismiss("one");
    instance.update({ messages: [] });
    expect(instance.get().dismissed.size).toBe(0);
    instance.update({ messages: [message()] });
    expect(instance.part("toast", 0)?.attrs["data-state"]).toBe("open");
  });

  it("schedules a duration through the injected clock, once", () => {
    const { schedule, scheduled } = scheduler();
    const onDismiss = vi.fn();
    const instance = toastPrimitive({ messages: [message({ duration: 1000 })], schedule, onDismiss });
    instance.api.reconcile();
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]?.ms).toBe(1000);
    instance.api.reconcile();
    expect(scheduled).toHaveLength(1);

    scheduled[0]?.run();
    expect(onDismiss).toHaveBeenCalledWith("one");
    expect(instance.part("toast", 0)?.attrs["data-state"]).toBe("closed");
  });

  it("cancels a timer when the message leaves and when the api is cancelled", () => {
    const { schedule, scheduled } = scheduler();
    const instance = toastPrimitive({ messages: [message({ duration: 1000 })], schedule });
    instance.api.reconcile();
    instance.update({ messages: [] });
    instance.api.reconcile();
    expect(scheduled[0]?.cancelled).toBe(true);

    const second = scheduler();
    const other = toastPrimitive({ messages: [message({ duration: 1000 })], schedule: second.schedule });
    other.api.reconcile();
    other.api.cancel();
    expect(second.scheduled[0]?.cancelled).toBe(true);
  });

  it("banks the remainder on pointerenter and resumes it on pointerleave", () => {
    let clock = 1000;
    const { schedule, scheduled } = scheduler();
    const instance = toastPrimitive({
      messages: [message({ duration: 4000 })],
      schedule,
      now: () => clock,
    });
    instance.api.reconcile();
    clock += 2000;
    instance.api.pointerEnter();
    expect(scheduled[0]?.cancelled).toBe(true);
    expect(instance.part("root")?.attrs["data-expanded"]).toBe("");
    clock += 5000;
    instance.api.pointerLeave();
    expect(scheduled).toHaveLength(2);
    expect(scheduled[1]?.ms).toBe(2000);
  });

  it("keeps a pause while either pointer or focus remains", () => {
    let clock = 0;
    const { schedule, scheduled } = scheduler();
    const instance = toastPrimitive({
      messages: [message({ duration: 2000 })],
      schedule,
      now: () => clock,
    });
    instance.api.reconcile();
    instance.api.pointerEnter();
    instance.api.focusEnter();
    instance.api.pointerLeave();
    expect(scheduled).toHaveLength(1);
    instance.api.focusLeave(false);
    expect(scheduled).toHaveLength(2);
  });

  it("renders the action, its ring and a clamped progress bar", () => {
    const onAction = vi.fn();
    const instance = toastPrimitive({
      messages: [
        message({ id: "undo", action: { label: "Undo" }, duration: 5000, progress: 1.7 }),
      ],
      onAction,
    });
    expect(instance.part("action", 0)?.state["label"]).toBe("Undo");
    expect(instance.part("timer-ring", 0)?.attrs["data-part"]).toBe("timer-ring");
    expect(instance.part("timer-ring-fill", 0)?.attrs["style"]).toContain("5000ms");
    const progress = instance.part("progress", 0);
    expect(progress?.attrs["aria-valuenow"]).toBe("100");
    expect(instance.part("progress-fill", 0)?.attrs["style"]).toContain("100%");

    instance.part("action", 0)?.on.click?.(new Event("click"));
    expect(onAction).toHaveBeenCalledWith("undo");
  });
});
