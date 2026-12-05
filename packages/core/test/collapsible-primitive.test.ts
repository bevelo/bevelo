import { describe, expect, it, vi } from "vite-plus/test";
import { collapsiblePrimitive } from "../src/primitives/collapsible";

// A collapsible's contract without a view: the open model, the id pair, the
// attributes the trigger and panel need, and the disabled guard.

const click = () => new Event("click");
const key = (name: string) => {
  const event = new KeyboardEvent("keydown", { key: name, cancelable: true });
  return { event, press: (element: { on: Record<string, (event: Event) => void> }) => {
    element.on["keydown"]?.(event);
    return event.defaultPrevented;
  } };
};

describe("collapsible primitive rendering", () => {
  it("renders a closed disclosure with no panel and no dangling reference", () => {
    const collapsible = collapsiblePrimitive({ id: "more" });
    const root = collapsible.part("root");
    expect(root?.tag).toBe("div");
    expect(root?.attrs["data-slot"]).toBe("collapsible");
    expect(root?.attrs["data-part"]).toBe("collapsible");
    expect(root?.attrs["data-state"]).toBe("closed");
    expect(root?.attrs["data-disabled"]).toBeUndefined();

    const trigger = collapsible.part("trigger");
    expect(trigger?.tag).toBe("button");
    expect(trigger?.attrs["type"]).toBe("button");
    expect(trigger?.attrs["data-slot"]).toBe("collapsible-trigger");
    expect(trigger?.attrs["data-part"]).toBe("trigger");
    expect(trigger?.attrs["id"]).toBe("more-trigger");
    expect(trigger?.attrs["aria-expanded"]).toBe("false");
    // The panel is not in the DOM, so nothing points at it.
    expect(trigger?.attrs["aria-controls"]).toBeUndefined();
    expect(trigger?.attrs["disabled"]).toBeUndefined();

    expect(collapsible.part("panel")).toBeUndefined();
    collapsible.dispose();
  });

  it("renders the panel, its region role and the aria-controls link once open", () => {
    const collapsible = collapsiblePrimitive({ id: "more", defaultOpen: true });
    const trigger = collapsible.part("trigger");
    expect(trigger?.attrs["aria-expanded"]).toBe("true");
    expect(trigger?.attrs["data-state"]).toBe("open");
    expect(trigger?.attrs["aria-controls"]).toBe("more-panel");

    const panel = collapsible.part("panel");
    expect(panel?.tag).toBe("div");
    expect(panel?.attrs["data-slot"]).toBe("collapsible-panel");
    expect(panel?.attrs["data-part"]).toBe("panel");
    expect(panel?.attrs["id"]).toBe("more-panel");
    expect(panel?.attrs["role"]).toBe("region");
    expect(panel?.attrs["aria-labelledby"]).toBe("more-trigger");
    expect(panel?.attrs["data-state"]).toBe("open");
    collapsible.dispose();
  });

  it("writes the variant hooks the stylesheet selects", () => {
    const plain = collapsiblePrimitive({ variant: "default" });
    expect(plain.part("root")?.attrs["data-variant"]).toBeUndefined();
    expect(plain.part("trigger")?.attrs["data-variant"]).toBeUndefined();
    plain.dispose();

    const card = collapsiblePrimitive({ variant: "card" });
    expect(card.part("root")?.attrs["data-variant"]).toBe("card");
    expect(card.part("trigger")?.attrs["data-variant"]).toBeUndefined();
    card.dispose();

    const ghost = collapsiblePrimitive({ variant: "ghost" });
    expect(ghost.part("root")?.attrs["data-variant"]).toBe("ghost");
    expect(ghost.part("trigger")?.attrs["data-variant"]).toBe("ghost");
    ghost.dispose();
  });

  it("publishes the component's own name for the root element", () => {
    const collapsible = collapsiblePrimitive({ id: "more" });
    expect(collapsible.part("collapsible")?.attrs).toEqual(collapsible.part("root")?.attrs);
    collapsible.dispose();
  });
});

describe("collapsible primitive interaction", () => {
  it("toggles on a click and reports each value once", () => {
    const onOpenChange = vi.fn();
    const collapsible = collapsiblePrimitive({ onOpenChange });
    collapsible.part("trigger")?.on["click"]?.(click());
    expect(collapsible.get().open).toBe(true);
    expect(collapsible.part("trigger")?.attrs["aria-expanded"]).toBe("true");
    expect(collapsible.part("panel")).not.toBeUndefined();
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: "trigger-press" }));

    collapsible.part("trigger")?.on["click"]?.(click());
    expect(collapsible.get().open).toBe(false);
    expect(collapsible.part("panel")).toBeUndefined();
    expect(onOpenChange).toHaveBeenCalledTimes(2);
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "trigger-press" }));
    collapsible.dispose();
  });

  it("toggles on Enter and Space, claiming the key from the native button", () => {
    const collapsible = collapsiblePrimitive({});
    const trigger = collapsible.part("trigger");
    const enter = key("Enter");
    expect(enter.press(trigger!)).toBe(true);
    expect(collapsible.get().open).toBe(true);
    const space = key(" ");
    expect(space.press(trigger!)).toBe(true);
    expect(collapsible.get().open).toBe(false);
    collapsible.dispose();
  });

  it("leaves keys it does not own alone", () => {
    const collapsible = collapsiblePrimitive({});
    const down = key("ArrowDown");
    expect(down.press(collapsible.part("trigger")!)).toBe(false);
    expect(collapsible.get().open).toBe(false);
    collapsible.dispose();
  });

  it("reports and toggles through the api", () => {
    const onOpenChange = vi.fn();
    const collapsible = collapsiblePrimitive({ onOpenChange });
    collapsible.api.toggle();
    expect(collapsible.api.open).toBe(true);
    expect(collapsible.api.isOpen()).toBe(true);
    collapsible.api.toggle();
    expect(collapsible.api.open).toBe(false);
    expect(onOpenChange).toHaveBeenCalledTimes(2);
    collapsible.dispose();
  });
});

describe("collapsible primitive controlled", () => {
  it("renders the host value and reports a press without applying it", () => {
    const onOpenChange = vi.fn();
    const collapsible = collapsiblePrimitive({ open: false, onOpenChange });
    collapsible.part("trigger")?.on["click"]?.(click());
    expect(onOpenChange).toHaveBeenCalledWith(true, expect.objectContaining({ reason: "trigger-press" }));
    expect(collapsible.part("trigger")?.attrs["aria-expanded"]).toBe("false");
    expect(collapsible.part("panel")).toBeUndefined();
    collapsible.dispose();
  });

  it("follows the host value through update", () => {
    const collapsible = collapsiblePrimitive({ open: false });
    collapsible.update({ open: true });
    expect(collapsible.part("trigger")?.attrs["aria-expanded"]).toBe("true");
    expect(collapsible.part("panel")).not.toBeUndefined();
    collapsible.update({ open: false });
    expect(collapsible.part("panel")).toBeUndefined();
    collapsible.dispose();
  });
});

describe("collapsible primitive disabled", () => {
  it("refuses presses and says so in attributes", () => {
    const onOpenChange = vi.fn();
    const collapsible = collapsiblePrimitive({ disabled: true, onOpenChange });
    const root = collapsible.part("root");
    const trigger = collapsible.part("trigger");
    expect(root?.attrs["data-disabled"]).toBe("");
    expect(trigger?.attrs["disabled"]).toBeUndefined();
    expect(trigger?.attrs["aria-disabled"]).toBe("true");
    expect(trigger?.attrs["data-disabled"]).toBe("");

    trigger?.on["click"]?.(click());
    const enter = key("Enter");
    expect(enter.press(trigger!)).toBe(false);
    collapsible.api.toggle();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(collapsible.get().open).toBe(false);
    collapsible.dispose();
  });

  it("opens through the api even while disabled, because that is the host's channel", () => {
    const onOpenChange = vi.fn();
    const collapsible = collapsiblePrimitive({ disabled: true, onOpenChange });
    collapsible.api.setOpen(true);
    expect(collapsible.api.open).toBe(true);
    expect(collapsible.part("panel")).not.toBeUndefined();
    // setOpen is not a gesture: it reports nothing.
    expect(onOpenChange).not.toHaveBeenCalled();
    collapsible.dispose();
  });
});

describe("collapsible primitive ids", () => {
  it("derives the trigger and panel ids from the id prop", () => {
    const collapsible = collapsiblePrimitive({ id: "more", defaultOpen: true });
    expect(collapsible.part("trigger")?.attrs["id"]).toBe("more-trigger");
    expect(collapsible.part("panel")?.attrs["id"]).toBe("more-panel");
    collapsible.dispose();
  });

  it("generates a unique pair when the host passes none", () => {
    const a = collapsiblePrimitive({ defaultOpen: true });
    const b = collapsiblePrimitive({ defaultOpen: true });
    const first = a.part("trigger")?.attrs["id"];
    const second = b.part("trigger")?.attrs["id"];
    expect(first).toBeTruthy();
    expect(first).not.toBe(second);
    expect(String(first).endsWith("-trigger")).toBe(true);
    expect(String(a.part("panel")?.attrs["id"]).endsWith("-panel")).toBe(true);
    a.dispose();
    b.dispose();
  });

  it("builds the pair from an idSeed, so a server render and hydration agree", () => {
    const first = collapsiblePrimitive({ idSeed: "r1", defaultOpen: true });
    const second = collapsiblePrimitive({ idSeed: "r2", defaultOpen: true });
    expect(first.part("trigger")?.attrs["id"]).toBe("bevelo-collapsible-r1-trigger");
    expect(second.part("trigger")?.attrs["id"]).toBe("bevelo-collapsible-r2-trigger");
    first.dispose();
    second.dispose();
  });

  it("lets the host id win over the seed", () => {
    const collapsible = collapsiblePrimitive({ idSeed: "r1", id: "more" });
    expect(collapsible.part("trigger")?.attrs["id"]).toBe("more-trigger");
    collapsible.dispose();
  });
});
