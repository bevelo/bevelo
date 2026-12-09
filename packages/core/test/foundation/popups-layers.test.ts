import { describe, expect, it } from "vite-plus/test";
import {
  acceptsDismissal,
  createLayerStack,
  decideDismissal,
  decideFocusRestore,
  escapeOwner,
  inertMarkers,
  outsidePressFocusRestore,
  topLayer,
} from "../../src/foundation/popups";
import type { LayerEntry, LayerPolicy } from "../../src/foundation/popups";

/** The entry shape a stack produces, for the pure functions that take a snapshot. */
function entry(id: number, marker: string, policy: LayerPolicy = {}): LayerEntry {
  return {
    id,
    marker,
    modal: policy.modal === true,
    escape: policy.escape !== false,
    outsidePress: policy.outsidePress !== false,
    focusOut: policy.focusOut === true,
    scroll: policy.scroll === true,
  };
}

describe("layer stack", () => {
  it("stacks layers bottom to top and numbers them", () => {
    const stack = createLayerStack();
    const page = stack.push("page");
    const menu = stack.push("menu");
    expect(stack.depth()).toBe(2);
    expect(stack.top()?.marker).toBe("menu");
    expect(menu.id).toBeGreaterThan(page.id);
    expect(stack.entries().map((layer) => layer.marker)).toEqual(["page", "menu"]);
    expect(stack.isTop(menu)).toBe(true);
    expect(stack.isTop(page)).toBe(false);
  });

  it("fills in a policy's defaults: a panel a pointer opened", () => {
    const stack = createLayerStack();
    const handle = stack.push("popover");
    expect(stack.top()).toEqual({
      id: handle.id,
      marker: "popover",
      modal: false,
      escape: true,
      outsidePress: true,
      focusOut: false,
      scroll: false,
    });
  });

  it("takes every policy field from the caller", () => {
    const stack = createLayerStack();
    stack.push("dialog", { modal: true, focusOut: true, scroll: true, outsidePress: false });
    expect(stack.top()).toMatchObject({
      modal: true,
      escape: true,
      outsidePress: false,
      focusOut: true,
      scroll: true,
    });
  });

  it("releases a layer wherever it sits, and releasing twice does nothing", () => {
    const stack = createLayerStack();
    const first = stack.push("first");
    const second = stack.push("second");
    second.release();
    // The handle's own release discards the answer the stack method returns.
    expect(stack.release(second)).toBe(false);
    expect(stack.depth()).toBe(1);
    expect(stack.top()?.marker).toBe("first");
    expect(stack.release(first)).toBe(true);
    expect(stack.depth()).toBe(0);
    expect(stack.release(first)).toBe(false);
  });

  it("pops the innermost layer, and returns nothing when empty", () => {
    const stack = createLayerStack();
    expect(stack.pop()).toBeUndefined();
    stack.push("a");
    stack.push("b");
    expect(stack.pop()?.marker).toBe("b");
    expect(stack.pop()?.marker).toBe("a");
    expect(stack.pop()).toBeUndefined();
    expect(stack.depth()).toBe(0);
  });

  it("hands out a copy, so releasing while iterating is safe", () => {
    const stack = createLayerStack();
    const handles = new Map<string, ReturnType<typeof stack.push>>();
    for (const marker of ["a", "b"]) {
      handles.set(marker, stack.push(marker));
    }
    const snapshot = stack.entries();
    expect(snapshot).not.toBe(stack.entries());
    const kept: string[] = [];
    for (const layer of snapshot) {
      kept.push(layer.marker);
      handles.get(layer.marker)?.release();
    }
    expect(kept).toEqual(["a", "b"]);
    expect(stack.depth()).toBe(0);
  });

  it("keeps a layer's id stable while layers above come and go", () => {
    const stack = createLayerStack();
    const dialog = stack.push("dialog");
    const menu = stack.push("menu");
    stack.release(menu);
    expect(stack.top()?.id).toBe(dialog.id);
    expect(stack.depth()).toBe(1);
  });

  it("accepts any marker, including an empty one", () => {
    const stack = createLayerStack();
    stack.push("");
    expect(topLayer(stack.entries())?.marker).toBe("");
  });
});

describe("escape ownership", () => {
  it("gives Escape to the innermost layer that accepts it", () => {
    const entries = [entry(1, "dialog"), entry(2, "menu")];
    expect(escapeOwner(entries)?.marker).toBe("menu");
    expect(escapeOwner([entry(1, "dialog", { escape: false })])).toBeUndefined();
  });

  it("passes Escape down past a decoration that opts out of it", () => {
    const entries = [entry(1, "dialog"), entry(2, "toast", { escape: false })];
    expect(escapeOwner(entries)?.marker).toBe("dialog");
  });

  it("stops at a modal that declines Escape, because nothing under it is reachable", () => {
    const entries = [entry(1, "page-dialog"), entry(2, "confirm", { modal: true, escape: false })];
    expect(escapeOwner(entries)).toBeUndefined();
  });

  it("answers nothing at all for no layers", () => {
    expect(escapeOwner([])).toBeUndefined();
    expect(topLayer([])).toBeUndefined();
  });
});

describe("inert markers", () => {
  it("answers nothing while no layer is modal", () => {
    expect(inertMarkers([entry(1, "popover"), entry(2, "tooltip")])).toEqual([]);
  });

  it("marks everything under the topmost modal", () => {
    expect(
      inertMarkers([entry(1, "page"), entry(2, "dialog", { modal: true }), entry(3, "menu")]),
    ).toEqual(["page"]);
  });

  it("marks what is under a modal even when another modal is further down", () => {
    expect(
      inertMarkers([
        entry(1, "page"),
        entry(2, "sheet", { modal: true }),
        entry(3, "dialog", { modal: true }),
      ]),
    ).toEqual(["page", "sheet"]);
  });

  it("marks nothing when the modal is the bottom layer", () => {
    expect(inertMarkers([entry(1, "dialog", { modal: true }), entry(2, "menu")])).toEqual([]);
  });

  it("reports one marker per element, however many layers name it", () => {
    expect(
      inertMarkers([
        entry(1, "page"),
        entry(2, "page"),
        entry(3, "dialog", { modal: true }),
      ]),
    ).toEqual(["page"]);
  });
});

describe("dismissal policy", () => {
  const menu = entry(1, "menu", { focusOut: true });
  const dialog = entry(2, "dialog", { modal: true });

  it("closes the innermost layer that accepts the gesture", () => {
    expect(decideDismissal([menu], { kind: "outside-press" })).toEqual({
      action: "close",
      layer: menu,
      kind: "outside-press",
    });
    expect(decideDismissal([menu], { kind: "focus-out" })).toMatchObject({ action: "close" });
    expect(decideDismissal([menu], { kind: "escape-key" })).toMatchObject({ action: "close" });
  });

  it("leaves a gesture alone when it happened inside the popup", () => {
    for (const kind of ["outside-press", "focus-out", "scroll"] as const) {
      expect(decideDismissal([menu], { kind, inside: true })).toEqual({
        action: "ignore",
        reason: "inside-event",
      });
    }
    // Escape has no inside: it is a key, not a place.
    expect(decideDismissal([menu], { kind: "escape-key", inside: true })).toMatchObject({
      action: "close",
    });
  });

  it("ignores a gesture the innermost layer does not accept", () => {
    expect(decideDismissal([menu], { kind: "scroll" })).toEqual({
      action: "ignore",
      reason: "not-accepted",
    });
    const tooltip = entry(1, "tooltip", { outsidePress: false });
    expect(decideDismissal([tooltip], { kind: "outside-press" })).toEqual({
      action: "ignore",
      reason: "not-accepted",
    });
  });

  it("asks before discarding work on a deliberate gesture", () => {
    const holds = () => true;
    expect(decideDismissal([dialog], { kind: "escape-key", refuses: holds })).toEqual({
      action: "ask",
      layer: dialog,
      kind: "escape-key",
    });
    expect(decideDismissal([dialog], { kind: "outside-press", refuses: holds })).toMatchObject({
      action: "ask",
    });
  });

  it("refuses an incidental gesture silently, because nobody asked to discard anything", () => {
    const menuHolding = entry(1, "menu", { focusOut: true, scroll: true });
    for (const kind of ["focus-out", "scroll"] as const) {
      expect(decideDismissal([menuHolding], { kind, refuses: () => true })).toEqual({
        action: "ignore",
        reason: "refused",
      });
    }
  });

  it("tells an empty page apart from a modal that holds the key", () => {
    expect(decideDismissal([], { kind: "escape-key" })).toEqual({
      action: "ignore",
      reason: "no-open-layer",
    });
    expect(
      decideDismissal([entry(1, "permanent", { modal: true, escape: false })], {
        kind: "escape-key",
      }),
    ).toEqual({ action: "ignore", reason: "held-by-modal" });
  });

  it("says a layer opted out of Escape rather than inventing a modal", () => {
    expect(
      decideDismissal([entry(1, "toast", { escape: false })], { kind: "escape-key" }),
    ).toEqual({ action: "ignore", reason: "not-accepted" });
  });

  it("hears a press at the top layer only, so one press closes one layer", () => {
    const lower = entry(1, "popover");
    const upper = entry(2, "menu");
    expect(decideDismissal([lower, upper], { kind: "outside-press" })).toMatchObject({
      action: "close",
      layer: upper,
    });
  });

  it("asks about the layer the stack picked, and answers the same question twice", () => {
    const asked: string[] = [];
    const refuses = (layer: LayerEntry): boolean => {
      asked.push(layer.marker);
      // A refusal that asks the same question again must not disturb the answer.
      expect(decideDismissal([layer], { kind: "outside-press" }).action).toBe("close");
      return false;
    };
    const request = { kind: "outside-press" as const, refuses };
    expect(decideDismissal([menu], request)).toMatchObject({ action: "close" });
    expect(decideDismissal([menu], request)).toMatchObject({ action: "close" });
    expect(asked).toEqual(["menu", "menu"]);
  });

  it("reports what each layer accepts", () => {
    expect(acceptsDismissal(menu, "escape-key")).toBe(true);
    expect(acceptsDismissal(menu, "scroll")).toBe(false);
    expect(acceptsDismissal(dialog, "outside-press")).toBe(true);
    expect(acceptsDismissal(entry(3, "quiet", { escape: false, outsidePress: false }), "outside-press")).toBe(
      false,
    );
  });
});

describe("focus restoration", () => {
  it("sends focus back to an opener that is still there", () => {
    expect(
      decideFocusRestore({
        opener: { exists: true, focusable: true },
        tookFocus: true,
        focusInside: true,
      }),
    ).toEqual({ to: "opener" });
  });

  it("gives nothing back when the popup never took focus", () => {
    expect(
      decideFocusRestore({
        opener: { exists: true, focusable: true },
        tookFocus: false,
        focusInside: false,
      }),
    ).toEqual({ to: "none", reason: "popup-held-no-focus" });
  });

  it("does not take focus back from where the user moved it", () => {
    expect(
      decideFocusRestore({
        opener: { exists: true, focusable: true },
        tookFocus: true,
        focusInside: false,
      }),
    ).toEqual({ to: "none", reason: "focus-moved-away" });
  });

  it("falls back to the document for an opener that is gone or unusable", () => {
    expect(
      decideFocusRestore({ opener: undefined, tookFocus: true, focusInside: true }),
    ).toEqual({ to: "body", reason: "no-opener" });
    expect(
      decideFocusRestore({
        opener: { exists: false, focusable: true },
        tookFocus: true,
        focusInside: true,
      }),
    ).toEqual({ to: "body", reason: "opener-gone" });
    expect(
      decideFocusRestore({
        opener: { exists: true, focusable: false },
        tookFocus: true,
        focusInside: true,
      }),
    ).toEqual({ to: "body", reason: "opener-unfocusable" });
  });

  it("keeps focus on a focusable outside target and returns it after an empty press", () => {
    expect(outsidePressFocusRestore({ type: "pointerdown", focusable: true, consumed: false })).toBe(false);
    expect(outsidePressFocusRestore({ type: "pointerdown", focusable: false, consumed: false })).toBe("later");
    expect(outsidePressFocusRestore({ type: "click", focusable: false, consumed: false })).toBe(true);
    expect(outsidePressFocusRestore({ type: "pointerdown", focusable: true, consumed: true })).toBe("later");
  });

  it("answers the same question twice with the same decision", () => {
    const input = {
      opener: { exists: true, focusable: false },
      tookFocus: true,
      focusInside: true,
    };
    expect(decideFocusRestore(input)).toEqual(decideFocusRestore(input));
  });
});
