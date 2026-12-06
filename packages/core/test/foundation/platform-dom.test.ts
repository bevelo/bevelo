import { afterEach, describe, expect, it } from "vite-plus/test";
import { observationPlan } from "../../../dom/src/foundation/platform/observation";
import {
  applyInertRegions,
  bindMediaQueries,
  bindObservation,
  bindKeyboardInset,
  bindViewportMetrics,
  createClipboardPort,
  lockPageScroll,
  readMediaSnapshot,
  readPlatform,
  readViewportMetrics,
  trackPointer,
} from "../../../dom/src/foundation/platform/dom";
import type { ObservationReport } from "../../../dom/src/foundation/platform/index";

/** A window property this suite overrode, put back after the test. The browser's
 * own properties live on the prototype, so deleting the own one restores them. */
function override(target: object, key: string, value: unknown): void {
  Object.defineProperty(target, key, { value, configurable: true, writable: true });
}

function restore(target: object, key: string): void {
  delete (target as Record<string, unknown>)[key];
}

function setWindowSize(width: number, height: number): void {
  override(window, "innerWidth", width);
  override(window, "innerHeight", height);
}

function setClientWidth(width: number): void {
  override(document.documentElement, "clientWidth", width);
}

afterEach(() => {
  document.body.innerHTML = "";
  document.body.removeAttribute("style");
  document.documentElement.removeAttribute("style");
  restore(window, "innerWidth");
  restore(window, "innerHeight");
  restore(window, "visualViewport");
  restore(window, "matchMedia");
  restore(window, "ResizeObserver");
  restore(window, "IntersectionObserver");
  restore(window, "isSecureContext");
  restore(window.navigator, "clipboard");
  restore(window.navigator, "platform");
  restore(document, "hasFocus");
  restore(document, "execCommand");
  restore(document.documentElement, "clientWidth");
});

describe("readPlatform", () => {
  it("reads the navigator the window has", () => {
    expect(readPlatform(window)).toBe("other");
  });

  it("reads the more specific field when a browser reports one", () => {
    override(window.navigator, "platform", "MacIntel");
    expect(readPlatform(window)).toBe("mac");
  });
});

describe("readViewportMetrics", () => {
  it("reads a jsdom page as a plain unzoomed viewport", () => {
    setWindowSize(1024, 768);
    const metrics = readViewportMetrics(window);
    expect(metrics.layout).toEqual({ width: 1024, height: 768 });
    expect(metrics.visual).toEqual({ width: 1024, height: 768 });
    expect(metrics.offset).toEqual({ x: 0, y: 0 });
    expect(metrics.scale).toBe(1);
    expect(metrics.pixelRatio).toBe(1);
    expect(metrics.safeArea).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });

  it("keeps one hidden probe for the safe area, not one per read", () => {
    setWindowSize(800, 600);
    readViewportMetrics(window);
    readViewportMetrics(window);
    const probes = document.querySelectorAll("[data-bevelo-safe-area]");
    expect(probes).toHaveLength(1);
    expect(probes[0]?.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("bindViewportMetrics", () => {
  it("does not call back while binding, which would update state during render", () => {
    setWindowSize(1024, 768);
    const seen: number[] = [];
    const stop = bindViewportMetrics(window, (metrics) => seen.push(metrics.layout.width));
    expect(seen).toEqual([]);
    stop();
  });

  it("reports a resize, and stays quiet when nothing a user can see changed", () => {
    setWindowSize(1024, 768);
    const seen: number[] = [];
    const stop = bindViewportMetrics(window, (metrics) => seen.push(metrics.layout.width));
    setWindowSize(800, 700);
    window.dispatchEvent(new Event("resize"));
    expect(seen).toEqual([800]);
    window.dispatchEvent(new Event("resize"));
    expect(seen).toEqual([800]);
    stop();
  });

  it("stops listening when it is released", () => {
    setWindowSize(1024, 768);
    const seen: number[] = [];
    const stop = bindViewportMetrics(window, (metrics) => seen.push(metrics.layout.width));
    stop();
    setWindowSize(500, 500);
    window.dispatchEvent(new Event("resize"));
    expect(seen).toEqual([]);
  });
});

describe("readMediaSnapshot", () => {
  it("answers the fallbacks for an environment with no matchMedia", () => {
    setWindowSize(1024, 768);
    const snapshot = readMediaSnapshot(window);
    expect(snapshot.pointer).toBe("none");
    expect(snapshot.hover).toBe(false);
    expect(snapshot.reducedMotion).toBe(false);
    expect(snapshot.colorScheme).toBe("light");
    expect(snapshot.orientation).toBe("landscape");
  });

  it("reads orientation from the window size", () => {
    setWindowSize(390, 844);
    expect(readMediaSnapshot(window).orientation).toBe("portrait");
  });
});

interface FakeQuery {
  matches: boolean;
  readonly listeners: Set<() => void>;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

function installMatchMedia(): Map<string, FakeQuery> {
  const lists = new Map<string, FakeQuery>();
  override(window, "matchMedia", (query: string): FakeQuery => {
    const existing = lists.get(query);
    if (existing !== undefined) {
      return existing;
    }
    const listeners = new Set<() => void>();
    const list: FakeQuery = {
      matches: false,
      listeners,
      addEventListener: (_type, listener) => {
        listeners.add(listener);
      },
      removeEventListener: (_type, listener) => {
        listeners.delete(listener);
      },
    };
    lists.set(query, list);
    return list;
  });
  return lists;
}

describe("bindMediaQueries", () => {
  it("reports the aspect that changed, not the whole snapshot every time", () => {
    setWindowSize(1024, 768);
    const lists = installMatchMedia();
    const seen: (readonly string[])[] = [];
    const stop = bindMediaQueries(window, (_snapshot, changes) => seen.push(changes));
    const dark = lists.get("(prefers-color-scheme: dark)");
    expect(dark).toBeDefined();
    if (dark !== undefined) {
      dark.matches = true;
      for (const listener of Array.from(dark.listeners)) {
        listener();
      }
    }
    expect(seen).toEqual([["color-scheme"]]);
    stop();
  });

  it("hears a breakpoint and orientation change on a resize", () => {
    setWindowSize(1024, 768);
    installMatchMedia();
    const seen: (readonly string[])[] = [];
    const stop = bindMediaQueries(window, (_snapshot, changes) => seen.push(changes));
    setWindowSize(390, 844);
    window.dispatchEvent(new Event("resize"));
    expect(seen).toEqual([["orientation", "breakpoint"]]);
    stop();
  });

  it("stays quiet for a resize inside a breakpoint", () => {
    setWindowSize(1024, 768);
    installMatchMedia();
    const seen: (readonly string[])[] = [];
    const stop = bindMediaQueries(window, (_snapshot, changes) => seen.push(changes));
    setWindowSize(1100, 768);
    window.dispatchEvent(new Event("resize"));
    expect(seen).toEqual([]);
    stop();
  });

  it("unbinds both the queries and the resize", () => {
    setWindowSize(1024, 768);
    const lists = installMatchMedia();
    const seen: (readonly string[])[] = [];
    const stop = bindMediaQueries(window, (_snapshot, changes) => seen.push(changes));
    stop();
    const dark = lists.get("(prefers-color-scheme: dark)");
    if (dark !== undefined) {
      dark.matches = true;
      for (const listener of Array.from(dark.listeners)) {
        listener();
      }
    }
    setWindowSize(390, 844);
    window.dispatchEvent(new Event("resize"));
    expect(seen).toEqual([]);
  });

  it("uses the deprecated listener pair where the list has no addEventListener", () => {
    setWindowSize(1024, 768);
    interface LegacyList {
      matches: boolean;
      readonly listeners: Set<() => void>;
      readonly addListener: (listener: () => void) => void;
      readonly removeListener: (listener: () => void) => void;
    }
    const lists = new Map<string, LegacyList>();
    override(window, "matchMedia", (query: string): LegacyList => {
      const existing = lists.get(query);
      if (existing !== undefined) {
        return existing;
      }
      const listeners = new Set<() => void>();
      const list: LegacyList = {
        matches: false,
        listeners,
        addListener: (listener) => listeners.add(listener),
        removeListener: (listener) => listeners.delete(listener),
      };
      lists.set(query, list);
      return list;
    });
    const seen: (readonly string[])[] = [];
    const stop = bindMediaQueries(window, (_snapshot, changes) => seen.push(changes));
    const dark = lists.get("(prefers-color-scheme: dark)");
    if (dark === undefined) {
      throw new Error("the dark query was not opened");
    }
    // The adapter must have registered through addListener, which is the only API
    // this list has.
    expect(dark.listeners.size).toBe(1);
    dark.matches = true;
    for (const listener of Array.from(dark.listeners)) {
      listener();
    }
    expect(seen).toEqual([["color-scheme"]]);
    stop();
    expect(dark.listeners.size).toBe(0);
  });
});

class FakeResizeObserver {
  static readonly instances: FakeResizeObserver[] = [];
  readonly callback: (entries: readonly unknown[]) => void;
  readonly observed: Element[] = [];
  readonly boxes: (string | undefined)[] = [];
  disconnected = false;

  constructor(callback: (entries: readonly unknown[]) => void) {
    this.callback = callback;
    FakeResizeObserver.instances.push(this);
  }

  observe(target: Element, options?: { readonly box?: string }): void {
    this.observed.push(target);
    this.boxes.push(options?.box);
  }

  disconnect(): void {
    this.disconnected = true;
  }

  deliver(entries: readonly unknown[]): void {
    this.callback(entries);
  }
}

class FakeIntersectionObserver {
  static readonly instances: FakeIntersectionObserver[] = [];
  readonly callback: (entries: readonly unknown[]) => void;
  readonly observed: Element[] = [];
  disconnected = false;

  constructor(callback: (entries: readonly unknown[]) => void) {
    this.callback = callback;
    FakeIntersectionObserver.instances.push(this);
  }

  observe(target: Element): void {
    this.observed.push(target);
  }

  disconnect(): void {
    this.disconnected = true;
  }

  deliver(entries: readonly unknown[]): void {
    this.callback(entries);
  }
}

function element(id: string): HTMLElement {
  const created = document.createElement("div");
  created.id = id;
  document.body.append(created);
  return created;
}

function boxOf(target: Element, width: number, height: number) {
  return { target, borderBoxSize: [{ inlineSize: width, blockSize: height }] };
}

describe("bindObservation", () => {
  const plan = observationPlan([
    { key: "anchor", role: "trigger" },
    { key: "panel", role: "content" },
  ]);

  it("turns the first resize delivery into a baseline and the second into a change", () => {
    FakeResizeObserver.instances.length = 0;
    override(window, "ResizeObserver", FakeResizeObserver);
    const anchor = element("anchor");
    const panel = element("panel");
    const elements = new Map<Element, string>([
      [anchor, "anchor"],
      [panel, "panel"],
    ]);
    const reports: ObservationReport[] = [];
    const stop = bindObservation(window, plan, (key) => {
      for (const [target, name] of elements) {
        if (name === key) {
          return target;
        }
      }
      return undefined;
    }, (report) => reports.push(report));

    const observer = FakeResizeObserver.instances[0];
    if (observer === undefined) {
      throw new Error("no resize observer was created");
    }
    expect(observer.observed).toEqual([anchor, panel]);
    expect(observer.boxes).toEqual(["border-box", "border-box"]);
    observer.deliver([boxOf(anchor, 100, 40), boxOf(panel, 300, 200)]);
    expect(reports).toEqual([]);

    observer.deliver([boxOf(anchor, 120, 40)]);
    expect(reports).toEqual([{ kind: "resize", keys: ["anchor"] }]);

    observer.deliver([boxOf(anchor, 120, 40)]);
    expect(reports).toHaveLength(1);
    stop();
    expect(observer.disconnected).toBe(true);
  });

  it("ignores a delivery for an element the plan does not name", () => {
    FakeResizeObserver.instances.length = 0;
    override(window, "ResizeObserver", FakeResizeObserver);
    const anchor = element("anchor");
    const stranger = element("stranger");
    const reports: ObservationReport[] = [];
    const stop = bindObservation(window, plan, (key) => (key === "anchor" ? anchor : undefined), (report) =>
      reports.push(report),
    );
    const observer = FakeResizeObserver.instances[0];
    if (observer === undefined) {
      throw new Error("no resize observer was created");
    }
    observer.deliver([boxOf(stranger, 10, 10)]);
    expect(reports).toEqual([]);
    stop();
  });

  it("resolves a key that has not rendered yet by skipping it, not by throwing", () => {
    FakeResizeObserver.instances.length = 0;
    override(window, "ResizeObserver", FakeResizeObserver);
    const stop = bindObservation(window, plan, () => undefined, () => { });
    // No elements resolved, so no observer is created at all.
    expect(FakeResizeObserver.instances).toHaveLength(0);
    stop();
  });

  it("reports an intersection crossing once", () => {
    FakeIntersectionObserver.instances.length = 0;
    override(window, "IntersectionObserver", FakeIntersectionObserver);
    const panel = element("panel");
    const anchor = element("anchor");
    const reports: ObservationReport[] = [];
    const stop = bindObservation(
      window,
      plan,
      (key) => (key === "anchor" ? anchor : panel),
      (report) => reports.push(report),
    );
    const observer = FakeIntersectionObserver.instances[0];
    if (observer === undefined) {
      throw new Error("no intersection observer was created");
    }
    observer.deliver([{ target: anchor, intersectionRatio: 0 }]);
    expect(reports).toEqual([]);
    observer.deliver([{ target: anchor, intersectionRatio: 1 }]);
    expect(reports).toEqual([{ kind: "intersection", entered: ["anchor"], left: [] }]);
    observer.deliver([{ target: anchor, intersectionRatio: 0 }]);
    expect(reports).toHaveLength(2);
    expect(reports[1]).toEqual({ kind: "intersection", entered: [], left: ["anchor"] });
    stop();
  });

  it("reports a container's scroll edges from one capture listener", () => {
    const container = element("list");
    override(container, "scrollTop", 120);
    override(container, "scrollHeight", 1000);
    override(container, "clientHeight", 300);
    override(container, "scrollLeft", 0);
    override(container, "scrollWidth", 300);
    override(container, "clientWidth", 300);
    const scrollPlan = observationPlan([{ key: "list", role: "container" }]);
    const reports: ObservationReport[] = [];
    const stop = bindObservation(window, scrollPlan, (key) => (key === "list" ? container : undefined), (report) =>
      reports.push(report),
    );
    container.dispatchEvent(new Event("scroll"));
    expect(reports).toEqual([
      {
        kind: "scroll",
        key: "list",
        edges: {
          atTop: false,
          atBottom: false,
          atStart: true,
          atEnd: true,
          scrollsVertically: true,
          scrollsHorizontally: false,
        },
      },
    ]);
    stop();
    container.dispatchEvent(new Event("scroll"));
    expect(reports).toHaveLength(1);
  });

  it("ignores a scroll from an element the plan does not watch", () => {
    const watched = element("watched");
    const other = element("other");
    const scrollPlan = observationPlan([{ key: "watched", role: "container" }]);
    const reports: ObservationReport[] = [];
    const stop = bindObservation(window, scrollPlan, (key) => (key === "watched" ? watched : undefined), (report) =>
      reports.push(report),
    );
    other.dispatchEvent(new Event("scroll"));
    expect(reports).toEqual([]);
    stop();
  });

  it("fakes no updates when the environment has no observers at all", () => {
    const reports: ObservationReport[] = [];
    const stop = bindObservation(window, plan, () => element("anchor"), (report) => reports.push(report));
    expect(reports).toEqual([]);
    stop();
  });
});

describe("trackPointer", () => {
  it("reports a device change, then idleness, then a press", () => {
    let now = 0;
    const seen: { idle: boolean; pressing: boolean; kind: string }[] = [];
    const tracker = trackPointer(window, {
      idleAfter: 1_000,
      now: () => now,
      onChange: (state, idle) => seen.push({ idle, pressing: state.pressing, kind: state.kind }),
    });
    window.dispatchEvent(new PointerEvent("pointermove", { pointerType: "mouse" }));
    expect(seen).toEqual([{ idle: false, pressing: false, kind: "mouse" }]);

    now = 1_000;
    tracker.check();
    expect(seen).toHaveLength(2);
    expect(seen[1]).toEqual({ idle: true, pressing: false, kind: "mouse" });

    window.dispatchEvent(new PointerEvent("pointerdown", { pointerType: "touch" }));
    expect(seen[2]).toEqual({ idle: false, pressing: true, kind: "touch" });

    now = 30_000;
    tracker.check();
    expect(seen).toHaveLength(3);

    now = 30_000;
    window.dispatchEvent(new PointerEvent("pointerup", { pointerType: "touch" }));
    // The release is activity: the pointer is awake again, and idles after it.
    expect(seen[3]).toEqual({ idle: false, pressing: false, kind: "touch" });
    now = 32_000;
    tracker.check();
    expect(seen[4]).toEqual({ idle: true, pressing: false, kind: "touch" });
    tracker.stop();
  });

  it("stops listening and clears its timer when it is stopped", () => {
    const seen: boolean[] = [];
    const tracker = trackPointer(window, {
      idleAfter: 10,
      onChange: (_state, idle) => seen.push(idle),
    });
    tracker.stop();
    window.dispatchEvent(new PointerEvent("pointerdown"));
    expect(seen).toEqual([]);
  });

  it("keeps its state readable without a callback", () => {
    const tracker = trackPointer(window, { now: () => 5 });
    window.dispatchEvent(new PointerEvent("pointerdown", { pointerType: "pen" }));
    expect(tracker.state().pressing).toBe(true);
    expect(tracker.state().kind).toBe("pen");
    tracker.stop();
  });
});

describe("createClipboardPort", () => {
  it("answers unsupported for a page with no clipboard at all", async () => {
    const port = createClipboardPort(window);
    await expect(port.writeText("hello")).resolves.toEqual({ ok: false, reason: "unsupported" });
    await expect(port.readText()).resolves.toEqual({ ok: false, reason: "unsupported" });
  });

  it("writes and reads through the async API where it exists and the page can use it", async () => {
    let written = "";
    override(window.navigator, "clipboard", {
      writeText: async (text: string) => {
        written = text;
      },
      readText: async () => "pasted",
    });
    override(window, "isSecureContext", true);
    override(document, "hasFocus", () => true);
    const port = createClipboardPort(window);
    await expect(port.writeText("hello")).resolves.toEqual({ ok: true });
    expect(written).toBe("hello");
    await expect(port.readText()).resolves.toEqual({ ok: true, text: "pasted" });
  });

  it("names a refusal as denied", async () => {
    override(window.navigator, "clipboard", {
      writeText: async () => {
        throw { name: "NotAllowedError" };
      },
      readText: async () => "",
    });
    override(window, "isSecureContext", true);
    override(document, "hasFocus", () => true);
    const port = createClipboardPort(window);
    await expect(port.writeText("hello")).resolves.toEqual({ ok: false, reason: "denied" });
  });

  it("falls back to the synchronous route when the async API is refused", async () => {
    override(window.navigator, "clipboard", {
      writeText: async () => {
        throw { name: "NotAllowedError" };
      },
      readText: async () => "",
    });
    override(window, "isSecureContext", true);
    override(document, "hasFocus", () => true);
    override(document, "execCommand", () => true);
    const port = createClipboardPort(window);
    await expect(port.writeText("hello")).resolves.toEqual({ ok: true });
    // The temporary textarea is gone, whatever the result was.
    expect(document.querySelectorAll("textarea")).toHaveLength(0);
  });

  it("falls back for an insecure page, and keeps the original reason when it fails", async () => {
    override(document, "execCommand", () => true);
    const port = createClipboardPort(window);
    await expect(port.writeText("hello")).resolves.toEqual({ ok: true });

    override(document, "execCommand", () => false);
    await expect(port.writeText("hello")).resolves.toEqual({ ok: false, reason: "unsupported" });
  });

  it("calls an unfocused read denied rather than unsupported", async () => {
    override(window.navigator, "clipboard", {
      writeText: async () => { },
      readText: async () => "pasted",
    });
    override(window, "isSecureContext", true);
    override(document, "hasFocus", () => false);
    const port = createClipboardPort(window);
    await expect(port.readText()).resolves.toEqual({ ok: false, reason: "denied" });
  });

  it("names a read of an empty clipboard as a failure the user can ignore", async () => {
    override(window.navigator, "clipboard", {
      writeText: async () => { },
      readText: async () => {
        throw { name: "NotFoundError" };
      },
    });
    override(window, "isSecureContext", true);
    override(document, "hasFocus", () => true);
    const port = createClipboardPort(window);
    await expect(port.readText()).resolves.toEqual({ ok: false, reason: "unavailable" });
  });
});

describe("lockPageScroll", () => {
  // The lock counter lives in the module, keyed by document, so a test that stops
  // halfway must still release what it took or every later test sees a locked page.
  const held: (() => void)[] = [];
  const lock = (): (() => void) => {
    const release = lockPageScroll(document);
    held.push(release);
    return release;
  };
  afterEach(() => {
    while (held.length > 0) {
      held.pop()?.();
    }
  });

  it("hides the scrollbar and touches nothing when it takes no room", () => {
    const unlock = lock();
    expect(document.documentElement.style.overflow).toBe("hidden");
    expect(document.body.style.paddingRight).toBe("");
    unlock();
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("adds the scrollbar's width to the padding body already had", () => {
    setWindowSize(1024, 768);
    setClientWidth(1009);
    document.body.style.paddingRight = "16px";
    const unlock = lock();
    expect(document.body.style.paddingRight).toBe("31px");
    unlock();
    expect(document.body.style.paddingRight).toBe("16px");
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("restores the overflow it found, not always the empty string", () => {
    document.documentElement.style.overflow = "auto";
    const unlock = lock();
    expect(document.documentElement.style.overflow).toBe("hidden");
    unlock();
    expect(document.documentElement.style.overflow).toBe("auto");
  });

  it("counts nested locks so only the last release restores the page", () => {
    setWindowSize(1024, 768);
    setClientWidth(1009);
    const first = lock();
    const second = lock();
    expect(document.body.style.paddingRight).toBe("15px");
    first();
    expect(document.documentElement.style.overflow).toBe("hidden");
    second();
    expect(document.documentElement.style.overflow).toBe("");
    expect(document.body.style.paddingRight).toBe("");
  });

  it("releases once, however often the same release is called", () => {
    const first = lock();
    const second = lock();
    first();
    first();
    second();
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("puts the padding on the left in a right-to-left page", () => {
    setWindowSize(1024, 768);
    setClientWidth(1009);
    document.body.style.direction = "rtl";
    const unlock = lock();
    expect(document.body.style.paddingLeft).toBe("15px");
    expect(document.body.style.paddingRight).toBe("");
    unlock();
    expect(document.body.style.paddingLeft).toBe("");
  });
});

describe("applyInertRegions", () => {
  function mountPage(): {
    page: HTMLElement;
    exception: HTMLElement;
    layer: HTMLElement;
    announcer: HTMLElement;
    already: HTMLElement;
    icon: Element;
  } {
    document.body.innerHTML = `
      <div data-ui-layer-root id="layer"><div id="dialog">dialog</div></div>
      <div data-bevelo-announcer="polite" aria-live="polite" id="announcer">live</div>
      <div id="page">page</div>
      <svg id="icon"></svg>
      <div id="already" inert>already</div>
      <div id="exception">exception</div>
    `;
    const byId = (id: string): HTMLElement => {
      const found = document.getElementById(id);
      if (found === null) {
        throw new Error("missing fixture " + id);
      }
      return found;
    };
    return {
      layer: byId("layer"),
      announcer: byId("announcer"),
      page: byId("page"),
      already: byId("already"),
      exception: byId("exception"),
      icon: byId("icon"),
    };
  }

  it("inerts the page and keeps the modal, the live region and the exception reachable", () => {
    const { page, layer, announcer, exception, already, icon } = mountPage();
    const dialog = document.getElementById("dialog");
    if (dialog === null) {
      throw new Error("missing fixture dialog");
    }
    const release = applyInertRegions(document, { except: [exception, dialog] });
    expect(page.hasAttribute("inert")).toBe(true);
    // A body-level element that is not HTML is a region too.
    expect(icon.hasAttribute("inert")).toBe(true);
    expect(layer.hasAttribute("inert")).toBe(false);
    expect(announcer.hasAttribute("inert")).toBe(false);
    expect(exception.hasAttribute("inert")).toBe(false);
    // A region another overlay inerted is not this call's to remove.
    expect(already.hasAttribute("inert")).toBe(true);
    // The dialog inside the layer root stays reachable.
    expect(document.getElementById("dialog")?.closest("[inert]")).toBeNull();
    release();
    expect(page.hasAttribute("inert")).toBe(false);
    expect(already.hasAttribute("inert")).toBe(true);
  });

  it("does not inert a region that contains an exception, and inerts siblings inside that region", () => {
    document.body.innerHTML = `
      <div id="wrapper">
        <div id="app-content">background</div>
        <div id="modal">modal</div>
      </div>
      <div id="page">page</div>
    `;
    const wrapper = document.getElementById("wrapper");
    const appContent = document.getElementById("app-content");
    const modal = document.getElementById("modal");
    if (wrapper === null || appContent === null || modal === null) {
      throw new Error("missing fixture");
    }
    const release = applyInertRegions(document, { except: [modal] });
    expect(wrapper.hasAttribute("inert")).toBe(false);
    expect(modal.hasAttribute("inert")).toBe(false);
    expect(appContent.hasAttribute("inert")).toBe(true);
    expect(document.getElementById("page")?.hasAttribute("inert")).toBe(true);
    release();
    expect(appContent.hasAttribute("inert")).toBe(false);
    expect(document.getElementById("page")?.hasAttribute("inert")).toBe(false);
  });

  it("adds nothing on a second application, and its release removes nothing", () => {
    const { page } = mountPage();
    const first = applyInertRegions(document);
    const second = applyInertRegions(document);
    second();
    expect(page.hasAttribute("inert")).toBe(true);
    first();
    expect(page.hasAttribute("inert")).toBe(false);
  });

  it("survives a document with no body", () => {
    const orphan = document.implementation.createHTMLDocument("empty");
    orphan.body.remove();
    const release = applyInertRegions(orphan);
    expect(() => release()).not.toThrow();
  });
});

describe("bindKeyboardInset", () => {
  function fakeVisualViewport(height: number) {
    const listeners = new Set<() => void>();
    return {
      width: 390,
      height,
      offsetLeft: 0,
      offsetTop: 0,
      scale: 1,
      addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
      fire: () => listeners.forEach((listener) => listener()),
    };
  }

  it("writes the covered bottom on bind and restores the element's own value", () => {
    setWindowSize(390, 844);
    override(window, "visualViewport", fakeVisualViewport(500));
    const bar = document.createElement("div");
    bar.style.setProperty("--keyboard-inset", "12px");
    document.body.append(bar);
    const stop = bindKeyboardInset(bar);
    expect(bar.style.getPropertyValue("--keyboard-inset")).toBe("344px");
    stop();
    expect(bar.style.getPropertyValue("--keyboard-inset")).toBe("12px");
  });

  it("follows the visual viewport and reports every write", () => {
    setWindowSize(390, 844);
    const viewport = fakeVisualViewport(844);
    override(window, "visualViewport", viewport);
    const bar = document.createElement("div");
    document.body.append(bar);
    const seen: number[] = [];
    const stop = bindKeyboardInset(bar, { onInset: (px) => seen.push(px) });
    expect(bar.style.getPropertyValue("--keyboard-inset")).toBe("0px");
    viewport.height = 500;
    viewport.fire();
    expect(bar.style.getPropertyValue("--keyboard-inset")).toBe("344px");
    expect(seen).toEqual([0, 344]);
    viewport.height = 844;
    viewport.fire();
    expect(bar.style.getPropertyValue("--keyboard-inset")).toBe("0px");
    stop();
  });

  it("writes zero where there is no visual viewport to cover", () => {
    setWindowSize(390, 844);
    const bar = document.createElement("div");
    document.body.append(bar);
    const stop = bindKeyboardInset(bar);
    expect(bar.style.getPropertyValue("--keyboard-inset")).toBe("0px");
    stop();
    expect(bar.style.getPropertyValue("--keyboard-inset")).toBe("");
  });

  it("honours a custom property name and stops listening on release", () => {
    setWindowSize(390, 844);
    const viewport = fakeVisualViewport(844);
    override(window, "visualViewport", viewport);
    const bar = document.createElement("div");
    document.body.append(bar);
    const stop = bindKeyboardInset(bar, { property: "--kb" });
    viewport.height = 500;
    viewport.fire();
    expect(bar.style.getPropertyValue("--kb")).toBe("344px");
    stop();
    viewport.height = 844;
    viewport.fire();
    expect(bar.style.getPropertyValue("--kb")).toBe("");
  });
});
