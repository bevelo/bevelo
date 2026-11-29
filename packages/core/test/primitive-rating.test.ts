import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { ratingPrimitive } from "../src/primitives/rating";

afterEach(() => {
  document.body.innerHTML = "";
});

const BOX = { left: 0, top: 0, width: 20, height: 20, right: 20, bottom: 20, x: 0, y: 0 };

/** A real tree with the root's listeners, and one button per star. */
function mount(instance: ReturnType<typeof ratingPrimitive>): {
  root: HTMLElement;
  stars: HTMLElement[];
} {
  const root = document.createElement("div");
  root.setAttribute("role", "slider");
  document.body.append(root);
  const rootPart = instance.part("root");
  for (const [type, handler] of Object.entries(rootPart?.on ?? {})) {
    root.addEventListener(type, handler);
  }
  const stars: HTMLElement[] = [];
  for (let index = 0; index < 10; index += 1) {
    const star = document.createElement("button");
    star.setAttribute("data-index", String(index));
    star.getBoundingClientRect = () => ({ ...BOX, toJSON: () => ({}) }) as DOMRect;
    const part = instance.part("star", index);
    if (part !== undefined) {
      for (const [type, handler] of Object.entries(part.on)) {
        star.addEventListener(type, handler);
      }
      root.append(star);
      stars.push(star);
    }
  }
  return { root, stars };
}

function key(target: Element, name: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

function click(target: Element, clientX = 0): MouseEvent {
  const event = new MouseEvent("click", { bubbles: true, cancelable: true, clientX });
  target.dispatchEvent(event);
  return event;
}

// The primitive consumes adapter-owned input facts. These probes play the
// adapter's role for the real events this file dispatches.
function starIndexForInput(input: unknown): number | undefined {
  const target = (input as { target?: unknown }).target as Element | null | undefined;
  const star = target?.closest?.("[data-index]");
  const index = Number(star?.getAttribute("data-index"));
  return Number.isInteger(index) && index >= 0 ? index : undefined;
}

function starFractionForPress(input: unknown, index: number): number | undefined {
  if (starIndexForInput(input) !== index) {
    return undefined;
  }
  const target = (input as { target?: unknown }).target as Element | null | undefined;
  const star = target?.closest?.("[data-index]");
  const rect = star?.getBoundingClientRect();
  if (rect === undefined || rect.width <= 0) {
    return undefined;
  }
  const clientX = (input as { clientX?: unknown }).clientX;
  const x = typeof clientX === "number" ? clientX : rect.left;
  return Math.min(1, Math.max(0, (x - rect.left) / rect.width));
}

function rating(options: Parameters<typeof ratingPrimitive>[0] = {}) {
  return ratingPrimitive({ starIndexForInput, starFractionForPress, ...options });
}

describe("rating primitive: structure", () => {
  it("renders the slider role and the value text", () => {
    const instance = rating({ value: 2 });
    const root = instance.part("root");
    expect(root?.tag).toBe("div");
    expect(root?.attrs["role"]).toBe("slider");
    expect(root?.attrs["aria-valuemin"]).toBe(0);
    expect(root?.attrs["aria-valuemax"]).toBe(5);
    expect(root?.attrs["aria-valuenow"]).toBe(2);
    expect(root?.attrs["aria-valuetext"]).toBe("2 of 5");
    expect(root?.attrs["tabindex"]).toBe(0);
    expect(root?.attrs["data-part"]).toBe("rating");
    expect(root?.attrs["data-value"]).toBe(2);
  });

  it("renders one star per star with its own state and name", () => {
    const instance = rating({ value: 2, max: 5 });
    expect(instance.part("star", 0)?.attrs["data-state"]).toBe("filled");
    expect(instance.part("star", 1)?.attrs["data-state"]).toBe("filled");
    expect(instance.part("star", 2)?.attrs["data-state"]).toBe("empty");
    expect(instance.part("star", 0)?.attrs["data-index"]).toBe(0);
    expect(instance.part("star", 0)?.attrs["aria-label"]).toBe("1 of 5");
    expect(instance.part("star", 0)?.attrs["tabindex"]).toBe(-1);
    expect(instance.part("star", 5)).toBeUndefined();
  });

  it("renders half stars as half, not as a fractional count", () => {
    const instance = rating({ value: 2.5, allowHalf: true });
    expect(instance.part("star", 1)?.attrs["data-state"]).toBe("filled");
    expect(instance.part("star", 2)?.attrs["data-state"]).toBe("half");
    expect(instance.part("star", 3)?.attrs["data-state"]).toBe("empty");
  });

  it("turns the stars into pictures when readOnly", () => {
    const instance = rating({ value: 3, readOnly: true });
    const star = instance.part("star", 0);
    expect(star?.attrs["aria-hidden"]).toBe("true");
    expect(star?.attrs["tabindex"]).toBeUndefined();
    expect(star?.attrs["aria-label"]).toBeUndefined();
    expect(instance.part("root")?.attrs["aria-readonly"]).toBe("true");
  });

  it("leaves the tab order and disables every star when disabled", () => {
    const instance = rating({ value: 3, disabled: true });
    expect(instance.part("root")?.attrs["tabindex"]).toBeUndefined();
    expect(instance.part("root")?.attrs["aria-disabled"]).toBe("true");
    expect(instance.part("star", 0)?.attrs["disabled"]).toBe(true);
  });
});

describe("rating primitive: value", () => {
  it("clicks a star and reports the whole value", () => {
    const onChange = vi.fn();
    const instance = rating({ onChange });
    const { stars } = mount(instance);
    click(stars[2] as Element);
    expect(instance.api.value).toBe(3);
    expect(onChange).toHaveBeenLastCalledWith(3);
    expect(instance.part("star", 2)?.attrs["data-state"]).toBe("filled");
  });

  it("reads the left half of a star when allowHalf is on", () => {
    const onChange = vi.fn();
    const instance = rating({ allowHalf: true, onChange });
    const { stars } = mount(instance);
    click(stars[2] as Element, 5);
    expect(instance.api.value).toBe(2.5);
    expect(onChange).toHaveBeenLastCalledWith(2.5);
    expect(instance.part("star", 2)?.attrs["data-state"]).toBe("half");
  });

  it("reads the right half of a star as the whole star", () => {
    const instance = rating({ allowHalf: true });
    const { stars } = mount(instance);
    click(stars[2] as Element, 15);
    expect(instance.api.value).toBe(3);
  });

  it("rounds a half-star value when allowHalf is off", () => {
    const instance = rating({ value: 2.4 });
    expect(instance.part("root")?.attrs["aria-valuenow"]).toBe(2);
    instance.update({ value: 2.6 });
    expect(instance.part("root")?.attrs["aria-valuenow"]).toBe(3);
  });

  it("takes over on a host write but leaves the user's choice alone", () => {
    const instance = rating({ value: 2 });
    const { stars } = mount(instance);
    click(stars[4] as Element);
    expect(instance.api.value).toBe(5);
    // The host re-sends the same value: the user's choice stands.
    instance.update({ value: 2 });
    expect(instance.api.value).toBe(5);
    // A real prop change takes over.
    instance.update({ value: 1 });
    expect(instance.api.value).toBe(1);
  });

  it("refuses every change while readOnly and disabled", () => {
    const onChange = vi.fn();
    const readOnly = rating({ value: 2, readOnly: true, onChange });
    const mounted = mount(readOnly);
    click(mounted.stars[4] as Element);
    expect(readOnly.api.value).toBe(2);
    expect(onChange).not.toHaveBeenCalled();

    const disabled = rating({ value: 2, disabled: true, onChange });
    const other = mount(disabled);
    click(other.stars[4] as Element);
    expect(disabled.api.value).toBe(2);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("folds onValueChange onto onChange", () => {
    const onValueChange = vi.fn();
    const instance = rating({ onValueChange });
    const { stars } = mount(instance);
    click(stars[1] as Element);
    expect(onValueChange).toHaveBeenLastCalledWith(2);
  });
});

describe("rating primitive: keyboard", () => {
  it("steps with the arrows, at half or whole units", () => {
    const instance = rating({ value: 2 });
    const { root } = mount(instance);
    key(root, "ArrowRight");
    expect(instance.api.value).toBe(3);
    key(root, "ArrowUp");
    expect(instance.api.value).toBe(4);
    key(root, "ArrowLeft");
    expect(instance.api.value).toBe(3);
    key(root, "ArrowDown");
    expect(instance.api.value).toBe(2);

    const half = rating({ value: 2, allowHalf: true });
    const other = mount(half);
    key(other.root, "ArrowRight");
    expect(half.api.value).toBe(2.5);
  });

  it("clears on Home, fills on End, and takes the number keys", () => {
    const instance = rating({ value: 2 });
    const { root } = mount(instance);
    key(root, "End");
    expect(instance.api.value).toBe(5);
    key(root, "Home");
    expect(instance.api.value).toBe(0);
    key(root, "3");
    expect(instance.api.value).toBe(3);
    key(root, "0");
    expect(instance.api.value).toBe(0);
    key(root, "9");
    expect(instance.api.value).toBe(5);
  });

  it("activates the focused star on Enter or Space", () => {
    const instance = rating({});
    const { root, stars } = mount(instance);
    key(stars[1] as Element, "Enter");
    expect(instance.api.value).toBe(2);
    key(root, "ArrowRight");
    expect(instance.api.value).toBe(3);
    key(stars[4] as Element, " ");
    expect(instance.api.value).toBe(5);
  });

  it("consumes the keys but changes nothing while readOnly", () => {
    const instance = rating({ value: 2, readOnly: true });
    const { root } = mount(instance);
    const event = key(root, "ArrowRight");
    expect(event.defaultPrevented).toBe(true);
    expect(instance.api.value).toBe(2);
  });
});

describe("rating primitive: pointer preview", () => {
  it("highlights every star up to the previewed one and clears on leave", () => {
    const instance = rating({});
    const { root, stars } = mount(instance);
    stars[3]?.dispatchEvent(
      new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse" }),
    );
    expect(instance.api.previewed).toBe(3);
    expect(instance.part("star", 2)?.attrs["data-highlighted"]).toBe("");
    expect(instance.part("star", 3)?.attrs["data-highlighted"]).toBe("");
    expect(instance.part("star", 4)?.attrs["data-highlighted"]).toBeUndefined();
    root.dispatchEvent(new PointerEvent("pointerleave"));
    expect(instance.api.previewed).toBeNull();
  });

  it("does not preview while disabled or on a touch pointer", () => {
    const disabled = rating({ disabled: true });
    const mounted = mount(disabled);
    mounted.stars[3]?.dispatchEvent(
      new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse" }),
    );
    expect(disabled.api.previewed).toBeNull();

    const instance = rating({});
    const other = mount(instance);
    other.stars[3]?.dispatchEvent(
      new PointerEvent("pointermove", { bubbles: true, pointerType: "touch" }),
    );
    expect(instance.api.previewed).toBeNull();
  });
});

describe("rating primitive: form carrier", () => {
  it("renders a hidden input with the value, empty when unrated", () => {
    const instance = rating({ name: "score", value: 3 });
    expect(instance.part("input")?.attrs).toMatchObject({
      type: "hidden",
      name: "score",
      value: "3",
      "data-part": "input",
      "data-slot": "rating-input",
    });
    instance.update({ value: 0 });
    expect(instance.part("input")?.attrs["value"]).toBe("");
  });

  it("renders no carrier when unnamed", () => {
    expect(rating({ value: 3 }).part("input")).toBeUndefined();
  });
});
