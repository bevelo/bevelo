import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  activeElement,
  beginEnter,
  bindDismissals,
  bindFocusFlow,
  bindLayerPresence,
  bindPersistentLayer,
  carouselCaptureRegion,
  carouselReleaseRegion,
  carouselViewportExtent,
  createTimelinePositions,
  createWaterfallChartRoving,
  existingLayerRoot,
  hoverCapability,
  imageCropperAnchor,
  imageCropperCaptureViewport,
  imageCropperReleaseViewport,
  imageCropperViewportPoint,
  imageCropperViewportSize,
  inPersistentLayer,
  inputMovementStaysWithin,
  inputTargetWithin,
  isFocused,
  portalOwnerOf,
  prepareAnnouncements,
  promoteTopLayer,
  pushLayer,
  refreshResizableCursor,
  registerPortal,
  registerResizableHandle,
  releaseResizableHandle,
  rememberFocus,
  resizableCursor,
  resizableSpace,
  resolveSource,
  setLayerRoot,
  startDragSession,
  startPadSession,
  supportsTopLayer,
  tablePressBelongsToRow,
  trackResizableDrag,
  trapFocus,
  treeGridPressBelongsToRow,
  whenSettled,
} from "../src/index";
import { isTabbable, radioGroup, positiveTabStops, nextTabbable } from "../src/focus-order";

describe("@bevelo/dom helpers and platform surfaces", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    setLayerRoot(undefined);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("resolveSource classifies undefined, keyboard, touch, pointer, mouse, and virtual events", () => {
    expect(resolveSource(undefined)).toBe("programmatic");
    expect(resolveSource(new KeyboardEvent("keydown", { key: "Enter" }))).toBe("keyboard");
    expect(resolveSource(new Event("touchstart"))).toBe("touch");
    expect(resolveSource(new PointerEvent("pointerdown", { pointerType: "pen" }))).toBe("pen");
    expect(resolveSource(new PointerEvent("pointerdown", { pointerType: "touch" }))).toBe("touch");
    expect(resolveSource(new PointerEvent("pointerdown", { pointerType: "mouse" }))).toBe("mouse");
    expect(resolveSource(new MouseEvent("click"))).toBe("mouse");
    expect(resolveSource(new Event("focus"))).toBe("virtual");
  });

  it("carousel helpers measure viewport extent and capture/release safely", () => {
    const region = document.createElement("div");
    region.setAttribute("data-part", "region");
    const viewport = document.createElement("div");
    viewport.setAttribute("data-part", "viewport");
    Object.defineProperty(viewport, "clientWidth", { value: 320, configurable: true });
    Object.defineProperty(viewport, "clientHeight", { value: 180, configurable: true });
    const child = document.createElement("span");
    viewport.appendChild(child);
    region.appendChild(viewport);
    document.body.appendChild(region);

    expect(carouselViewportExtent(null, false)).toBe(0);
    expect(carouselViewportExtent({ target: child }, false)).toBe(320);
    expect(carouselViewportExtent({ target: child }, true)).toBe(180);

    const setCap = vi.spyOn(region, "setPointerCapture").mockImplementation(() => {
      throw new Error("no active pointer");
    });
    const relCap = vi.spyOn(region, "releasePointerCapture").mockImplementation(() => {
      throw new Error("no active pointer");
    });
    carouselCaptureRegion({ target: child });
    carouselCaptureRegion({ target: child, pointerId: 3 });
    carouselReleaseRegion({ target: child });
    carouselReleaseRegion({ target: child, pointerId: 3 });
    expect(setCap).toHaveBeenCalledWith(3);
    expect(relCap).toHaveBeenCalledWith(3);
  });

  it("imageCropper helpers compute viewport box, anchor, point, and handle pointer capture", () => {
    const viewport = document.createElement("div");
    viewport.setAttribute("data-viewport", "");
    vi.spyOn(viewport, "getBoundingClientRect").mockReturnValue(new DOMRect(20, 40, 200, 100));
    const inner = document.createElement("img");
    viewport.appendChild(inner);
    document.body.appendChild(viewport);

    expect(imageCropperViewportSize(null)).toBeUndefined();
    expect(imageCropperViewportSize({ target: inner })).toEqual({ width: 200, height: 100 });
    expect(imageCropperAnchor({ target: inner, clientX: 120, clientY: 90 }, { width: 200, height: 100 })).toEqual({
      x: 0,
      y: 0,
    });
    expect(imageCropperAnchor({ target: inner, clientX: 120, clientY: 90 }, { width: 0, height: 100 })).toBeUndefined();
    expect(imageCropperAnchor({ target: inner }, { width: 200, height: 100 })).toBeUndefined();
    expect(imageCropperViewportPoint({ target: inner, clientX: 50, clientY: 70 })).toEqual({ x: 30, y: 30 });
    expect(imageCropperViewportPoint({ target: inner })).toBeUndefined();

    const setCap = vi.spyOn(viewport, "setPointerCapture").mockImplementation(() => {
      throw new Error("unsupported");
    });
    const relCap = vi.spyOn(viewport, "releasePointerCapture").mockImplementation(() => {
      throw new Error("unsupported");
    });
    imageCropperCaptureViewport({ target: inner, pointerId: 2 });
    imageCropperReleaseViewport({ target: inner, pointerId: 2 });
    imageCropperCaptureViewport({ target: inner });
    imageCropperReleaseViewport({ target: inner });
    expect(setCap).toHaveBeenCalledWith(2);
    expect(relCap).toHaveBeenCalledWith(2);
  });

  it("event-target helpers check ancestors, table/tree rows, and relatedTarget containment", () => {
    document.body.innerHTML = `
      <div data-region>
        <table><tr id="row"><td><span id="cell">text</span><button id="btn">act</button></td></tr></table>
        <div id="trow"><button data-toggle id="twisty">+</button></div>
      </div>
      <div id="outside"></div>
    `;
    const cell = document.getElementById("cell")!;
    const btn = document.getElementById("btn")!;
    const twisty = document.getElementById("twisty")!;
    const outside = document.getElementById("outside")!;

    expect(inputTargetWithin({ target: btn }, "button")).toBe(true);
    expect(inputTargetWithin(null, "button")).toBe(false);
    expect(tablePressBelongsToRow({ target: cell })).toBe(true);
    expect(tablePressBelongsToRow({ target: btn })).toBe(false);
    expect(treeGridPressBelongsToRow({ target: cell })).toBe(true);
    expect(treeGridPressBelongsToRow({ target: twisty })).toBe(false);
    expect(inputMovementStaysWithin({ target: cell, relatedTarget: btn }, "[data-region]")).toBe(true);
    expect(inputMovementStaysWithin({ target: cell, relatedTarget: outside }, "[data-region]")).toBe(false);
    expect(inputMovementStaysWithin({ target: document.body, relatedTarget: outside }, "[data-region]")).toBe(false);
    expect(inputMovementStaysWithin({ target: null }, "[data-region]")).toBe(false);
  });

  it("createWaterfallChartRoving manages attach, sync, focus, focusedRowId, and destroy", () => {
    const root = document.createElement("div");
    root.innerHTML = `
      <div data-slot="waterfall-row" data-id="r1">Row 1</div>
      <div data-slot="waterfall-row" data-id="r2">Row 2</div>
    `;
    document.body.appendChild(root);

    const roving = createWaterfallChartRoving();
    expect(roving.focusedRowId()).toBeUndefined();
    roving.attach(root);
    roving.attach(root);
    roving.sync();
    roving.focus("r2");
    expect(roving.focusedRowId()).toBe("r2");
    roving.attach(null);
    expect(roving.focusedRowId()).toBeUndefined();
    roving.destroy();
  });

  it("startPadSession tracks press, move, end, cancel, and ignores invalid or second sessions", () => {
    const pad = document.createElement("div");
    pad.setAttribute("data-pad", "");
    vi.spyOn(pad, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 50));
    document.body.appendChild(pad);

    expect(startPadSession(null, "[data-pad]", () => {})).toBeUndefined();
    expect(startPadSession({ pointerId: 1, clientX: 0, clientY: 0, isPrimary: false, target: pad }, "[data-pad]", () => {})).toBeUndefined();
    expect(startPadSession({ pointerId: 1, clientX: 0, clientY: 0, button: 2, target: pad }, "[data-pad]", () => {})).toBeUndefined();
    expect(startPadSession({ pointerId: 1, clientX: 0, clientY: 0, target: document.body }, "[data-pad]", () => {})).toBeUndefined();

    const events: Array<{ x: number; y: number; phase: string }> = [];
    const end = startPadSession(
      { pointerId: 1, clientX: 50, clientY: 25, target: pad, preventDefault: vi.fn() },
      "[data-pad]",
      (pt, phase) => events.push({ ...pt, phase }),
    );
    expect(end).toBeTypeOf("function");
    // Second concurrent session on same pad is rejected.
    expect(startPadSession({ pointerId: 2, clientX: 10, clientY: 10, target: pad }, "[data-pad]", () => {})).toBeUndefined();

    document.dispatchEvent(new PointerEvent("pointermove", { pointerId: 99, clientX: 0, clientY: 0 }));
    document.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 100, clientY: 50 }));
    // Auxiliary button up does not end the primary session.
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, button: 2, clientX: 100, clientY: 50 }));
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, button: 0, clientX: 25, clientY: 10 }));
    expect(events).toEqual([
      { x: 0.5, y: 0.5, phase: "press" },
      { x: 1, y: 1, phase: "move" },
      { x: 0.25, y: 0.2, phase: "end" },
    ]);
    end?.();

    const cancelled: string[] = [];
    const end2 = startPadSession(
      { pointerId: 4, clientX: 0, clientY: 0, target: pad },
      "[data-pad]",
      (_pt, phase) => cancelled.push(phase),
    );
    document.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 4, clientX: 0, clientY: 0 }));
    expect(cancelled).toEqual(["press", "cancel"]);
    end2?.();
  });

  it("startDragSession reports travel deltas and supports pointerup, pointercancel, and Escape", () => {
    const el = document.createElement("div");
    el.tabIndex = 0;
    document.body.appendChild(el);

    expect(startDragSession(null, () => {})).toBeUndefined();
    expect(startDragSession({ pointerId: 1, clientX: 0, clientY: 0, isPrimary: false, target: el }, () => {})).toBeUndefined();
    expect(startDragSession({ pointerId: 1, clientX: 0, clientY: 0, button: 2, target: el }, () => {})).toBeUndefined();

    const seen: Array<{ dx: number; dy: number; phase: string }> = [];
    const end = startDragSession(
      { pointerId: 1, clientX: 10, clientY: 20, target: el, preventDefault: vi.fn() },
      (travel, phase) => seen.push({ ...travel, phase }),
    );
    document.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 30, clientY: 55 }));
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, button: 0, clientX: 35, clientY: 60 }));
    expect(seen).toEqual([
      { dx: 0, dy: 0, phase: "press" },
      { dx: 20, dy: 35, phase: "move" },
      { dx: 25, dy: 40, phase: "end" },
    ]);
    end?.();

    const escaped: string[] = [];
    const endKey = startDragSession({ pointerId: 2, clientX: 0, clientY: 0, target: el }, (_t, phase) => escaped.push(phase));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(escaped).toEqual(["press", "cancel"]);
    endKey?.();

    const pCancel: string[] = [];
    const endCancel = startDragSession({ pointerId: 3, clientX: 0, clientY: 0, target: el }, (_t, phase) => pCancel.push(phase));
    document.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 3, clientX: 0, clientY: 0 }));
    expect(pCancel).toEqual(["press", "cancel"]);
    endCancel?.();
  });

  it("createTimelinePositions sets CSS indices, feed ARIA attributes, and reacts to DOM mutations", async () => {
    const root = document.createElement("div");
    root.innerHTML = `
      <article data-slot="timeline-item">One</article>
      <article data-slot="timeline-item">Two</article>
    `;
    document.body.appendChild(root);

    let feed = false;
    const timeline = createTimelinePositions(root, { feed: () => feed });
    expect(root.style.getPropertyValue("--timeline-count")).toBe("2");
    const items = root.querySelectorAll('[data-slot="timeline-item"]');
    expect(items[0]?.hasAttribute("data-first")).toBe(true);
    expect(items[1]?.hasAttribute("data-last")).toBe(true);
    expect(items[0]?.hasAttribute("aria-posinset")).toBe(false);

    feed = true;
    const third = document.createElement("article");
    third.setAttribute("data-slot", "timeline-item");
    root.appendChild(third);
    await Promise.resolve();
    await Promise.resolve();
    expect(root.style.getPropertyValue("--timeline-count")).toBe("3");
    expect(third.getAttribute("aria-posinset")).toBe("3");
    expect(third.getAttribute("aria-setsize")).toBe("3");

    timeline.destroy();
    timeline.refresh();
    expect(third.hasAttribute("aria-posinset")).toBe(false);
    expect(root.style.getPropertyValue("--timeline-count")).toBe("");
  });

  it("resizable DOM helpers compute space, cursors, drag tracking, and handle registration", () => {
    const root = document.createElement("div");
    root.setAttribute("data-part", "resizable");
    const panelA = document.createElement("div");
    panelA.setAttribute("data-part", "panel");
    vi.spyOn(panelA, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 50));
    const handle = document.createElement("div");
    vi.spyOn(handle, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 0, 4, 50));
    root.append(panelA, handle);
    document.body.appendChild(root);

    expect(resizableSpace(root, "horizontal")).toBe(100);
    expect(resizableSpace(root, "vertical")).toBe(50);

    expect(resizableCursor(undefined, "horizontal", false)).toBe("ew-resize");
    expect(resizableCursor(undefined, "vertical", false)).toBe("ns-resize");
    expect(resizableCursor({ now: 10, min: 10, max: 90 }, "vertical", false)).toBe("s-resize");
    expect(resizableCursor({ now: 90, min: 10, max: 90 }, "vertical", false)).toBe("n-resize");
    expect(resizableCursor({ now: 10, min: 10, max: 90 }, "horizontal", false)).toBe("e-resize");
    expect(resizableCursor({ now: 10, min: 10, max: 90 }, "horizontal", true)).toBe("w-resize");

    const moves: number[] = [];
    const ends: boolean[] = [];
    const stopDrag = trackResizableDrag(handle, new PointerEvent("pointerdown", { pointerId: 1, clientX: 10, clientY: 10 }), {
      onMove: (s) => moves.push(s.x),
      onEnd: (_e, canceled) => ends.push(canceled),
    });
    document.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, buttons: 1, clientX: 25, clientY: 10 }));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(moves).toEqual([25]);
    expect(ends).toEqual([true]);
    stopDrag();

    const started: string[] = [];
    const hovered: boolean[] = [];
    let releaseFn: (() => void) | undefined;
    const unregister = registerResizableHandle({
      el: handle,
      root: () => root,
      axis: () => "x",
      cursor: () => "ew-resize",
      start: (_e, release) => {
        started.push("start");
        releaseFn = release;
      },
      hover: (h) => hovered.push(h),
    });

    handle.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, isPrimary: true, pointerType: "mouse", clientX: 101, clientY: 20 }));
    expect(started).toEqual(["start"]);
    refreshResizableCursor(document);
    releaseFn?.();
    releaseResizableHandle({
      el: handle,
      root: () => root,
      axis: () => "x",
      cursor: () => "ew-resize",
      start: () => {},
      hover: () => {},
    });
    document.documentElement.dispatchEvent(new Event("pointerleave"));
    unregister();
  });

  it("platform uncovered utilities: layer roots, portals, top-layer, persistent layers, motion, presence, focus-flow, focus-order, announcements", async () => {
    expect(existingLayerRoot(document)).toBeUndefined();
    const host = document.createElement("div");
    const portal = document.createElement("div");
    document.body.append(host, portal);
    setLayerRoot(host);
    expect(existingLayerRoot(document)).toBe(host);
    registerPortal(portal, host);
    expect(portalOwnerOf(portal)).toBe(host);
    registerPortal(portal, null);
    expect(portalOwnerOf(portal)).toBeUndefined();

    expect(typeof supportsTopLayer()).toBe("boolean");
    const stopTop = promoteTopLayer(portal);
    stopTop();

    const persist = document.createElement("div");
    persist.innerHTML = `<button id="pbtn">Toast</button>`;
    document.body.appendChild(persist);
    const stopPersist = bindPersistentLayer(persist);
    expect(inPersistentLayer(document.getElementById("pbtn"))).toBe(true);
    expect(inPersistentLayer(null)).toBe(false);
    stopPersist();
    expect(inPersistentLayer(document.getElementById("pbtn"))).toBe(false);

    expect(typeof hoverCapability()).toBe("boolean");
    expect(isFocused(persist)).toBe(false);

    vi.useFakeTimers();
    const panel = document.createElement("div");
    document.body.appendChild(panel);
    const stopEnter = beginEnter(panel);
    expect(panel.hasAttribute("data-starting-style")).toBe(true);
    stopEnter();

    let settled = 0;
    const stopSettle = whenSettled(panel, () => {
      settled += 1;
    }, { reducedMotion: true });
    vi.runAllTimers();
    stopSettle();
    expect(settled).toBe(1);

    let settledFallback = 0;
    const origGetAnim = panel.getAnimations;
    Object.defineProperty(panel, "getAnimations", { value: undefined, configurable: true });
    whenSettled(panel, () => {
      settledFallback += 1;
    }, { reducedMotion: false, timeout: 50 });
    vi.advanceTimersByTime(60);
    expect(settledFallback).toBe(1);
    Object.defineProperty(panel, "getAnimations", { value: origGetAnim, configurable: true });

    let open = false;
    const phases: string[] = [];
    const presence = bindLayerPresence(panel, {
      isOpen: () => open,
      phase: (p) => phases.push(p),
      reducedMotion: () => true,
    });
    presence.update();
    open = true;
    presence.update();
    open = false;
    presence.update();
    vi.runAllTimers();
    presence.stop();
    expect(phases).toContain("entering");
    expect(phases).toContain("exiting");

    const trigger = document.createElement("button");
    const flowPanel = document.createElement("div");
    flowPanel.innerHTML = `<button id="fp1">One</button><button id="fp2">Two</button>`;
    const after = document.createElement("button");
    document.body.append(trigger, flowPanel, after);
    const stopFlow = bindFocusFlow(flowPanel, () => trigger);
    trigger.focus();
    trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(document.getElementById("fp1"));
    document.getElementById("fp1")!.focus();
    flowPanel.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(trigger);
    document.getElementById("fp2")!.focus();
    flowPanel.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(after);
    stopFlow();

    // skipEmpty leaves Tab alone until the panel has something to tab to.
    flowPanel.replaceChildren();
    const stopSkip = bindFocusFlow(flowPanel, () => trigger, { skipEmpty: true });
    trigger.focus();
    const tab = (): KeyboardEvent => new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    expect(trigger.dispatchEvent(tab())).toBe(true);
    expect(document.activeElement).toBe(trigger);
    const late = document.createElement("button");
    flowPanel.append(late);
    expect(trigger.dispatchEvent(tab())).toBe(false);
    expect(document.activeElement).toBe(late);
    stopSkip();

    prepareAnnouncements(document);
    expect(document.querySelectorAll("[aria-live]").length).toBeGreaterThanOrEqual(2);

    // focus-order helpers: radioGroup, positiveTabStops, nextTabbable
    const form = document.createElement("form");
    form.innerHTML = `
      <input type="radio" name="g" id="r1" tabindex="2" />
      <input type="radio" name="g" id="r2" tabindex="1" />
      <button id="afterbtn">Next</button>
    `;
    document.body.appendChild(form);
    const r1 = document.getElementById("r1") as HTMLInputElement;
    const r2 = document.getElementById("r2") as HTMLInputElement;
    expect(radioGroup(r1)).toHaveLength(2);
    expect(positiveTabStops([r1, r2], form)).toEqual([r2, r1]);
    expect(nextTabbable(r2)).toBe(document.getElementById("afterbtn"));
    expect(typeof isTabbable(r1)).toBe("boolean");
  });

  it("covers resizable hover, crossing handles, click-swallow beside handle, touch hold, and track pointerup/cancel", async () => {
    // The frame an earlier drag's end asked for.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    vi.useFakeTimers();
    const root = document.createElement("div");
    root.setAttribute("data-part", "resizable");
    const panel = document.createElement("div");
    panel.setAttribute("data-part", "panel");
    const insidePanel = document.createElement("span");
    panel.appendChild(insidePanel);
    const hX = document.createElement("div");
    const hY = document.createElement("div");
    vi.spyOn(hX, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 0, 2, 100));
    vi.spyOn(hY, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 50, 100, 2));
    root.append(panel, hX, hY);
    document.body.appendChild(root);

    // trackResizableDrag: pointerup and pointercancel paths
    const dragEnds: boolean[] = [];
    const s1 = trackResizableDrag(hX, new PointerEvent("pointerdown", { pointerId: 11, clientX: 0, clientY: 0 }), {
      onMove: () => {},
      onEnd: (_e, canceled) => dragEnds.push(canceled),
    });
    document.dispatchEvent(new PointerEvent("pointerup", { pointerId: 11, clientX: 5, clientY: 0 }));
    s1();
    const s2 = trackResizableDrag(hX, new PointerEvent("pointerdown", { pointerId: 12, clientX: 0, clientY: 0 }), {
      onMove: () => {},
      onEnd: (_e, canceled) => dragEnds.push(canceled),
    });
    document.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 12 }));
    s2();
    expect(dragEnds).toEqual([false, false]);

    // Hover + crossing handles + click-swallow + touch hold
    const hovers: string[] = [];
    let relX: (() => void) | undefined;
    let relY: (() => void) | undefined;
    const unX = registerResizableHandle({
      el: hX,
      root: () => root,
      axis: () => "x",
      cursor: () => "ew-resize",
      start: (_e, r) => { relX = r; },
      hover: (h) => hovers.push(`x:${h}`),
    });
    const unY = registerResizableHandle({
      el: hY,
      root: () => root,
      axis: () => "y",
      cursor: () => "ns-resize",
      start: (_e, r) => { relY = r; },
      hover: (h) => hovers.push(`y:${h}`),
    });

    const origElFromPoint = document.elementFromPoint;
    document.elementFromPoint = (x, y) => (x === 101 ? hX : y === 51 ? hY : insidePanel);
    try {
      document.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, buttons: 0, pointerType: "mouse", clientX: 100, clientY: 50 }));
      vi.advanceTimersByTime(32);
      expect(hovers.length).toBeGreaterThanOrEqual(1);

      // Press beside handle (target = insidePanel) triggers swallowNextClick
      insidePanel.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, isPrimary: true, pointerType: "mouse", clientX: 101, clientY: 50 }));
      insidePanel.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      vi.runAllTimers();
      relX?.();
      relY?.();

      // Touch drag triggers holdTouch -> touchmove + touchend with empty touches
      hX.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, isPrimary: true, pointerType: "touch", clientX: 101, clientY: 20 }));
      document.dispatchEvent(new Event("touchmove", { cancelable: true }));
      const touchEnd = new Event("touchend");
      Object.defineProperty(touchEnd, "touches", { value: [] });
      document.dispatchEvent(touchEnd);
      relX?.();

      // A layer drawn over a handle keeps the presses beside it too.
      relX = undefined as (() => void) | undefined;
      document.elementFromPoint = () => insidePanel;
      insidePanel.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, isPrimary: true, pointerType: "mouse", clientX: 104, clientY: 20 }));
      expect(relX).toBeUndefined();

      // Beside a handle in view, the press is the handle's before the content hears it.
      document.elementFromPoint = () => hX;
      const heard = vi.fn((event: Event) => event.preventDefault());
      insidePanel.addEventListener("pointerdown", heard);
      insidePanel.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, isPrimary: true, pointerType: "mouse", clientX: 104, clientY: 20 }));
      expect(heard).not.toHaveBeenCalled();
      expect(relX).toBeTypeOf("function");
      relX?.();

      // On the handle itself, a host that prevents the press keeps it.
      relX = undefined as (() => void) | undefined;
      hX.addEventListener("pointerdown", heard);
      hX.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, isPrimary: true, pointerType: "mouse", clientX: 101, clientY: 20 }));
      expect(heard).toHaveBeenCalledTimes(1);
      expect(relX).toBeUndefined();
    } finally {
      document.elementFromPoint = origElFromPoint;
      unX();
      unY();
    }
  });

  it("covers platform top-layer toggle, afterPaint/whenSettled animations, watchFocusOut, trapFocus, and rememberFocus fallback", async () => {
    vi.useFakeTimers();

    // 1. Mock native popover APIs to exercise promoteTopLayer + bindPersistentLayer toggle listener
    const proto = HTMLElement.prototype as unknown as {
      showPopover?: (() => void) | undefined;
      hidePopover?: (() => void) | undefined;
    };
    const origShow = proto.showPopover;
    const origHide = proto.hidePopover;
    const origMatches = Element.prototype.matches;
    const openSet = new Set<Element>();
    proto.showPopover = function (this: HTMLElement) { openSet.add(this); };
    proto.hidePopover = function (this: HTMLElement) { openSet.delete(this); };
    Element.prototype.matches = function (this: Element, sel: string) {
      if (sel === ":popover-open") return openSet.has(this);
      return origMatches.call(this, sel);
    };

    try {
      const layerEl = document.createElement("div");
      const toastEl = document.createElement("div");
      const popupInLayer = document.createElement("div");
      layerEl.appendChild(popupInLayer);
      document.body.append(layerEl, toastEl);

      const cleanTop = promoteTopLayer(layerEl);
      const cleanTopToast = promoteTopLayer(toastEl);
      const stopLayer = pushLayer(layerEl, {});
      const stopPersist = bindPersistentLayer(toastEl);
      const toggleEvent = new Event("toggle");
      Object.defineProperty(toggleEvent, "newState", { value: "open" });
      popupInLayer.dispatchEvent(toggleEvent);
      stopPersist();
      stopLayer.release();
      cleanTopToast();
      cleanTop();
    } finally {
      if (origShow === undefined) Reflect.deleteProperty(proto, "showPopover");
      else proto.showPopover = origShow;
      if (origHide === undefined) Reflect.deleteProperty(proto, "hidePopover");
      else proto.hidePopover = origHide;
      Element.prototype.matches = origMatches;
    }

    // 2. afterPaint / times / longestOf / waitFor / whenSettled animations / bindLayerPresence declared motion
    const animPanel = document.createElement("div");
    document.body.appendChild(animPanel);
    const computedSpy = vi.spyOn(window, "getComputedStyle").mockImplementation(() => ({
      transitionDuration: "100ms, 0s",
      transitionDelay: "10ms",
      animationDuration: "50ms",
      animationDelay: "0s",
    }) as CSSStyleDeclaration);
    Object.defineProperty(animPanel, "getAnimations", {
      value: () => [{ finished: Promise.resolve() } as unknown as Animation],
      configurable: true,
    });
    const cleanEnter = beginEnter(animPanel);
    vi.runAllTimers();
    cleanEnter();

    let animSettled = 0;
    const cleanSettled = whenSettled(animPanel, () => { animSettled += 1; }, { reducedMotion: false });
    vi.runAllTimers();
    await Promise.resolve();
    await Promise.resolve();
    vi.runAllTimers();
    cleanSettled();
    expect(animSettled).toBeGreaterThanOrEqual(1);

    let pOpen = false;
    const pPhases: string[] = [];
    const presence = bindLayerPresence(animPanel, {
      isOpen: () => pOpen,
      phase: (p) => pPhases.push(p),
      reducedMotion: () => false,
    });
    pOpen = true;
    presence.update();
    vi.runAllTimers();
    pOpen = false;
    presence.update();
    vi.runAllTimers();
    await Promise.resolve();
    await Promise.resolve();
    vi.runAllTimers();
    presence.stop();
    computedSpy.mockRestore();
    expect(pPhases).toContain("idle");

    // 3. bindDismissals watchFocusOut + windowBlur
    const disLayer = document.createElement("div");
    const disBtn = document.createElement("button");
    const outsideBtn = document.createElement("button");
    const iframe = document.createElement("iframe");
    disLayer.appendChild(disBtn);
    document.body.append(disLayer, outsideBtn, iframe);
    let focusOuts = 0;
    const stopDis = bindDismissals(
      disLayer,
      () => {},
      {
        onFocusOut: () => { focusOuts += 1; },
        windowBlur: "always",
      },
    );
    disBtn.focus();
    expect(activeElement(document)).toBe(disBtn);
    disLayer.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    disLayer.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
    document.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    outsideBtn.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    window.dispatchEvent(new Event("blur"));
    vi.runAllTimers();
    stopDis();

    const stopDisIframe = bindDismissals(
      disLayer,
      () => {},
      {
        onFocusOut: () => { focusOuts += 1; },
        windowBlur: "iframe",
      },
    );
    iframe.focus();
    window.dispatchEvent(new Event("blur"));
    vi.runAllTimers();
    stopDisIframe();
    expect(focusOuts).toBeGreaterThanOrEqual(2);

    // 4. trapFocus with positive tabindex and radio group
    const trapRoot = document.createElement("div");
    trapRoot.innerHTML = `
      <button id="tpos" tabindex="1">Pos</button>
      <button id="t0">Zero</button>
      <input type="radio" name="tr" id="tr1" checked />
      <input type="radio" name="tr" id="tr2" />
    `;
    document.body.appendChild(trapRoot);
    const stopTrap = trapFocus(trapRoot);
    document.getElementById("tpos")!.focus();
    trapRoot.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    document.getElementById("t0")!.focus();
    trapRoot.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true }));
    stopTrap();

    const trapNoPos = document.createElement("div");
    trapNoPos.innerHTML = `
      <button id="np0">First</button>
      <input type="radio" name="tr2" id="tr2a" checked />
      <input type="radio" name="tr2" id="tr2b" />
    `;
    document.body.appendChild(trapNoPos);
    const stopTrap2 = trapFocus(trapNoPos);
    document.getElementById("np0")!.focus();
    trapNoPos.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    stopTrap2();

    // 5. rememberFocus when opener is removed from DOM -> sibling fallback
    const openerWrap = document.createElement("div");
    const opener = document.createElement("button");
    const sibling = document.createElement("button");
    openerWrap.append(opener, sibling);
    const popup = document.createElement("div");
    document.body.append(openerWrap, popup);
    opener.focus();
    const releaseFocus = rememberFocus(document);
    opener.remove();
    releaseFocus({ panel: popup, tookFocus: true, focusInside: true });
    expect(document.activeElement).toBe(sibling);
  });
});
