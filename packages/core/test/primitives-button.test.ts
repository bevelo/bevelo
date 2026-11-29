// The button family's primitive contract: the machine, the alias, the two
// attribute renders, and the structural parts of an icon button, an input group
// and a button group. These are kernel tests — no adapter, no host elements.
//
// The legacy component tests (button.test.ts, icon-button.test.ts,
// input-group.test.ts) stay green beside these: they cover the view for
// Vue/Svelte/Web, and the two implementations are expected to agree on the
// attributes both publish.

import { describe, expect, it, vi } from "vite-plus/test";
import {
  buttonPrimitive,
  buttonGroupPrimitive,
  iconButtonPrimitive,
  inputGroupPrimitive,
} from "../src/primitives/button";

function click(): Event {
  return new Event("click", { bubbles: true, cancelable: true });
}

function key(keyName: string): KeyboardEvent {
  return new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true });
}

describe("buttonPrimitive: the machine", () => {
  it("publishes the composed render by default", () => {
    const instance = buttonPrimitive({});
    const root = instance.part("root");
    expect(root?.tag).toBe("button");
    expect(root?.attrs["type"]).toBe("button");
    expect(root?.attrs["data-slot"]).toBe("button");
    expect(root?.attrs["data-state"]).toBe("idle");
    expect(root?.attrs["data-variant"]).toBe("secondary");
    expect(root?.attrs["disabled"]).toBeUndefined();
    expect(root?.attrs["aria-disabled"]).toBeUndefined();
    expect(root?.attrs["aria-busy"]).toBeUndefined();
    expect(root?.attrs["data-pending"]).toBeUndefined();
  });

  it("calls onClick once with the event and its source", () => {
    const onClick = vi.fn();
    const instance = buttonPrimitive({ onClick });
    instance.part("root")!.on.click!(click());
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0]?.[1]).toEqual({ event: expect.anything(), source: "mouse" });
    // A synchronous handler settles in the same gesture: the button is idle
    // again, not stuck pending.
    expect(instance.get().status).toBe("idle");
    expect(instance.part("root")?.attrs["data-state"]).toBe("idle");
  });

  it("folds onPress onto onClick: either name is one call, and both names call once", () => {
    const onPress = vi.fn();
    const pressed = buttonPrimitive({ onPress });
    pressed.part("root")!.on.click!(click());
    expect(onPress).toHaveBeenCalledTimes(1);

    const onClick = vi.fn();
    const both = vi.fn();
    const instance = buttonPrimitive({ onClick, onPress: both });
    instance.part("root")!.on.click!(click());
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(both).not.toHaveBeenCalled();
    // The alias holds the canonical handler, which is what the kernel's fold promises.
    expect(instance.options().onPress).toBe(onClick);
  });

  it("reports a keyboard press and claims the key on a plain button", () => {
    const onClick = vi.fn();
    const instance = buttonPrimitive({ onClick });
    const event = key("Enter");
    instance.part("root")!.on.keydown!(event);
    expect(event.defaultPrevented).toBe(true);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0]?.[1]).toEqual({ event, source: "keyboard" });

    const space = key(" ");
    instance.part("root")!.on.keydown!(space);
    expect(space.defaultPrevented).toBe(true);
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("leaves Enter and Space to a submit/reset button's native activation", () => {
    for (const type of ["submit", "reset"] as const) {
      const onClick = vi.fn();
      const instance = buttonPrimitive({ type, onClick });
      for (const name of ["Enter", " "]) {
        const event = key(name);
        instance.part("root")!.on.keydown!(event);
        expect(event.defaultPrevented).toBe(false);
      }
      expect(onClick).not.toHaveBeenCalled();
      expect(instance.part("root")?.attrs["type"]).toBe(type);
    }
  });

  it("does not press while disabled, and writes the native attribute", () => {
    const onClick = vi.fn();
    const instance = buttonPrimitive({ disabled: true, onClick });
    const root = instance.part("root")!;
    expect(root.attrs["disabled"]).toBe(true);
    expect(root.attrs["aria-disabled"]).toBe("true");
    expect(root.attrs["data-disabled"]).toBe("");
    expect(root.attrs["data-state"]).toBe("disabled");
    root.on.click!(click());
    instance.api.press();
    expect(onClick).not.toHaveBeenCalled();
    expect(instance.api.pending).toBe(false);
    expect(instance.api.error).toBeUndefined();
  });

  it("stays focusable when asked, with aria-disabled only", () => {
    const instance = buttonPrimitive({ disabled: true, focusableWhenDisabled: true });
    const root = instance.part("root")!;
    expect(root.attrs["disabled"]).toBeUndefined();
    expect(root.attrs["aria-disabled"]).toBe("true");
  });

  it("pends for the duration of a returned promise and refuses a second press", async () => {
    let resolve!: () => void;
    const onClick = vi.fn(
      () =>
        new Promise<void>((done) => {
          resolve = done;
        }),
    );
    const instance = buttonPrimitive({ onClick });
    instance.api.press();
    expect(instance.api.pending).toBe(true);
    expect(instance.get().status).toBe("pending");
    const root = instance.part("root")!;
    expect(root.attrs["aria-busy"]).toBe("true");
    expect(root.attrs["data-pending"]).toBe("");
    expect(root.attrs["data-state"]).toBe("pending");

    instance.api.press();
    expect(onClick).toHaveBeenCalledTimes(1);

    resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(instance.api.pending).toBe(false);
    expect(instance.part("root")?.attrs["aria-busy"]).toBeUndefined();
    expect(instance.part("root")?.attrs["data-state"]).toBe("idle");
  });

  it("keeps a rejection, and holds a synchronous throw without pending", async () => {
    const failure = new Error("nope");
    const rejecting = buttonPrimitive({ onClick: () => Promise.reject(failure) });
    rejecting.api.press();
    await Promise.resolve();
    await Promise.resolve();
    expect(rejecting.api.pending).toBe(false);
    expect(rejecting.api.error).toBe(failure);

    const throwing = buttonPrimitive({
      onClick: () => {
        throw failure;
      },
    });
    throwing.api.press();
    expect(throwing.api.pending).toBe(false);
    expect(throwing.api.error).toBe(failure);

    // The next press clears the held error.
    const onClick = vi.fn();
    rejecting.update({ onClick });
    rejecting.api.press();
    expect(rejecting.api.error).toBeUndefined();
  });

  it("treats a synchronous return as a completed press", () => {
    const onClick = vi.fn(() => 42);
    const instance = buttonPrimitive({ onClick });
    instance.api.press();
    expect(instance.api.pending).toBe(false);
    expect(instance.get().status).toBe("idle");
  });

  it("re-renders its attributes when an option changes", () => {
    const instance = buttonPrimitive({});
    instance.update({ disabled: true, type: "submit", variant: "primary", label: "Go" });
    const root = instance.part("root")!;
    expect(root.attrs["type"]).toBe("submit");
    expect(root.attrs["disabled"]).toBe(true);
    expect(root.attrs["data-variant"]).toBe("primary");
    expect(root.attrs["data-state"]).toBe("disabled");
    expect(instance.get().label).toBe("Go");
  });

  it("publishes a content part and a render snapshot", () => {
    const instance = buttonPrimitive({ label: "Save" });
    const content = instance.part("content");
    expect(content?.tag).toBe("span");
    expect(content?.attrs["data-slot"]).toBe("content");

    const root = instance.part("root")!;
    expect(root.state).toMatchObject({
      state: "idle",
      disabled: false,
      pending: false,
      busy: false,
      label: "Save",
      variant: "secondary",
    });
  });

  it("drops the content part when contentSlot is false", () => {
    const instance = buttonPrimitive({ contentSlot: false });
    expect(instance.part("content")).toBeUndefined();
    expect(instance.part("root")).toBeDefined();
  });
});

describe("buttonPrimitive: the bare render", () => {
  it("writes no data-state and no default data-variant", () => {
    const instance = buttonPrimitive({ composed: false });
    const root = instance.part("root")!;
    expect(root.attrs["data-state"]).toBeUndefined();
    expect(root.attrs["data-variant"]).toBeUndefined();
    expect(root.attrs["data-slot"]).toBe("button");

    instance.update({ variant: "primary" });
    expect(instance.part("root")?.attrs["data-variant"]).toBe("primary");
  });

  it("reports a pending press through aria-disabled as the bare component did", () => {
    let resolve!: () => void;
    const instance = buttonPrimitive({
      composed: false,
      onClick: () =>
        new Promise<void>((done) => {
          resolve = done;
        }),
    });
    instance.api.press();
    const root = instance.part("root")!;
    expect(root.attrs["aria-disabled"]).toBe("true");
    expect(root.attrs["aria-busy"]).toBe("true");
    expect(root.attrs["data-pending"]).toBe("");
    resolve();
  });
});

describe("iconButtonPrimitive", () => {
  it("wraps the shared button in the icon-button structure", () => {
    const instance = iconButtonPrimitive({ label: "Copy", size: "lg", variant: "outline" });
    const root = instance.part("root")!;
    expect(root.tag).toBe("div");
    expect(root.attrs["data-slot"]).toBe("icon-button-wrapper");
    expect(root.attrs["data-icon-button"]).toBe("");
    expect(root.attrs["data-size"]).toBe("lg");
    expect(root.attrs["data-variant"]).toBe("outline");
    expect(root.attrs["style"]).toBe("display: contents");

    const host = instance.part("host")!;
    expect(host.tag).toBe("span");
    expect(host.attrs["data-icon-button-host"]).toBe("");

    const button = instance.part("button")!;
    expect(button.tag).toBe("button");
    expect(button.attrs["data-slot"]).toBe("button");
    expect(button.attrs["aria-label"]).toBe("Copy");
    expect(button.attrs["data-size"]).toBe("lg");
    expect(button.attrs["data-variant"]).toBe("outline");
    expect(button.attrs["data-state"]).toBe("idle");
    expect(instance.part("content")?.attrs["data-slot"]).toBe("content");
  });

  it("carries the pressed state of a toolbar toggle", () => {
    const instance = iconButtonPrimitive({ label: "Bold", active: true });
    const button = instance.part("button")!;
    expect(button.attrs["aria-pressed"]).toBe("true");
    expect(button.attrs["data-active"]).toBe("");
    instance.update({ active: false });
    expect(instance.part("button")?.attrs["aria-pressed"]).toBeUndefined();
    expect(instance.part("button")?.attrs["data-active"]).toBeUndefined();
  });

  it("relays disabled to the native attribute and the wrapper flag", () => {
    const instance = iconButtonPrimitive({ label: "Close", disabled: true });
    expect(instance.part("root")?.attrs["data-disabled"]).toBe("");
    const button = instance.part("button")!;
    expect(button.attrs["disabled"]).toBe(true);
    expect(button.attrs["aria-disabled"]).toBe("true");
  });

  it("does not write an empty aria-label", () => {
    expect(iconButtonPrimitive({}).part("button")?.attrs["aria-label"]).toBeUndefined();
  });

  it("presses through the shared machine, alias included", () => {
    const onPress = vi.fn();
    const instance = iconButtonPrimitive({ label: "Copy", onPress });
    instance.part("button")!.on.click!(click());
    expect(onPress).toHaveBeenCalledTimes(1);
    instance.api.press();
    expect(onPress).toHaveBeenCalledTimes(2);
  });

  it("pends the hosted button, not a copy of it", async () => {
    let resolve!: () => void;
    const instance = iconButtonPrimitive({
      label: "Sync",
      onClick: () =>
        new Promise<void>((done) => {
          resolve = done;
        }),
    });
    instance.part("button")!.on.click!(click());
    expect(instance.api.pending).toBe(true);
    expect(instance.part("button")?.attrs["data-state"]).toBe("pending");
    expect(instance.part("button")?.attrs["aria-busy"]).toBe("true");
    resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(instance.api.pending).toBe(false);
  });

  it("forwards the form type", () => {
    expect(iconButtonPrimitive({ type: "submit" }).part("button")?.attrs["type"]).toBe("submit");
  });
});

describe("inputGroupPrimitive", () => {
  it("is a named group that lays out the host's control", () => {
    const instance = inputGroupPrimitive({ label: "Amount" });
    const root = instance.part("root")!;
    expect(root.tag).toBe("div");
    expect(root.attrs["role"]).toBe("group");
    expect(root.attrs["aria-label"]).toBe("Amount");
    expect(root.attrs["data-slot"]).toBe("input-group");
    expect(root.attrs["data-disabled"]).toBeUndefined();
    expect(root.attrs["data-invalid"]).toBeUndefined();

    const control = instance.part("control")!;
    expect(control.attrs["data-slot"]).toBe("input-group-control");
    expect(control.attrs["data-part"]).toBe("control");
    expect(control.attrs["style"]).toBe("display: contents");
    expect(instance.part("content")?.attrs["data-slot"]).toBe("content");
  });

  it("omits an empty accessible name rather than writing one", () => {
    expect(inputGroupPrimitive({}).part("root")?.attrs["aria-label"]).toBeUndefined();
  });

  it("renders an addon only where the host asked for one", () => {
    const bare = inputGroupPrimitive({});
    expect(bare.part("addon-start")).toBeUndefined();
    expect(bare.part("addon-end")).toBeUndefined();

    const full = inputGroupPrimitive({ addonStart: "$", addonEnd: "USD" });
    const start = full.part("addon-start")!;
    expect(start.tag).toBe("span");
    expect(start.attrs["data-slot"]).toBe("input-group-addon");
    expect(start.attrs["data-part"]).toBe("addon-start");
    expect(start.attrs["data-align"]).toBe("inline-start");
    const end = full.part("addon-end")!;
    expect(end.attrs["data-align"]).toBe("inline-end");
  });

  it("publishes a button mount only when it has a button label", () => {
    expect(inputGroupPrimitive({}).part("button")).toBeUndefined();
    const withButton = inputGroupPrimitive({ buttonLabel: "Go" });
    const button = withButton.part("button")!;
    expect(button.tag).toBe("span");
    expect(button.attrs["data-slot"]).toBe("input-group-button");
    expect(button.attrs["data-part"]).toBe("button");
    expect(button.attrs["style"]).toBe("display: contents");
  });

  it("marks disabled and invalid groups", () => {
    const instance = inputGroupPrimitive({ disabled: true, invalid: true });
    const root = instance.part("root")!;
    expect(root.attrs["data-disabled"]).toBe("");
    expect(root.attrs["data-invalid"]).toBe("");
    expect(root.state).toMatchObject({ disabled: true, invalid: true });
  });

  it("follows an option change", () => {
    const instance = inputGroupPrimitive({});
    instance.update({ addonStart: "$", addonEnd: "USD", label: "Amount" });
    expect(instance.part("addon-start")).toBeDefined();
    expect(instance.part("addon-end")).toBeDefined();
    expect(instance.part("root")?.attrs["aria-label"]).toBe("Amount");
    instance.update({ addonStart: "", addonEnd: "" });
    expect(instance.part("addon-start")).toBeUndefined();
    expect(instance.part("addon-end")).toBeUndefined();
  });
});

describe("buttonGroupPrimitive", () => {
  it("renders role=group with the label and orientation", () => {
    const instance = buttonGroupPrimitive({ label: "Text style" });
    const root = instance.part("root")!;
    expect(root.tag).toBe("div");
    expect(root.attrs["role"]).toBe("group");
    expect(root.attrs["aria-label"]).toBe("Text style");
    expect(root.attrs["aria-orientation"]).toBe("horizontal");
    expect(root.attrs["data-attached"]).toBe("");
  });

  it("drops data-attached rather than writing false", () => {
    const instance = buttonGroupPrimitive({ label: "Zoom", attached: false });
    expect(instance.part("root")?.attrs["data-attached"]).toBeUndefined();
    instance.update({ attached: true });
    expect(instance.part("root")?.attrs["data-attached"]).toBe("");
  });

  it("omits an empty name and follows orientation changes", () => {
    const instance = buttonGroupPrimitive({});
    expect(instance.part("root")?.attrs["aria-label"]).toBeUndefined();
    instance.update({ label: "Number style", orientation: "vertical" });
    const root = instance.part("root")!;
    expect(root.attrs["aria-label"]).toBe("Number style");
    expect(root.attrs["aria-orientation"]).toBe("vertical");
  });

  it("publishes the render snapshot a group has always had", () => {
    const instance = buttonGroupPrimitive({ label: "Text style", orientation: "vertical" });
    expect(instance.part("root")?.state).toMatchObject({
      state: undefined,
      disabled: false,
      pending: false,
      busy: false,
      open: false,
      pressed: false,
      checked: false,
      selected: false,
      expanded: false,
      value: undefined,
      orientation: "vertical",
      attached: true,
    });
    expect(instance.part("root")?.attrs["tabindex"]).toBeUndefined();
    expect(instance.part("root")?.on).toEqual({});
  });
});
