import { afterEach, describe, expect, it } from "vite-plus/test";
import { attach } from "../src/attaching";
import { flush } from "../src/signal";
import { atom } from "../src/signal";
import {
  SWIPE_FLICK_VELOCITY,
  SWIPE_FULL_FRACTION,
  SWIPE_RUBBER,
  swipeIsFull,
  swipeKeySide,
  swipeOffset,
  swipeRelease,
  swipeSideForOffset,
} from "../src/foundation/direct-manipulation/swipe";
import type { SwipeOpen } from "../src/foundation/direct-manipulation/swipe";
import { attachedSwipeRow, bindSwipeActions, createSwipeActions } from "../src/interactions";

afterEach(() => {
  document.body.innerHTML = "";
});

/** jsdom reports zero widths; the binder asks, the test answers. */
const widthOf = (element: Element): number =>
  Number(element.getAttribute("data-width") ?? "0");

function list(markers: "part" | "swipe" = "part"): HTMLElement {
  const attrs =
    markers === "part"
      ? {
          row: 'data-part="swipe-row"',
          content: 'data-part="swipe-content"',
          actions: 'data-part="swipe-actions"',
        }
      : {
          row: "data-swipe-row",
          content: "data-swipe-content",
          actions: "data-swipe-actions",
        };
  const root = document.createElement("ul");
  root.innerHTML = `
    <li ${attrs.row} data-value="a" data-width="200" tabindex="0">
      <div ${attrs.actions} data-side="start" data-width="80"><button type="button">Archive</button></div>
      <div ${attrs.content} data-width="200">Row A</div>
      <div ${attrs.actions} data-side="end" data-width="80"><button type="button">Delete</button></div>
    </li>`;
  document.body.append(root);
  return root;
}

function rowOf(root: ParentNode): HTMLElement {
  const row = root.querySelector<HTMLElement>(
    "[data-part='swipe-row'], [data-swipe-row]",
  );
  if (row === null) throw new Error("no row");
  return row;
}

function contentOf(root: ParentNode): HTMLElement {
  const content = root.querySelector<HTMLElement>(
    "[data-part='swipe-content'], [data-swipe-content]",
  );
  if (content === null) throw new Error("no content");
  return content;
}

function pointer(
  target: Element | Document,
  type: string,
  init: PointerEventInit = {},
  timeStamp?: number,
): void {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true,
    ...init,
  });
  if (timeStamp !== undefined) {
    // jsdom stamps events from the wall clock. A flick test needs a fixed
    // interval, or a loaded machine turns the same 10ms gesture into seconds
    // and the release stops being a flick.
    Object.defineProperty(event, "timeStamp", { value: timeStamp });
  }
  target.dispatchEvent(event);
}

function key(target: Element, name: string, init: KeyboardEventInit = {}): void {
  target.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: name,
      bubbles: true,
      cancelable: true,
      ...init,
    }),
  );
}

const tick = (ms = 5): Promise<void> => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// The pure decisions.
// ---------------------------------------------------------------------------

describe("swipe decisions", () => {
  it("maps a physical offset to the side it reveals, per direction", () => {
    expect(swipeSideForOffset(0, false)).toBeNull();
    expect(swipeSideForOffset(10, false)).toBe("start");
    expect(swipeSideForOffset(-10, false)).toBe("end");
    expect(swipeSideForOffset(10, true)).toBe("end");
    expect(swipeSideForOffset(-10, true)).toBe("start");
  });

  it("clamps to the trays' reach and damps over-travel", () => {
    expect(swipeOffset(50, 80, 80)).toBe(50);
    expect(swipeOffset(200, 80, 80)).toBe(80 + 120 * SWIPE_RUBBER);
    expect(swipeOffset(-200, 80, 80)).toBe(-80 - 120 * SWIPE_RUBBER);
  });

  it("a side with no tray clamps at zero", () => {
    expect(swipeOffset(100, 0, 80)).toBe(40); // 0 + 100*0.4
    expect(swipeOffset(-100, 80, 0)).toBe(-40);
  });

  it("release: position past half the tray opens; short of it closes", () => {
    const base = {
      velocity: 0,
      rtl: false,
      startWidth: 80,
      endWidth: 80,
      rowWidth: 200,
    };
    expect(swipeRelease({ ...base, offset: 50 })).toEqual({ kind: "open", side: "start" });
    expect(swipeRelease({ ...base, offset: 30 })).toEqual({ kind: "close" });
    expect(swipeRelease({ ...base, offset: -50 })).toEqual({ kind: "open", side: "end" });
  });

  it("release: a full swipe is an action, flick or not", () => {
    const base = {
      velocity: 0,
      rtl: false,
      startWidth: 80,
      endWidth: 80,
      rowWidth: 200,
      fullSwipe: SWIPE_FULL_FRACTION,
    };
    // 128 >= 120 and a start tray exists.
    expect(swipeRelease({ ...base, offset: 128 })).toEqual({ kind: "action", side: "start" });
    // Same travel with no start tray falls through to flick/position rules.
    expect(swipeRelease({ ...base, offset: 128, startWidth: 0 })).toEqual({ kind: "close" });
  });

  it("release: a flick opens the side it travelled toward even short of half", () => {
    const base = {
      rtl: false,
      startWidth: 80,
      endWidth: 80,
      rowWidth: 200,
    };
    expect(
      swipeRelease({ ...base, offset: 10, velocity: SWIPE_FLICK_VELOCITY + 0.1 }),
    ).toEqual({ kind: "open", side: "start" });
    expect(
      swipeRelease({ ...base, offset: -10, velocity: -(SWIPE_FLICK_VELOCITY + 0.1) }),
    ).toEqual({ kind: "open", side: "end" });
    // Below the flick threshold, position decides: 10 < 40 closes.
    expect(swipeRelease({ ...base, offset: 10, velocity: 0.1 })).toEqual({ kind: "close" });
  });

  it("keySide: arrows point at the tray they open, mirrored in RTL", () => {
    expect(swipeKeySide("ArrowLeft", false)).toBe("start");
    expect(swipeKeySide("ArrowRight", false)).toBe("end");
    expect(swipeKeySide("ArrowLeft", true)).toBe("end");
    expect(swipeKeySide("ArrowRight", true)).toBe("start");
    expect(swipeKeySide("Enter", false)).toBeNull();
    expect(swipeKeySide("Escape", false)).toBeNull();
  });

  it("isFull shares the release fraction", () => {
    expect(swipeIsFull(120, 200)).toBe(true);
    expect(swipeIsFull(119, 200)).toBe(false);
    expect(swipeIsFull(-120, 200, 0.5)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// The binder.
// ---------------------------------------------------------------------------

describe("createSwipeActions bind", () => {
  it("drag writes transient state, release commits open and projects the attr", async () => {
    const root = list();
    const announced: string[] = [];
    const behavior = createSwipeActions({ widthOf, flickVelocity: 1e9 });
    const cleanup = behavior.bind(root, { announce: (t) => announced.push(t) });
    const row = rowOf(root);
    const content = contentOf(root);

    pointer(content, "pointerdown", { clientX: 100, clientY: 10 });
    pointer(document.body, "pointermove", { clientX: 140, clientY: 10 });

    expect(row.getAttribute("data-swipe-dragging")).toBe("");
    expect(content.style.getPropertyValue("--swipe-x")).toBe("40px");
    expect(behavior.state.draft()).toEqual({ key: "a", x: 40, full: false });

    pointer(document.body, "pointermove", { clientX: 180, clientY: 10 });
    await tick();
    pointer(document.body, "pointerup", { clientX: 180, clientY: 10 });

    expect(behavior.api.current()).toEqual({ key: "a", side: "start" });
    expect(behavior.state.draft()).toBeNull();
    flush();
    expect(row.getAttribute("data-swipe-open")).toBe("start");
    // Transient writes are gone; the gesture left no residue.
    expect(row.hasAttribute("data-swipe-dragging")).toBe(false);
    expect(content.style.getPropertyValue("--swipe-x")).toBe("");
    expect(announced).toEqual(["Swipe actions revealed"]);
    cleanup();
    behavior.dispose();
  });

  it("a drag that never passes half the tray closes without committing", async () => {
    const root = list();
    const behavior = createSwipeActions({ widthOf, flickVelocity: 1e9 });
    const cleanup = behavior.bind(root, { announce: () => {} });
    const content = contentOf(root);

    pointer(content, "pointerdown", { clientX: 100, clientY: 10 });
    pointer(document.body, "pointermove", { clientX: 120, clientY: 10 }); // 20px < 40
    await tick();
    pointer(document.body, "pointerup", { clientX: 120, clientY: 10 });

    expect(behavior.api.current()).toBeNull();
    cleanup();
    behavior.dispose();
  });

  it("pointercancel drops the gesture and restores the transient writes", () => {
    const root = list();
    const behavior = createSwipeActions({ widthOf });
    const cleanup = behavior.bind(root, { announce: () => {} });
    const row = rowOf(root);
    const content = contentOf(root);

    pointer(content, "pointerdown", { clientX: 100, clientY: 10 });
    pointer(document.body, "pointermove", { clientX: 160, clientY: 10 });
    expect(content.style.getPropertyValue("--swipe-x")).not.toBe("");

    pointer(document.body, "pointercancel");
    expect(behavior.state.draft()).toBeNull();
    expect(behavior.api.current()).toBeNull();
    expect(row.hasAttribute("data-swipe-dragging")).toBe(false);
    expect(content.style.getPropertyValue("--swipe-x")).toBe("");
    cleanup();
    behavior.dispose();
  });

  it("Escape mid-gesture cancels; Escape at rest closes the open row", async () => {
    const root = list();
    const behavior = createSwipeActions({ widthOf, flickVelocity: 1e9 });
    const cleanup = behavior.bind(root, { announce: () => {} });
    const row = rowOf(root);
    const content = contentOf(root);

    pointer(content, "pointerdown", { clientX: 100, clientY: 10 });
    pointer(document.body, "pointermove", { clientX: 160, clientY: 10 });
    key(document.body, "Escape");
    expect(behavior.state.draft()).toBeNull();
    expect(content.style.getPropertyValue("--swipe-x")).toBe("");

    behavior.api.open("a", "end");
    flush();
    expect(row.getAttribute("data-swipe-open")).toBe("end");
    key(row, "Escape");
    expect(behavior.api.current()).toBeNull();
    flush();
    expect(row.hasAttribute("data-swipe-open")).toBe(false);
    cleanup();
    behavior.dispose();
  });

  it("arrows open the pointed side and move focus into the tray", () => {
    const root = list();
    const behavior = createSwipeActions({ widthOf });
    const cleanup = behavior.bind(root, { announce: () => {} });
    const row = rowOf(root);

    key(row, "ArrowLeft");
    expect(behavior.api.current()).toEqual({ key: "a", side: "start" });
    flush();
    expect(row.getAttribute("data-swipe-open")).toBe("start");
    // Focus landed on the revealed tray's button.
    expect(document.activeElement?.textContent).toBe("Archive");

    key(row, "ArrowRight");
    expect(behavior.api.current()).toEqual({ key: "a", side: "end" });
    cleanup();
    behavior.dispose();
  });

  it("RTL mirrors the arrow and the drag side", async () => {
    const root = list();
    rowOf(root).setAttribute("dir", "rtl");
    const behavior = createSwipeActions({ widthOf, flickVelocity: 1e9 });
    const cleanup = behavior.bind(root, { announce: () => {} });
    const row = rowOf(root);
    const content = contentOf(root);

    key(row, "ArrowLeft");
    expect(behavior.api.current()).toEqual({ key: "a", side: "end" });
    behavior.api.close();
    flush();

    // A leftward drag in RTL reveals "start" (the reading-start edge is right).
    pointer(content, "pointerdown", { clientX: 100, clientY: 10 });
    pointer(document.body, "pointermove", { clientX: 40, clientY: 10 });
    await tick();
    pointer(document.body, "pointerup", { clientX: 40, clientY: 10 });
    expect(behavior.api.current()).toEqual({ key: "a", side: "start" });
    cleanup();
    behavior.dispose();
  });

  it("a full swipe runs onFullSwipe; true closes, false opens", async () => {
    const ran: string[] = [];
    const root = list();
    const behavior = createSwipeActions({
      widthOf,
      flickVelocity: 1e9,
      onFullSwipe: (key, side) => {
        ran.push(`${key}:${side}`);
        return true;
      },
    });
    const cleanup = behavior.bind(root, { announce: () => {} });
    const content = contentOf(root);

    pointer(content, "pointerdown", { clientX: 300, clientY: 10 });
    // 200px of travel damps to 128 >= 120 (60% of 200) → full swipe.
    pointer(document.body, "pointermove", { clientX: 500, clientY: 10 });
    await tick();
    pointer(document.body, "pointerup", { clientX: 500, clientY: 10 });

    expect(ran).toEqual(["a:start"]);
    expect(behavior.api.current()).toBeNull();
    cleanup();
    behavior.dispose();

    // Returning false falls back to a normal open.
    const root2 = list();
    const behavior2 = createSwipeActions({
      widthOf,
      flickVelocity: 1e9,
      onFullSwipe: () => false,
    });
    const cleanup2 = behavior2.bind(root2, { announce: () => {} });
    pointer(contentOf(root2), "pointerdown", { clientX: 300, clientY: 10 });
    pointer(document.body, "pointermove", { clientX: 500, clientY: 10 });
    await tick();
    pointer(document.body, "pointerup", { clientX: 500, clientY: 10 });
    expect(behavior2.api.current()).toEqual({ key: "a", side: "start" });
    cleanup2();
    behavior2.dispose();
  });

  it("a flick opens the travelled side even short of half the tray", async () => {
    const root = list();
    const behavior = createSwipeActions({ widthOf }); // default flickVelocity
    const cleanup = behavior.bind(root, { announce: () => {} });
    const content = contentOf(root);

    pointer(content, "pointerdown", { clientX: 100, clientY: 10 }, 1_000);
    pointer(document.body, "pointermove", { clientX: 115, clientY: 10 }, 1_000); // 15px, past slop
    await tick(10);
    // The release keeps travelling: 15px over exactly 10ms is a 1.5px/ms flick.
    pointer(document.body, "pointerup", { clientX: 130, clientY: 10 }, 1_010);

    // dt>0 makes velocity huge → flick → open start despite 15 < 40.
    expect(behavior.api.current()).toEqual({ key: "a", side: "start" });
    cleanup();
    behavior.dispose();
  });

  it("disabled rows refuse the gesture; vertical travel is a scroll", async () => {
    const root = list();
    const behavior = createSwipeActions({
      widthOf,
      flickVelocity: 1e9,
      disabled: (key) => key === "a",
    });
    const cleanup = behavior.bind(root, { announce: () => {} });
    const content = contentOf(root);

    pointer(content, "pointerdown", { clientX: 100, clientY: 10 });
    pointer(document.body, "pointermove", { clientX: 180, clientY: 10 });
    await tick();
    pointer(document.body, "pointerup", { clientX: 180, clientY: 10 });
    expect(behavior.api.current()).toBeNull();
    expect(content.style.getPropertyValue("--swipe-x")).toBe("");

    // Vertical-first travel ends the gesture as a scroll, never a swipe.
    const behavior2 = createSwipeActions({ widthOf, flickVelocity: 1e9 });
    const cleanup2 = behavior2.bind(root, { announce: () => {} });
    pointer(content, "pointerdown", { clientX: 100, clientY: 10 });
    pointer(document.body, "pointermove", { clientX: 105, clientY: 60 }); // mostly vertical
    pointer(document.body, "pointermove", { clientX: 180, clientY: 10 });
    await tick();
    pointer(document.body, "pointerup", { clientX: 180, clientY: 10 });
    expect(behavior2.api.current()).toBeNull();
    cleanup();
    cleanup2();
    behavior.dispose();
    behavior2.dispose();
  });

  it("a press inside an action tray belongs to the button, not the gesture", async () => {
    const root = list();
    const behavior = createSwipeActions({ widthOf, flickVelocity: 1e9 });
    const cleanup = behavior.bind(root, { announce: () => {} });
    const button = root.querySelector<HTMLElement>("[data-side='start'] button")!;

    pointer(button, "pointerdown", { clientX: 20, clientY: 10 });
    pointer(document.body, "pointermove", { clientX: 120, clientY: 10 });
    await tick();
    pointer(document.body, "pointerup", { clientX: 120, clientY: 10 });
    expect(behavior.api.current()).toBeNull();
    expect(behavior.state.draft()).toBeNull();
    cleanup();
    behavior.dispose();
  });

  it("honours a controlled open atom and reports through onOpenChange once", () => {
    const root = list();
    const open = atom<SwipeOpen | null>(null);
    const changes: (SwipeOpen | null)[] = [];
    const behavior = createSwipeActions({
      open,
      widthOf,
      onOpenChange: (next) => changes.push(next),
    });
    const cleanup = behavior.bind(root, { announce: () => {} });

    behavior.api.open("a", "start");
    behavior.api.open("a", "start"); // same value: no second report
    flush();
    expect(open()).toEqual({ key: "a", side: "start" });
    expect(changes).toEqual([{ key: "a", side: "start" }]);
    expect(rowOf(root).getAttribute("data-swipe-open")).toBe("start");
    cleanup();
    behavior.dispose();
  });

  it("cleanup mid-gesture restores everything it wrote", () => {
    const root = list();
    const behavior = createSwipeActions({ widthOf });
    const cleanup = behavior.bind(root, { announce: () => {} });
    const row = rowOf(root);
    const content = contentOf(root);

    pointer(content, "pointerdown", { clientX: 100, clientY: 10 });
    pointer(document.body, "pointermove", { clientX: 160, clientY: 10 });
    cleanup();
    expect(behavior.state.draft()).toBeNull();
    expect(row.hasAttribute("data-swipe-dragging")).toBe(false);
    expect(content.style.getPropertyValue("--swipe-x")).toBe("");
    behavior.dispose();
  });
});

// ---------------------------------------------------------------------------
// bindSwipeActions and the attachable.
// ---------------------------------------------------------------------------

describe("bindSwipeActions", () => {
  it("binds and releases in one call", () => {
    const root = list();
    const unbind = bindSwipeActions(root, { widthOf, announce: () => {} });
    key(rowOf(root), "ArrowRight");
    flush();
    expect(rowOf(root).getAttribute("data-swipe-open")).toBe("end");
    unbind();
    // After release the key does nothing.
    key(rowOf(root), "ArrowLeft");
    flush();
    expect(rowOf(root).getAttribute("data-swipe-open")).toBe("end");
  });
});

describe("attachedSwipeRow", () => {
  it("drives host markup through data-swipe-* markers and restores attrs", () => {
    const root = list("swipe");
    const opened: (SwipeOpen | null)[] = [];
    const handle = attach(attachedSwipeRow, {
      root,
      props: { onOpenChange: (next: SwipeOpen | null) => opened.push(next) },
    });
    const row = rowOf(root);

    handle.api.open("a", "end");
    flush();
    expect(row.getAttribute("data-swipe-open")).toBe("end");
    expect(opened).toEqual([{ key: "a", side: "end" }]);

    handle.api.close();
    flush();
    expect(row.hasAttribute("data-swipe-open")).toBe(false);

    handle.dispose();
    expect(row.hasAttribute("data-swipe-open")).toBe(false);
  });

  it("swipes host markup with the restoring sink", async () => {
    const root = list("swipe");
    const handle = attach(attachedSwipeRow, { root, props: {} });
    const row = rowOf(root);
    const content = contentOf(root);

    // The attach path has no widthOf option on the attachable; rows measure 0
    // in jsdom, so assert the gesture mechanics, not the verdict.
    pointer(content, "pointerdown", { clientX: 100, clientY: 10 });
    pointer(document.body, "pointermove", { clientX: 160, clientY: 10 });
    expect(row.getAttribute("data-swipe-dragging")).toBe("");
    expect(content.style.getPropertyValue("--swipe-x")).not.toBe("");
    pointer(document.body, "pointercancel");
    expect(row.hasAttribute("data-swipe-dragging")).toBe(false);
    handle.dispose();
  });
});
