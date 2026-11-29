// The item primitive: the row's regions, its styling facts and the swipe seam.
//
// The swipe assertions build the row the way an adapter would — the parts' tags,
// attributes and listeners — because the behaviour resolves its own parts inside
// the element it is bound to, and the test should exercise that resolution
// rather than a hand-written fixture.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { itemPrimitive } from "../src/primitives/item";
import { createSwipeActions } from "../src/interactions";

afterEach(() => {
  document.body.innerHTML = "";
});

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function partOf(instance: ReturnType<typeof itemPrimitive>, name: string, address?: string) {
  return instance.part(name, address === undefined ? undefined : { scope: address });
}

/** One part as an element: tag, attributes and listeners, as an adapter writes them. */
function build(
  instance: ReturnType<typeof itemPrimitive>,
  name: string,
  children: readonly Node[] = [],
  scope?: string,
): HTMLElement {
  const element = maybe(instance, name, children, scope);
  if (element === null) {
    throw new Error('the item has no "' + name + '" part');
  }
  return element;
}

/** A part as an element, or null when the shape excludes it. */
function maybe(
  instance: ReturnType<typeof itemPrimitive>,
  name: string,
  children: readonly Node[] = [],
  scope?: string,
): HTMLElement | null {
  const part = partOf(instance, name, scope);
  if (part === undefined) {
    return null;
  }
  const element = document.createElement(part.tag);
  for (const [key, value] of Object.entries(part.attrs)) {
    if (value === undefined || value === null || value === false) {
      continue;
    }
    element.setAttribute(key, value === true ? "" : String(value));
  }
  for (const [type, handler] of Object.entries(part.on)) {
    element.addEventListener(type, handler);
  }
  for (const child of children) {
    element.append(child);
  }
  return element;
}

/** jsdom reports zero widths; the gesture measures, so the test answers. */
function width(element: Element, value: number): void {
  element.getBoundingClientRect = () =>
    ({
      width: value,
      height: 40,
      top: 0,
      left: 0,
      right: value,
      bottom: 40,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
}

interface SwipeMount {
  readonly root: HTMLElement;
  readonly row: HTMLElement;
  readonly frame: HTMLElement;
  readonly end: HTMLElement;
  readonly unbind: () => void;
  readonly swipe: ReturnType<typeof createSwipeActions>;
}

/** The swipe row an adapter renders, bound the way a wrapper binds it. */
function mountSwipe(
  instance: ReturnType<typeof itemPrimitive>,
  swipeOptions: Parameters<typeof createSwipeActions>[0] = {},
): SwipeMount {
  const text = document.createTextNode("Delete");
  const start = maybe(instance, "swipe-actions", [text], "start");
  const end = build(instance, "swipe-actions", [text.cloneNode(true)], "end");
  const regions = [
    maybe(instance, "leading"),
    maybe(instance, "title"),
    maybe(instance, "content"),
    maybe(instance, "trailing"),
  ].filter((node): node is HTMLElement => node !== null);
  const frame = build(instance, "swipe-content", regions);
  const row = build(instance, "swipe-row", [start, frame, end].filter(
    (node): node is HTMLElement => node !== null,
  ));
  const root = build(instance, "root", [row]);
  document.body.append(root);
  width(row, 200);
  width(end, 80);
  if (start !== null) {
    width(start, 80);
  }
  // The adapter owns the gesture: it creates the behaviour and binds it to the
  // row element it rendered. The primitive is the row's markup, nothing more.
  const swipe = createSwipeActions(swipeOptions);
  return {
    root,
    row,
    frame,
    end,
    swipe,
    unbind: swipe.bind(root),
  };
}

function key(target: Element, name: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

describe("item primitive: structure", () => {
  it("is a plain row with no role of its own", () => {
    const root = itemPrimitive({ title: "Ada" }).part("root");
    expect(root?.tag).toBe("div");
    expect(root?.attrs["data-slot"]).toBe("item");
    expect(root?.attrs["role"]).toBeUndefined();
    expect(root?.attrs["aria-selected"]).toBeUndefined();
    expect(root?.attrs["aria-disabled"]).toBeUndefined();
  });

  it("renders only the regions it was given", () => {
    const bare = itemPrimitive({ title: "Ada" });
    expect(bare.part("leading")).toBeUndefined();
    expect(bare.part("trailing")).toBeUndefined();
    expect(bare.part("title")?.attrs["data-slot"]).toBe("item-title");
    expect(bare.part("content")?.attrs["data-slot"]).toBe("item-content");
    expect(bare.part("content")?.attrs["data-part"]).toBe("content");
    expect(bare.part("description")).toBeUndefined();
    expect(bare.part("meta")).toBeUndefined();
  });

  it("renders a meta hint and the trailing region it belongs to", () => {
    const instance = itemPrimitive({ meta: "2m" });
    expect(instance.part("meta")).toBeDefined();
    expect(instance.part("meta")?.tag).toBe("span");
    expect(instance.part("trailing")?.attrs["data-slot"]).toBe("item-trailing");
  });

  it("reports selection and disability as styling facts", () => {
    const instance = itemPrimitive({ selected: true, disabled: true });
    expect(instance.part("root")?.attrs["data-selected"]).toBe("");
    expect(instance.part("root")?.attrs["data-disabled"]).toBe("");
    instance.update({ selected: false, disabled: false });
    expect(instance.part("root")?.attrs["data-selected"]).toBeUndefined();
    expect(instance.part("root")?.attrs["data-disabled"]).toBeUndefined();
  });

  it("carries the size and variant the stylesheet selects", () => {
    const instance = itemPrimitive({ size: "sm", variant: "muted" });
    expect(instance.part("root")?.attrs["data-size"]).toBe("sm");
    expect(instance.part("root")?.attrs["data-variant"]).toBe("muted");
  });

  it("reads node-valued options for presence only", () => {
    const instance = itemPrimitive({
      leading: ["a"],
      trailing: [{ tag: "button" }],
      actionsStart: ["x"],
      actionsEnd: ["y"],
    });
    expect(instance.get().hasLeading).toBe(true);
    expect(instance.get().hasTrailing).toBe(true);
    expect(instance.get().hasStart).toBe(true);
    expect(instance.get().hasEnd).toBe(true);
    expect(instance.get().hasActions).toBe(true);
    expect(instance.part("root")?.attrs["data-swipe"]).toBe("");
  });
});

describe("item primitive: swipe structure", () => {
  it("is a flat row when no action list is given", () => {
    const instance = itemPrimitive({ title: "Ada" });
    expect(instance.part("swipe-row")).toBeUndefined();
    expect(instance.part("swipe-content")).toBeUndefined();
    expect(instance.part("root")?.attrs["data-swipe"]).toBeUndefined();
  });

  it("wraps the regions in the swipe row with a tray per side", () => {
    const instance = itemPrimitive({
      title: "Ada",
      actionsStart: ["Archive"],
      actionsEnd: ["Delete"],
    });
    expect(instance.part("swipe-row")?.attrs["data-part"]).toBe("swipe-row");
    expect(instance.part("swipe-row")?.attrs["data-slot"]).toBe("item-swipe");
    expect(instance.part("swipe-content")?.attrs["data-part"]).toBe("swipe-content");
    expect(instance.part("swipe-content")?.attrs["data-slot"]).toBe("item-frame");
    expect(instance.part("swipe-actions", { scope: "start" })?.attrs["data-side"]).toBe(
      "start",
    );
    expect(instance.part("swipe-actions", { scope: "end" })?.attrs["data-side"]).toBe("end");
  });

  it("omits a tray the host left empty", () => {
    const instance = itemPrimitive({ actionsEnd: ["Delete"] });
    expect(instance.part("swipe-actions", { scope: "start" })).toBeUndefined();
    expect(instance.part("swipe-actions", { scope: "end" })).toBeDefined();
  });

  it("drops the swipe structure when the action lists go away", () => {
    const instance = itemPrimitive({ actionsEnd: ["Delete"] });
    expect(instance.part("swipe-row")).toBeDefined();
    instance.update({ actionsEnd: [] });
    expect(instance.part("swipe-row")).toBeUndefined();
    expect(instance.part("root")?.attrs["data-swipe"]).toBeUndefined();
  });
});

describe("item primitive: the swipe gesture", () => {
  it("opens the end tray with ArrowRight and closes it with Escape", async () => {
    const instance = itemPrimitive({ title: "Ada", actionsEnd: ["Delete"] });
    const mounted = mountSwipe(instance);

    // Only the end tray exists: ArrowLeft points at start and must not open.
    key(mounted.frame, "ArrowLeft");
    await settle();
    expect(mounted.row.hasAttribute("data-swipe-open")).toBe(false);

    key(mounted.frame, "ArrowRight");
    await settle();
    expect(mounted.row.getAttribute("data-swipe-open")).toBe("end");
    expect(mounted.row.style.getPropertyValue("--swipe-rest")).toBe("-80px");

    key(mounted.row, "Escape");
    await settle();
    expect(mounted.row.hasAttribute("data-swipe-open")).toBe(false);
    mounted.unbind();
    instance.dispose();
  });

  it("a disabled row refuses the gesture", async () => {
    const instance = itemPrimitive({ disabled: true, actionsEnd: ["Delete"] });
    // The disabled wiring is the adapter's now: it owns the behaviour, so it
    // is the one that reads the host's disabled prop into it.
    const mounted = mountSwipe(instance, { disabled: () => true });
    key(mounted.frame, "ArrowRight");
    await settle();
    expect(mounted.row.hasAttribute("data-swipe-open")).toBe(false);
    mounted.unbind();
    instance.dispose();
  });

  it("runs onFullSwipe past the threshold and closes when it returns true", async () => {
    const ran: string[] = [];
    const instance = itemPrimitive({
      title: "Ada",
      actionsEnd: ["Delete"],
    });
    const mounted = mountSwipe(instance, {
      onFullSwipe: (key, side) => {
        ran.push(key + ":" + side);
        return true;
      },
    });

    mounted.frame.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: "touch",
        isPrimary: true,
        clientX: 300,
        clientY: 10,
      }),
    );
    // 200px of travel on a 200px row is past the full-swipe threshold.
    document.body.dispatchEvent(
      new PointerEvent("pointermove", {
        bubbles: true,
        pointerId: 1,
        pointerType: "touch",
        isPrimary: true,
        clientX: 100,
        clientY: 10,
      }),
    );
    expect(mounted.frame.style.getPropertyValue("--swipe-x")).not.toBe("");
    document.body.dispatchEvent(
      new PointerEvent("pointerup", {
        bubbles: true,
        pointerId: 1,
        pointerType: "touch",
        isPrimary: true,
        clientX: 100,
        clientY: 10,
      }),
    );
    await settle();
    expect(ran).toEqual([":end"]);
    expect(mounted.row.hasAttribute("data-swipe-open")).toBe(false);
    mounted.unbind();
    instance.dispose();
  });

  it("drags the frame and commits the open on release", async () => {
    const instance = itemPrimitive({ title: "Ada", actionsEnd: ["Delete"] });
    const mounted = mountSwipe(instance);
    mounted.frame.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: "touch",
        isPrimary: true,
        clientX: 200,
        clientY: 10,
      }),
    );
    document.body.dispatchEvent(
      new PointerEvent("pointermove", {
        bubbles: true,
        pointerId: 1,
        pointerType: "touch",
        isPrimary: true,
        clientX: 140,
        clientY: 10,
      }),
    );
    expect(mounted.row.getAttribute("data-swipe-dragging")).toBe("");
    expect(mounted.frame.style.getPropertyValue("--swipe-x")).not.toBe("");
    document.body.dispatchEvent(
      new PointerEvent("pointerup", {
        bubbles: true,
        pointerId: 1,
        pointerType: "touch",
        isPrimary: true,
        clientX: 140,
        clientY: 10,
      }),
    );
    await settle();
    // 60px of an 80px tray is past half → open end; rest sits at -80px.
    expect(mounted.row.getAttribute("data-swipe-open")).toBe("end");
    expect(mounted.row.style.getPropertyValue("--swipe-rest")).toBe("-80px");
    expect(mounted.frame.style.getPropertyValue("--swipe-x")).toBe("");
    mounted.unbind();
    instance.dispose();
  });

  it("releases the bind with its cleanup", async () => {
    const instance = itemPrimitive({ title: "Ada", actionsEnd: ["Delete"] });
    const mounted = mountSwipe(instance);
    mounted.unbind();
    key(mounted.frame, "ArrowRight");
    await settle();
    expect(mounted.row.hasAttribute("data-swipe-open")).toBe(false);
    instance.dispose();
  });

  it("exposes the behaviour's verbs on the api", async () => {
    const instance = itemPrimitive({ actionsEnd: ["Delete"] });
    const mounted = mountSwipe(instance);
    mounted.swipe.api.open("", "end");
    await settle();
    expect(mounted.row.getAttribute("data-swipe-open")).toBe("end");
    mounted.swipe.api.close();
    await settle();
    expect(mounted.row.hasAttribute("data-swipe-open")).toBe(false);
    mounted.unbind();
    instance.dispose();
  });
});
