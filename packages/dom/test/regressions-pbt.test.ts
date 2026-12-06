/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vite-plus/test";
import { forall, gen } from "../../../scripts/lib/verify-kit";
import {
  applyInertRegions,
  createRovingFocus,
  fieldKeepsCaretKey,
  focusables,
  placeFieldCaret,
  pushLayer,
  resizableCursor,
  tabOrder,
  trackFocusHeld,
} from "../src/index";
import type { ResizableDomDirection, RovingOrientation } from "../src/index";

const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) {
    cleanup();
  }
  document.body.innerHTML = "";
});

function buildGroup(
  count: number,
  disabledMask: readonly boolean[],
  hiddenMask: readonly boolean[],
  chosenIndex: number,
): { container: HTMLDivElement; items: HTMLButtonElement[] } {
  const container = document.createElement("div");
  const items: HTMLButtonElement[] = [];
  for (let i = 0; i < count; i += 1) {
    const btn = document.createElement("button");
    btn.textContent = `Item ${i}`;
    if (disabledMask[i]) {
      btn.setAttribute("disabled", "");
    }
    if (hiddenMask[i]) {
      btn.hidden = true;
    }
    if (i === chosenIndex) {
      btn.setAttribute("aria-selected", "true");
    }
    container.append(btn);
    items.push(btn);
  }
  document.body.append(container);
  return { container, items };
}

function keyDown(target: Element, key: string, shiftKey = false): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key,
    shiftKey,
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
}

describe("@bevelo/dom regression properties", () => {
  it("roving focus keeps at most one tab stop and respects disabled/hidden rules", () => {
    const stepGen = gen.record({
      kind: gen.pick(["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End", "Tab", "refresh", "toggle"] as const),
      index: gen.int(0, 7),
    });

    forall(
      gen.record({
        count: gen.int(1, 8),
        disabledBits: gen.int(0, 255),
        hiddenBits: gen.int(0, 255),
        chosen: gen.int(-1, 7),
        orientation: gen.pick<RovingOrientation>(["horizontal", "vertical"]),
        loop: gen.bool(),
        focusableWhenDisabled: gen.bool(),
        chooses: gen.bool(),
        rtl: gen.bool(),
        steps: gen.array(stepGen, 1, 14),
      }),
      (cfg) => {
        document.body.innerHTML = "";
        const disabledMask = Array.from({ length: cfg.count }, (_, i) => ((cfg.disabledBits >> i) & 1) === 1);
        const hiddenMask = Array.from({ length: cfg.count }, (_, i) => ((cfg.hiddenBits >> i) & 1) === 1);
        const { container, items } = buildGroup(cfg.count, disabledMask, hiddenMask, cfg.chosen);
        if (cfg.rtl) {
          container.setAttribute("dir", "rtl");
        }
        const roving = createRovingFocus(container, {
          orientation: cfg.orientation,
          loop: cfg.loop,
          focusableWhenDisabled: cfg.focusableWhenDisabled,
          chooses: cfg.chooses,
        });
        cleanups.push(() => roving.destroy());

        const isSkipped = (el: HTMLButtonElement): boolean =>
          el.hidden || (!cfg.focusableWhenDisabled && el.hasAttribute("disabled"));

        const assertTabStopValid = (): void => {
          const zeros = items.filter((el) => el.getAttribute("tabindex") === "0");
          const enabledCount = items.filter((el) => !isSkipped(el)).length;
          if (enabledCount === 0) {
            expect(zeros).toHaveLength(0);
          } else {
            expect(zeros).toHaveLength(1);
            expect(isSkipped(zeros[0]!)).toBe(false);
          }
          for (const item of items) {
            const tab = item.getAttribute("tabindex");
            expect(tab === "0" || tab === "-1").toBe(true);
          }
        };

        assertTabStopValid();

        for (const step of cfg.steps) {
          if (step.kind === "refresh") {
            roving.refresh();
          } else if (step.kind === "toggle") {
            const idx = step.index % cfg.count;
            const item = items[idx]!;
            if ((step.index & 1) === 0) {
              if (item.hasAttribute("disabled")) {
                item.removeAttribute("disabled");
              } else {
                item.setAttribute("disabled", "");
              }
            } else {
              item.hidden = !item.hidden;
            }
            roving.refresh();
          } else {
            const target =
              (document.activeElement instanceof Element && container.contains(document.activeElement)
                ? document.activeElement
                : items.find((el) => el.getAttribute("tabindex") === "0")) ?? container;
            keyDown(target, step.kind);
          }
          assertTabStopValid();
        }

        roving.destroy();
        for (const item of items) {
          expect(item.hasAttribute("tabindex")).toBe(false);
        }
      },
      { runs: 100 },
    );
  });

  it("roving focus enters from the edge when focus sits on the container itself", () => {
    forall(
      gen.record({
        count: gen.int(3, 7),
        chosen: gen.int(1, 5),
        orientation: gen.pick<RovingOrientation>(["horizontal", "vertical"]),
        rtl: gen.bool(),
        forward: gen.bool(),
      }),
      (cfg) => {
        document.body.innerHTML = "";
        const chosenIdx = Math.min(cfg.chosen, cfg.count - 2);
        const { container, items } = buildGroup(
          cfg.count,
          Array(cfg.count).fill(false),
          Array(cfg.count).fill(false),
          chosenIdx,
        );
        if (cfg.rtl) {
          container.setAttribute("dir", "rtl");
        }
        container.tabIndex = -1;
        const roving = createRovingFocus(container, { orientation: cfg.orientation });
        cleanups.push(() => roving.destroy());

        // Middle chosen item holds tabindex="0", but focus sits on the container itself.
        expect(items[chosenIdx]!.getAttribute("tabindex")).toBe("0");
        container.focus();

        const forwardKey =
          cfg.orientation === "vertical" ? "ArrowDown" : cfg.rtl ? "ArrowLeft" : "ArrowRight";
        const backwardKey =
          cfg.orientation === "vertical" ? "ArrowUp" : cfg.rtl ? "ArrowRight" : "ArrowLeft";
        keyDown(container, cfg.forward ? forwardKey : backwardKey);

        const expectedIndex = cfg.forward ? 0 : cfg.count - 1;
        expect(document.activeElement).toBe(items[expectedIndex]);
        expect(items[expectedIndex]!.getAttribute("tabindex")).toBe("0");
        roving.destroy();
      },
      { runs: 80 },
    );
  });

  it("resizableCursor reflects axis, limits, and RTL mirroring", () => {
    forall(
      gen.record({
        min: gen.int(0, 40),
        span: gen.int(10, 80),
        offset: gen.int(-10, 90),
        direction: gen.pick<ResizableDomDirection>(["horizontal", "vertical"]),
        rtl: gen.bool(),
        hasValue: gen.bool(),
      }),
      (cfg) => {
        const max = cfg.min + cfg.span;
        const now = cfg.min + cfg.offset;
        const value = cfg.hasValue ? { now, min: cfg.min, max } : undefined;
        const cursor = resizableCursor(value, cfg.direction, cfg.rtl);

        if (!cfg.hasValue) {
          expect(cursor).toBe(cfg.direction === "vertical" ? "ns-resize" : "ew-resize");
          return;
        }
        const atMin = now <= cfg.min + 1e-6;
        const atMax = now >= max - 1e-6;
        if (atMin === atMax) {
          expect(cursor).toBe(cfg.direction === "vertical" ? "ns-resize" : "ew-resize");
        } else if (cfg.direction === "vertical") {
          expect(cursor).toBe(atMin ? "s-resize" : "n-resize");
        } else {
          expect(cursor).toBe(atMin !== cfg.rtl ? "e-resize" : "w-resize");
        }
      },
      { runs: 200 },
    );
  });

  it("fieldKeepsCaretKey and placeFieldCaret agree across text lengths, selection, and RTL", () => {
    forall(
      gen.record({
        textLen: gen.int(0, 12),
        a: gen.int(0, 12),
        b: gen.int(0, 12),
        rtl: gen.bool(),
        isTextarea: gen.bool(),
        key: gen.pick(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "a"] as const),
      }),
      (cfg) => {
        document.body.innerHTML = "";
        const field = cfg.isTextarea
          ? document.createElement("textarea")
          : document.createElement("input");
        if (!cfg.isTextarea) {
          (field as HTMLInputElement).type = "text";
        }
        if (cfg.rtl) {
          field.setAttribute("dir", "rtl");
        }
        field.value = "x".repeat(cfg.textLen);
        const start = Math.min(cfg.a, cfg.b, cfg.textLen);
        const end = Math.min(Math.max(cfg.a, cfg.b), cfg.textLen);
        document.body.append(field);
        field.setSelectionRange(start, end);

        const event = new KeyboardEvent("keydown", { key: cfg.key });
        const keeps = fieldKeepsCaretKey(event, field);

        if (cfg.key === "Home" || cfg.key === "End") {
          expect(keeps).toBe(true);
        } else if (cfg.key === "ArrowUp" || cfg.key === "ArrowDown") {
          expect(keeps).toBe(cfg.isTextarea);
        } else if (cfg.key === "ArrowLeft" || cfg.key === "ArrowRight") {
          if (start !== end) {
            expect(keeps).toBe(true);
          } else {
            const backward = cfg.key === (cfg.rtl ? "ArrowRight" : "ArrowLeft");
            expect(keeps).toBe(backward ? start > 0 : end < cfg.textLen);
          }
        } else {
          expect(keeps).toBe(false);
        }

        placeFieldCaret(field, cfg.rtl);
        const expectedPos = cfg.rtl ? cfg.textLen : 0;
        expect(field.selectionStart).toBe(expectedPos);
        expect(field.selectionEnd).toBe(expectedPos);
      },
      { runs: 150 },
    );
  });

  it("focusables and tabOrder share the same set and respect positive tabindex and hiding", () => {
    forall(
      gen.array(
        gen.record({
          tabindex: gen.pick([undefined, -1, 0, 1, 2, 5] as const),
          disabled: gen.bool(),
          hidden: gen.bool(),
          inert: gen.bool(),
          ariaHidden: gen.bool(),
        }),
        1,
        10,
      ),
      (specs) => {
        document.body.innerHTML = "";
        const root = document.createElement("div");
        const buttons: HTMLButtonElement[] = [];
        for (let i = 0; i < specs.length; i += 1) {
          const spec = specs[i]!;
          const btn = document.createElement("button");
          btn.textContent = `b${i}`;
          if (spec.tabindex !== undefined) {
            btn.setAttribute("tabindex", String(spec.tabindex));
          }
          if (spec.disabled) btn.setAttribute("disabled", "");
          if (spec.hidden) btn.setAttribute("hidden", "");
          if (spec.inert) btn.setAttribute("inert", "");
          if (spec.ariaHidden) btn.setAttribute("aria-hidden", "true");
          root.append(btn);
          buttons.push(btn);
        }
        document.body.append(root);

        const docOrder = focusables(root);
        const tab = tabOrder(root);

        expect(tab.length).toBe(docOrder.length);
        expect(new Set(tab)).toEqual(new Set(docOrder));

        let seenNonPositive = false;
        let lastPositive = 0;
        for (const el of tab) {
          expect(el.hasAttribute("hidden")).toBe(false);
          expect(el.hasAttribute("inert")).toBe(false);
          expect(el.getAttribute("aria-hidden")).not.toBe("true");
          expect(el.hasAttribute("disabled")).toBe(false);
          expect(el.tabIndex).toBeGreaterThanOrEqual(0);
          if (el.tabIndex > 0) {
            expect(seenNonPositive).toBe(false);
            expect(el.tabIndex).toBeGreaterThanOrEqual(lastPositive);
            lastPositive = el.tabIndex;
          } else {
            seenNonPositive = true;
          }
        }
      },
      { runs: 120 },
    );
  });

  it("applyInertRegions preserves kept paths, live regions, and pre-existing inert siblings", () => {
    forall(
      gen.record({
        siblingCount: gen.int(1, 5),
        alreadyInertMask: gen.int(0, 31),
        hasLiveRegion: gen.bool(),
      }),
      (cfg) => {
        document.body.innerHTML = "";
        const wrapper = document.createElement("div");
        const kept = document.createElement("div");
        wrapper.append(kept);
        const wrapperSibling = document.createElement("div");
        wrapper.append(wrapperSibling);
        document.body.append(wrapper);

        const siblings: HTMLDivElement[] = [];
        for (let i = 0; i < cfg.siblingCount; i += 1) {
          const sib = document.createElement("div");
          if (((cfg.alreadyInertMask >> i) & 1) === 1) {
            sib.setAttribute("inert", "");
          }
          document.body.append(sib);
          siblings.push(sib);
        }

        const live = document.createElement("div");
        if (cfg.hasLiveRegion) {
          live.setAttribute("aria-live", "polite");
          document.body.append(live);
        }

        const release = applyInertRegions(document, { except: [kept] });

        expect(kept.hasAttribute("inert")).toBe(false);
        expect(wrapper.hasAttribute("inert")).toBe(false);
        expect(wrapperSibling.hasAttribute("inert")).toBe(true);
        for (const sib of siblings) {
          expect(sib.hasAttribute("inert")).toBe(true);
        }
        if (cfg.hasLiveRegion) {
          expect(live.hasAttribute("inert")).toBe(false);
        }

        release();
        expect(wrapperSibling.hasAttribute("inert")).toBe(false);
        for (let i = 0; i < siblings.length; i += 1) {
          const wasAlready = ((cfg.alreadyInertMask >> i) & 1) === 1;
          expect(siblings[i]!.hasAttribute("inert")).toBe(wasAlready);
        }
      },
      { runs: 80 },
    );
  });

  it("pushLayer dispatches Escape only to the top layer and respects declines", () => {
    forall(
      gen.array(
        gen.record({
          modal: gen.bool(),
          declines: gen.bool(),
        }),
        1,
        3,
      ),
      (layerSpecs) => {
        document.body.innerHTML = "";
        const dismissed: number[] = [];
        const pushed = layerSpecs.map((spec, idx) => {
          const el = document.createElement("div");
          document.body.append(el);
          const layer = pushLayer(el, {
            modal: spec.modal,
            onDismiss: () => {
              dismissed.push(idx);
              return spec.declines ? false : undefined;
            },
          });
          cleanups.push(() => layer.release());
          return layer;
        });

        const topIdx = layerSpecs.length - 1;
        const event = new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
        });
        document.dispatchEvent(event);

        expect(dismissed).toEqual([topIdx]);
        expect(event.defaultPrevented).toBe(!layerSpecs[topIdx]!.declines);

        for (let i = pushed.length - 1; i >= 0; i -= 1) {
          pushed[i]!.release();
        }
      },
      { runs: 60 },
    );
  });
});

describe("historical fix regressions (property-based)", () => {
  it("516737ee: an arrow pressed on a group's own focus enters from the edge it points at", () => {
    forall(
      gen.record({
        count: gen.int(3, 7),
        chosen: gen.int(0, 6),
        orientation: gen.pick<RovingOrientation>(["horizontal", "vertical"]),
        rtl: gen.bool(),
        forward: gen.bool(),
      }),
      (cfg) => {
        document.body.innerHTML = "";
        const chosenIdx = Math.min(cfg.chosen, cfg.count - 1);
        const { container, items } = buildGroup(
          cfg.count,
          Array(cfg.count).fill(false),
          Array(cfg.count).fill(false),
          chosenIdx,
        );
        if (cfg.rtl) {
          container.setAttribute("dir", "rtl");
        }
        container.tabIndex = -1;
        const roving = createRovingFocus(container, { orientation: cfg.orientation });
        cleanups.push(() => roving.destroy());
        container.focus();
        const forwardKey =
          cfg.orientation === "vertical" ? "ArrowDown" : cfg.rtl ? "ArrowLeft" : "ArrowRight";
        const backwardKey =
          cfg.orientation === "vertical" ? "ArrowUp" : cfg.rtl ? "ArrowRight" : "ArrowLeft";
        keyDown(container, cfg.forward ? forwardKey : backwardKey);
        expect(document.activeElement).toBe(items[cfg.forward ? 0 : cfg.count - 1]);
        roving.destroy();
      },
      { runs: 80 },
    );
  });

  it("f737b2a9: arrow movement skips hidden items and stops on disabled ones only when asked", () => {
    forall(
      gen.record({
        count: gen.int(3, 7),
        hidden: gen.array(gen.bool(), 6, 6),
        disabled: gen.array(gen.bool(), 6, 6),
        focusableWhenDisabled: gen.bool(),
      }),
      (cfg) => {
        document.body.innerHTML = "";
        const container = document.createElement("div");
        const items: HTMLButtonElement[] = [];
        for (let i = 0; i < cfg.count; i += 1) {
          const btn = document.createElement("button");
          btn.textContent = `Item ${i}`;
          // The first item is always a usable stop; the others may be hidden or disabled.
          if (i > 0 && cfg.hidden[i]) btn.hidden = true;
          if (i > 0 && cfg.disabled[i]) btn.setAttribute("aria-disabled", "true");
          container.append(btn);
          items.push(btn);
        }
        document.body.append(container);
        const roving = createRovingFocus(container, {
          orientation: "horizontal",
          focusableWhenDisabled: cfg.focusableWhenDisabled,
        });
        cleanups.push(() => roving.destroy());
        items[0]!.focus();
        keyDown(items[0]!, "ArrowRight");

        let expected = 0;
        for (let i = 1; i < cfg.count; i += 1) {
          if (!cfg.hidden[i] && (!cfg.disabled[i] || cfg.focusableWhenDisabled)) {
            expected = i;
            break;
          }
        }
        expect(document.activeElement).toBe(items[expected]);
        roving.destroy();
      },
      { runs: 120 },
    );
  });

  it("13a75cb3: Tab order visits positive tabindex stops first, lowest first, then the rest in document order", () => {
    forall(
      gen.array(gen.pick([-1, 0, 1, 2, 3]), 1, 8),
      (indexes) => {
        document.body.innerHTML = "";
        const root = document.createElement("div");
        const buttons = indexes.map((t, i) => {
          const btn = document.createElement("button");
          btn.textContent = `B${i}`;
          btn.setAttribute("tabindex", String(t));
          root.append(btn);
          return btn;
        });
        document.body.append(root);
        const expected = buttons
          .map((btn, i) => ({ btn, t: indexes[i]!, i }))
          .filter((entry) => entry.t >= 0)
          .sort(
            (a, b) =>
              (a.t > 0 ? 0 : 1) - (b.t > 0 ? 0 : 1) ||
              (a.t > 0 ? a.t - b.t : 0) ||
              a.i - b.i,
          )
          .map((entry) => entry.btn.textContent);
        expect(tabOrder(root).map((el) => el.textContent)).toEqual(expected);
      },
      { runs: 120 },
    );
  });

  it("20ef941c: a modal leaves its kept path and every live region reachable, and inerts the other body children", () => {
    forall(
      gen.record({
        siblings: gen.int(1, 4),
        depth: gen.int(0, 2),
        liveAt: gen.int(0, 3),
      }),
      (cfg) => {
        document.body.innerHTML = "";
        const tops: HTMLElement[] = [];
        let live: HTMLElement | undefined;
        for (let i = 0; i < cfg.siblings; i += 1) {
          const top = document.createElement("div");
          let host = top;
          for (let d = 0; d < cfg.depth; d += 1) {
            const child = document.createElement("div");
            host.append(child);
            host = child;
          }
          if (i === cfg.liveAt % cfg.siblings) {
            live = document.createElement("div");
            live.setAttribute("aria-live", "polite");
            host.append(live);
          }
          document.body.append(top);
          tops.push(top);
        }
        const modal = document.createElement("dialog");
        modal.setAttribute("aria-modal", "true");
        const modalButton = document.createElement("button");
        modal.append(modalButton);
        document.body.append(modal);

        const release = applyInertRegions(document, { except: [modal] });
        try {
          expect(modal.closest("[inert]")).toBeNull();
          expect(live!.closest("[inert]")).toBeNull();
          for (const top of tops) {
            const holdsLive = top.contains(live!);
            expect(top.hasAttribute("inert")).toBe(!holdsLive);
          }
        } finally {
          release();
        }
        expect(document.querySelectorAll("[inert]").length).toBe(0);
      },
      { runs: 100 },
    );
  });

  it("a63929fc: a focus loss with no target is held only when the panel's own close took the focus", () => {
    forall(
      gen.pick(["close", "leave", "drop"] as const),
      (scenario) => {
        document.body.innerHTML = "";
        const panel = document.createElement("div");
        const inside = document.createElement("button");
        panel.append(inside);
        const outside = document.createElement("button");
        document.body.append(panel, outside);
        const track = trackFocusHeld(panel, true);
        cleanups.push(() => track.release());

        if (scenario === "leave") {
          inside.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: outside }));
          expect(track.held()).toBe(false);
        } else {
          inside.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
          if (scenario === "close") {
            panel.hidden = true;
            expect(track.held()).toBe(true);
          } else {
            expect(track.held()).toBe(false);
          }
        }
        track.release();
      },
      { runs: 30 },
    );
  });
});
