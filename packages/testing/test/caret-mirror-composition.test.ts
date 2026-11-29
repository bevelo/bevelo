// Composition proof for caret measurement. jsdom has no layout, so these tests
// prove the lifecycle and safety contract: measurement cannot throw, anchors are
// owned and removed, and dismissal treats the field as part of the caret region.

import { caretBoxAt, createCaretAnchor, createCaretPanel, mirrorCaret, placeCaretAnchor } from "@ui-kit/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

function field(value = "hello @ada"): HTMLTextAreaElement {
  const element = document.createElement("textarea");
  element.value = value;
  element.selectionStart = value.length;
  element.selectionEnd = value.length;
  return element;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("caret mirror composition", () => {
  it("measures without throwing and removes the mirror in a layout-less document", () => {
    const input = field();
    document.body.append(input);

    expect(mirrorCaret(input, 4)).toEqual({ x: 0, y: 0, height: 0 });
    expect(caretBoxAt(input, 4)).toEqual({ x: 0, y: 0, height: 0 });
    expect(document.body.childElementCount).toBe(1);
  });

  it("returns null for a detached field instead of fabricating viewport coordinates", () => {
    const input = field();

    expect(caretBoxAt(input, 2)).toBeNull();
  });

  it("creates and places a zero-size fixed caret anchor", () => {
    const input = field();
    document.body.append(input);
    const anchor = createCaretAnchor(document);
    placeCaretAnchor(anchor, input);

    expect(anchor.getAttribute("aria-hidden")).toBe("true");
    expect(anchor.style.position).toBe("fixed");
    expect(anchor.style.width).toBe("0px");
    expect(anchor.style.pointerEvents).toBe("none");
    expect(anchor.style.height).toBe("1px");
  });

  it("positions a panel against the caret anchor while open", () => {
    const input = field();
    const panel = document.createElement("div");
    document.body.append(input, panel);
    const caret = createCaretPanel({ isOpen: () => true, close: vi.fn() });

    caret.sync(panel, input);

    const anchor = document.querySelector<HTMLElement>("[data-mention-anchor]");
    expect(anchor).not.toBeNull();
    expect(anchor?.isConnected).toBe(true);
    expect(panel.style.position).toBe("fixed");
    expect(panel.style.left).toBe("0px");
    expect(panel.style.top).toBe("0px");
    caret.dispose();
    expect(document.querySelector("[data-mention-anchor]")).toBeNull();
  });

  it("does not close for a press in the field, but closes for Escape and outside press", () => {
    let open = true;
    const close = vi.fn(() => {
      open = false;
    });
    const input = field();
    const panel = document.createElement("div");
    const outside = document.createElement("button");
    document.body.append(input, panel, outside);
    const caret = createCaretPanel({ isOpen: () => open, close });
    caret.sync(panel, input);

    const fieldPress = new Event("pointerdown", { bubbles: true, cancelable: true });
    input.dispatchEvent(fieldPress);
    expect(close).not.toHaveBeenCalled();
    expect(fieldPress.defaultPrevented).toBe(false);

    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(close).toHaveBeenCalledTimes(1);

    open = true;
    close.mockClear();
    caret.sync(panel, input);
    const outsidePress = new Event("pointerdown", { bubbles: true, cancelable: true });
    outside.dispatchEvent(outsidePress);
    expect(close).toHaveBeenCalledTimes(1);
    expect(outsidePress.defaultPrevented).toBe(true);

    open = false;
    caret.sync(panel, input);
    close.mockClear();
    outside.dispatchEvent(new Event("pointerdown", { bubbles: true, cancelable: true }));
    expect(close).not.toHaveBeenCalled();
    caret.dispose();
  });
});
