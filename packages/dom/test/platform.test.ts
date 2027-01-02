import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  announce,
  bindDismissals,
  focusablePressTarget,
  focusables,
  focusFirst,
  isTopLayer,
  layerRoot,
  layers,
  lockScroll,
  pushLayer,
  registerPortal,
  prefersReducedMotion,
  rememberFocus,
  restoreFocus,
  setAnnouncer,
  setInertOuter,
  setLayerRoot,
  trackFocusHeld,
  trapFocus,
} from "../src/index";

const cleanups: (() => void)[] = [];

function track<T extends () => void>(cleanup: T): T {
  cleanups.push(cleanup);
  return cleanup;
}

function make(tag = "div"): HTMLElement {
  const element = document.createElement(tag);
  document.body.append(element);
  return element;
}

function key(
  target: EventTarget,
  name: string,
  init: KeyboardEventInit = {},
): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key: name,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

function pointer(target: EventTarget, type = "pointerdown"): PointerEvent {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
    pointerId: 1,
  });
  target.dispatchEvent(event);
  return event;
}

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const region = (priority: "polite" | "assertive"): Element | null =>
  document.querySelector('[data-bevelo-announcer="' + priority + '"]');

function focusFixture(html: string): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = html;
  document.body.append(root);
  return root;
}

function stubViewport(width: number, clientWidth: number): void {
  const previousWidth = window.innerWidth;
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  Object.defineProperty(document.documentElement, "clientWidth", {
    configurable: true,
    value: clientWidth,
  });
  track(() => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: previousWidth });
    Reflect.deleteProperty(document.documentElement, "clientWidth");
  });
}

afterEach(() => {
  while (cleanups.length > 0) {
    const cleanup = cleanups.pop();
    cleanup?.();
  }
  setAnnouncer(undefined);
  setLayerRoot(undefined);
  layerRoot().replaceChildren();
  setInertOuter(false);
  document.body.innerHTML = "";
  document.documentElement.style.overflow = "";
  document.body.style.paddingRight = "";
});

describe("layer stack", () => {
  it("keeps layers bottom to top and reports the top", () => {
    const bottom = make();
    const top = make();
    const first = pushLayer(bottom);
    track(first.release);
    const second = pushLayer(top);
    track(second.release);
    expect(layers()).toEqual([bottom, top]);
    expect(isTopLayer(top)).toBe(true);
    expect(isTopLayer(bottom)).toBe(false);
    expect(second.id).toBeGreaterThan(first.id);
  });

  it("drops a released layer and promotes the one below it", () => {
    const bottom = make();
    const top = make();
    const first = pushLayer(bottom);
    const second = pushLayer(top);
    second.release();
    second.release();
    expect(layers()).toEqual([bottom]);
    expect(isTopLayer(bottom)).toBe(true);
    first.release();
    expect(layers()).toEqual([]);
  });

  it("asks only the top layer for Escape", () => {
    const bottom = make();
    const top = make();
    const onBottom = vi.fn();
    const onTop = vi.fn();
    track(pushLayer(bottom, { onDismiss: onBottom }).release);
    track(pushLayer(top, { onDismiss: onTop }).release);
    key(document, "Escape");
    expect(onTop).toHaveBeenCalledTimes(1);
    expect(onTop.mock.calls[0]?.[0]).toBe("escape-key");
    expect(onBottom).not.toHaveBeenCalled();
  });

  it("moves Escape to the next layer once the top one is released", () => {
    const bottom = make();
    const top = make();
    const onBottom = vi.fn();
    const onTop = vi.fn();
    track(pushLayer(bottom, { onDismiss: onBottom }).release);
    const layer = pushLayer(top, { onDismiss: onTop });
    layer.release();
    key(document, "Escape");
    expect(onTop).not.toHaveBeenCalled();
    expect(onBottom).toHaveBeenCalledTimes(1);
  });

  it("prevents the default only when a layer handles Escape", () => {
    const silent = make();
    track(pushLayer(silent).release);
    expect(key(document, "Escape").defaultPrevented).toBe(false);

    const handler = vi.fn(() => true);
    track(pushLayer(make(), { onDismiss: handler }).release);
    expect(key(document, "Escape").defaultPrevented).toBe(true);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("ignores Escape that was already handled, modified or is not Escape", () => {
    const onDismiss = vi.fn();
    track(pushLayer(make(), { onDismiss }).release);
    const prevented = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    prevented.preventDefault();
    document.dispatchEvent(prevented);
    key(document, "Escape", { metaKey: true });
    key(document, "Enter");
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("dismisses a specific layer whatever its position", () => {
    const bottom = make();
    const top = make();
    const onBottom = vi.fn();
    const onTop = vi.fn();
    const first = pushLayer(bottom, { onDismiss: onBottom });
    track(first.release);
    track(pushLayer(top, { onDismiss: onTop }).release);
    first.dismiss("outside-press");
    expect(onBottom).toHaveBeenCalledWith("outside-press");
    expect(onTop).not.toHaveBeenCalled();
  });

  it("creates the layer root lazily under body and reuses it", () => {
    expect(document.querySelector("[data-ui-layer-root]")).toBeNull();
    const root = layerRoot();
    expect(root.getAttribute("data-ui-layer-root")).toBe("");
    expect(root.parentElement).toBe(document.body);
    expect(layerRoot()).toBe(root);
  });

  it("re-appends the layer root when the host cleared the body", () => {
    const root = layerRoot();
    document.body.innerHTML = "";
    const live = layerRoot();
    expect(live).toBe(root);
    expect(live.parentElement).toBe(document.body);
  });

  it("uses a host-supplied layer root until it is cleared", () => {
    const custom = make();
    setLayerRoot(custom);
    expect(layerRoot()).toBe(custom);
    setLayerRoot(undefined);
    const fallback = layerRoot();
    expect(fallback).not.toBe(custom);
    expect(fallback.parentElement).toBe(document.body);
  });

  it("makes the page inert and locks scroll for a modal layer", () => {
    const app = make();
    const dialog = document.createElement("div");
    layerRoot().append(dialog);
    const layer = pushLayer(dialog, { modal: true });
    track(layer.release);
    expect(app.hasAttribute("inert")).toBe(true);
    expect(document.documentElement.style.overflow).toBe("hidden");
    layer.release();
    expect(app.hasAttribute("inert")).toBe(false);
    expect(document.documentElement.style.overflow).toBe("");
    expect(document.body.style.paddingRight).toBe("");
  });
});

describe("bindDismissals", () => {
  it("dismisses on Escape with the event", () => {
    const panel = make();
    const onDismiss = vi.fn();
    track(bindDismissals(panel, onDismiss));
    const event = key(document, "Escape");
    expect(onDismiss).toHaveBeenCalledTimes(1);
    const [reason, received] = onDismiss.mock.calls[0] ?? [];
    expect(reason).toBe("escape-key");
    expect(received).toBe(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("leaves a declined Escape unprevented", () => {
    track(bindDismissals(make(), () => false));
    expect(key(document, "Escape").defaultPrevented).toBe(false);
  });

  it("dismisses a press outside the element", () => {
    const panel = make();
    const outside = make();
    const onDismiss = vi.fn();
    track(bindDismissals(panel, onDismiss));
    const event = pointer(outside);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onDismiss.mock.calls[0]?.[0]).toBe("outside-press");
    expect(event.defaultPrevented).toBe(true);
  });

  it("does not dismiss a press inside the element", () => {
    const panel = make();
    const inside = document.createElement("button");
    panel.append(inside);
    const onDismiss = vi.fn();
    track(bindDismissals(panel, onDismiss));
    pointer(inside);
    pointer(panel);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("counts a press inside a portalled child as inside", () => {
    const panel = make();
    const portal = document.createElement("div");
    const option = document.createElement("button");
    portal.append(option);
    layerRoot().append(portal);
    registerPortal(portal, panel);
    const onDismiss = vi.fn();
    track(bindDismissals(panel, onDismiss));
    pointer(option);
    expect(onDismiss).not.toHaveBeenCalled();
    registerPortal(portal, null);
    pointer(option);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("lets a declined outside press continue", () => {
    const panel = make();
    const outside = make();
    const onDismiss = vi.fn(() => false);
    track(bindDismissals(panel, onDismiss));
    expect(pointer(outside).defaultPrevented).toBe(false);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("stops listening after its cleanup", () => {
    const panel = make();
    const outside = make();
    const onDismiss = vi.fn();
    const off = bindDismissals(panel, onDismiss);
    off();
    pointer(outside);
    key(document, "Escape");
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("dismisses every layer a press is outside of, top first, until one shields", () => {
    const bottom = make();
    const top = make();
    const calls: string[] = [];
    track(bindDismissals(bottom, () => void calls.push("bottom")));
    track(bindDismissals(top, () => void calls.push("top")));
    pointer(make());
    expect(calls).toEqual(["top", "bottom"]);
    const shielded = make();
    track(bindDismissals(shielded, () => void calls.push("shielded"), { shield: true }));
    calls.length = 0;
    pointer(make());
    expect(calls).toEqual(["shielded"]);
  });

  it("hears Escape from inside the layer element", () => {
    const panel = make();
    const inside = document.createElement("button");
    panel.append(inside);
    const onDismiss = vi.fn();
    track(bindDismissals(panel, onDismiss));
    key(inside, "Escape");
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onDismiss.mock.calls[0]?.[0]).toBe("escape-key");
  });

  it("leaves Escape alone when a control inside already handled it", () => {
    const panel = make();
    const inside = document.createElement("button");
    panel.append(inside);
    inside.addEventListener("keydown", (event) => event.preventDefault());
    const onDismiss = vi.fn();
    track(bindDismissals(panel, onDismiss));
    key(inside, "Escape");
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("receives a programmatic dismissal through the layer it reuses", () => {
    const panel = make();
    const layer = pushLayer(panel);
    track(layer.release);
    const onDismiss = vi.fn();
    track(bindDismissals(panel, onDismiss));
    layer.dismiss("escape-key");
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onDismiss.mock.calls[0]?.[0]).toBe("escape-key");
    expect(onDismiss.mock.calls[0]?.[1]).toBeInstanceOf(Event);
  });

  it("does not dismiss a layer beneath a press that lands in a nested layer", () => {
    const bottom = make();
    const top = make();
    const onBottom = vi.fn();
    const onTop = vi.fn();
    track(bindDismissals(bottom, onBottom));
    track(bindDismissals(top, onTop));
    pointer(top);
    expect(onTop).not.toHaveBeenCalled();
    expect(onBottom).not.toHaveBeenCalled();
  });

  it("reuses the layer an overlay already pushed", () => {
    const panel = make();
    track(pushLayer(panel).release);
    const onDismiss = vi.fn();
    track(bindDismissals(panel, onDismiss));
    expect(layers()).toHaveLength(1);
    key(document, "Escape");
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe("focus moving into a layer that is not on the stack yet", () => {
  const nested = (): { parent: HTMLElement; opener: HTMLElement; child: HTMLElement; field: HTMLElement } => {
    const parent = make();
    const opener = document.createElement("button");
    parent.append(opener);
    const child = make();
    const field = document.createElement("input");
    child.append(field, document.createElement("input"));
    return { parent, opener, child, field };
  };

  it("keeps the parent when the child names its trigger after taking focus", async () => {
    const { parent, opener, child, field } = nested();
    const left = vi.fn();
    track(bindDismissals(parent, () => true, { onFocusOut: left }));
    opener.focus();
    field.focus();
    track(bindDismissals(child, () => true, { inside: () => [opener] }));
    await tick();
    expect(left).not.toHaveBeenCalled();
  });

  it("finds the parent of a child with no trigger from where focus was", async () => {
    const { parent, opener, child, field } = nested();
    const left = vi.fn();
    track(bindDismissals(parent, () => true, { onFocusOut: left }));
    opener.focus();
    field.focus();
    track(bindDismissals(child, () => true));
    await tick();
    expect(left).not.toHaveBeenCalled();
  });

  it("still reports focus moving to an unrelated element, once", async () => {
    const { parent, opener } = nested();
    const elsewhere = make("button");
    const left = vi.fn();
    track(bindDismissals(parent, () => true, { onFocusOut: left }));
    opener.focus();
    elsewhere.focus();
    await tick();
    expect(left).toHaveBeenCalledTimes(1);
  });
});

describe("focusables", () => {
  it("keeps tabbable elements in document order", () => {
    const root = focusFixture(
      '<button id="one">one</button><div id="skip" tabindex="-1">skip</div><button id="two">two</button>',
    );
    expect(focusables(root).map((element) => element.id)).toEqual(["one", "two"]);
  });

  it("skips disabled controls, aria-disabled controls and disabled fieldsets", () => {
    const root = focusFixture(
      '<button id="ok">ok</button><button id="native" disabled>no</button>' +
      '<button id="aria" aria-disabled="true">no</button>' +
      '<fieldset disabled><button id="field">no</button></fieldset>',
    );
    expect(focusables(root).map((element) => element.id)).toEqual(["ok"]);
  });

  it("skips hidden, display:none, inert and aria-hidden subtrees", () => {
    const root = focusFixture(
      '<button id="visible">v</button>' +
      '<div hidden><button id="hidden">h</button></div>' +
      '<div style="display:none"><button id="display">d</button></div>' +
      '<div inert><button id="inert">i</button></div>' +
      '<div aria-hidden="true"><button id="aria">a</button></div>',
    );
    expect(focusables(root).map((element) => element.id)).toEqual(["visible"]);
  });

  it("includes an explicit tabindex on an element that is not natively focusable", () => {
    const root = focusFixture('<div id="card" tabindex="0">card</div>');
    expect(focusables(root).map((element) => element.id)).toEqual(["card"]);
  });

  it("returns nothing for a detached root", () => {
    const root = document.createElement("div");
    root.innerHTML = "<button>detached</button>";
    expect(focusables(root)).toEqual([]);
  });

  it("finds the focusable control a press lands in", () => {
    const root = focusFixture(
      '<button id="button"><span id="child">child</span></button>' +
      '<button id="disabled" disabled><span id="disabled-child">child</span></button>' +
      '<div id="region" tabindex="-1"><span id="region-child">child</span></div>',
    );
    expect(focusablePressTarget(root.querySelector("#child") ?? null)?.id).toBe("button");
    expect(focusablePressTarget(root.querySelector("#disabled-child") ?? null)).toBeUndefined();
    expect(focusablePressTarget(root.querySelector("#region-child") ?? null)?.id).toBe("region");
  });
});

describe("focusFirst", () => {
  it("focuses and returns the first tabbable descendant", () => {
    const root = focusFixture('<button id="first">a</button><button id="second">b</button>');
    const first = root.querySelector<HTMLButtonElement>("#first");
    expect(focusFirst(root)).toBe(first);
    expect(document.activeElement).toBe(first);
  });

  it("uses the fallback when nothing inside is tabbable", () => {
    const root = focusFixture("<p>text</p>");
    const fallback = document.createElement("button");
    document.body.append(fallback);
    expect(focusFirst(root, { fallback })).toBe(fallback);
    expect(document.activeElement).toBe(fallback);
  });

  it("falls back to a root that opted into focus", () => {
    const root = focusFixture("<p>text</p>");
    root.setAttribute("tabindex", "-1");
    expect(focusFirst(root)).toBe(root);
    expect(document.activeElement).toBe(root);
  });

  it("returns undefined when there is nowhere to put focus", () => {
    const root = focusFixture("<p>text</p>");
    expect(focusFirst(root)).toBeUndefined();
    expect(document.activeElement).toBe(document.body);
  });
});

describe("trapFocus", () => {
  function fixture() {
    const root = focusFixture(
      '<button id="first">1</button><button id="middle">2</button><button id="last">3</button>',
    );
    return {
      root,
      first: root.querySelector<HTMLButtonElement>("#first")!,
      middle: root.querySelector<HTMLButtonElement>("#middle")!,
      last: root.querySelector<HTMLButtonElement>("#last")!,
    };
  }

  it("wraps Tab from the last item to the first", () => {
    const { root, first, last } = fixture();
    track(trapFocus(root));
    last.focus();
    const event = key(last, "Tab");
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);
  });

  it("wraps Shift+Tab from the first item to the last", () => {
    const { root, first, last } = fixture();
    track(trapFocus(root));
    first.focus();
    const event = key(first, "Tab", { shiftKey: true });
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);
  });

  it("leaves Tab in the middle to the browser", () => {
    const { root, middle } = fixture();
    track(trapFocus(root));
    middle.focus();
    const event = key(middle, "Tab");
    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(middle);
  });

  it("pulls back focus that escaped the root", () => {
    const { root, first } = fixture();
    track(trapFocus(root));
    const outside = make("button");
    outside.focus();
    expect(document.activeElement).toBe(first);
  });

  it("stops trapping after its cleanup", () => {
    const { root, last } = fixture();
    const off = trapFocus(root);
    off();
    const outside = make("button");
    outside.focus();
    expect(document.activeElement).toBe(outside);
    last.focus();
    expect(key(last, "Tab").defaultPrevented).toBe(false);
  });
});

describe("trapFocus with nested modal layers", () => {
  interface OpenModal {
    readonly element: HTMLElement;
    closed: boolean;
    close(): void;
  }

  /**
   * Opens a modal the way the overlay components do it: a portalled panel, a
   * pushed modal layer, dismissals bound to it, its own focus trap and the
   * layer's remembered focus. Two of these at once is the reported repro.
   */
  function openModal(html: string): OpenModal {
    const element = document.createElement("div");
    element.setAttribute("tabindex", "-1");
    element.innerHTML = html;
    layerRoot().append(element);
    const releaseMemory = rememberFocus();
    const layer = pushLayer(element, { modal: true });
    const state: OpenModal = {
      element,
      closed: false,
      close() {
        if (state.closed) {
          return;
        }
        state.closed = true;
        untrap();
        unbind();
        element.remove();
        layer.release();
        releaseMemory();
      },
    };
    const unbind = bindDismissals(element, () => {
      state.close();
      return true;
    });
    const untrap = trapFocus(element);
    focusFirst(element);
    return state;
  }

  /** jsdom reports a listener's throw on window instead of throwing from the
   * dispatch, so an overflowing trap would otherwise look like a pass. */
  function collectUncaught(): string[] {
    const messages: string[] = [];
    const onError = (event: ErrorEvent): void => {
      messages.push(event.message);
      // Keep the virtual console quiet: the assertion should be what fails.
      event.preventDefault();
    };
    window.addEventListener("error", onError);
    track(() => window.removeEventListener("error", onError));
    return messages;
  }

  it("opens a second modal over the first without bouncing focus between traps", () => {
    const page = document.createElement("main");
    const opener = document.createElement("button");
    opener.textContent = "open";
    page.append(opener);
    document.body.append(page);
    opener.focus();
    const uncaught = collectUncaught();

    const outer = openModal('<button id="outer">outer</button>');
    track(outer.close);
    const outerButton = outer.element.querySelector("#outer");
    expect(document.activeElement).toBe(outerButton);
    expect(page.hasAttribute("inert")).toBe(true);

    const inner = openModal('<button id="inner">inner</button>');
    track(inner.close);
    const innerButton = inner.element.querySelector("#inner");

    // The two traps must not re-focus each other until the stack overflows.
    expect(uncaught).toEqual([]);
    expect(document.activeElement).toBe(innerButton);
    expect(page.hasAttribute("inert")).toBe(true);

    // Escape belongs to the top layer and gives focus back to the layer below.
    const escape = key(document, "Escape");
    expect(escape.defaultPrevented).toBe(true);
    expect(inner.closed).toBe(true);
    expect(outer.closed).toBe(false);
    expect(document.activeElement).toBe(outerButton);
    expect(page.hasAttribute("inert")).toBe(true);

    // Closing the last layer restores the original focus and leaves no inert.
    outer.close();
    expect(document.activeElement).toBe(opener);
    expect(page.hasAttribute("inert")).toBe(false);
    expect(layers()).toEqual([]);
    expect(document.documentElement.style.overflow).toBe("");
    expect(uncaught).toEqual([]);
  });

  it("gives Tab to the innermost trap when a second modal opens", () => {
    const outer = openModal('<button id="outer">outer</button>');
    track(outer.close);
    const inner = openModal(
      '<button id="inner-first">first</button><button id="inner-last">last</button>',
    );
    track(inner.close);
    const innerFirst = inner.element.querySelector("#inner-first") as HTMLElement;
    const innerLast = inner.element.querySelector("#inner-last") as HTMLElement;
    innerLast.focus();

    const moves: Element[] = [];
    const onFocusIn = (event: FocusEvent): void => {
      if (event.target instanceof Element) {
        moves.push(event.target);
      }
    };
    document.addEventListener("focusin", onFocusIn, true);
    track(() => document.removeEventListener("focusin", onFocusIn, true));

    const event = key(innerLast, "Tab");
    expect(event.defaultPrevented).toBe(true);
    // One move, into the inner trap: the outer trap must not steal Tab first.
    expect(moves).toEqual([innerFirst]);
    expect(document.activeElement).toBe(innerFirst);
  });
});

describe("rememberFocus and restoreFocus", () => {
  it("gives focus back when the release runs", () => {
    const trigger = make("button");
    trigger.focus();
    const release = rememberFocus();
    const other = make("button");
    other.focus();
    release();
    expect(document.activeElement).toBe(trigger);
  });

  it("restores through restoreFocus whatever rememberFocus recorded", () => {
    const trigger = make("button");
    trigger.focus();
    rememberFocus();
    const other = make("button");
    other.focus();
    restoreFocus();
    expect(document.activeElement).toBe(trigger);
  });

  it("does not focus a remembered element that left the document", () => {
    const trigger = make("button");
    trigger.focus();
    const release = rememberFocus();
    trigger.remove();
    const other = make("button");
    other.focus();
    release();
    expect(document.activeElement).toBe(other);
  });

  it("remembers nothing when the body has focus", () => {
    const release = rememberFocus();
    const other = make("button");
    other.focus();
    release();
    expect(document.activeElement).toBe(other);
  });
});

describe("the focus hand-back a popup gives", () => {
  /** A panel portalled into the layer root, with a control inside it. */
  function panelWithControl(): { panel: HTMLElement; control: HTMLElement } {
    const panel = document.createElement("div");
    panel.setAttribute("tabindex", "-1");
    const control = document.createElement("button");
    panel.append(control);
    layerRoot().append(panel);
    return { panel, control };
  }

  it("gives focus back to the opener when it can still take it", () => {
    const opener = make("button");
    opener.focus();
    const release = rememberFocus();
    const { panel, control } = panelWithControl();
    control.focus();
    release({ panel, tookFocus: true });
    expect(document.activeElement).toBe(opener);
  });

  it("lets focus fall to the document when the opener is disabled", () => {
    // The close usually disables the trigger that opened the panel: focus() on it
    // fails silently, which is the failure a reader notices as the keyboard
    // having stopped working.
    const opener = make("button");
    opener.focus();
    const release = rememberFocus();
    opener.setAttribute("disabled", "");
    const { panel, control } = panelWithControl();
    control.focus();
    release({ panel, tookFocus: true });
    expect(document.activeElement).toBe(document.body);
  });

  it("lets focus fall to the document when there was no opener", () => {
    const active = document.activeElement;
    if (active instanceof HTMLElement) {
      active.blur();
    }
    const release = rememberFocus();
    const { panel, control } = panelWithControl();
    control.focus();
    release({ panel, tookFocus: true });
    expect(document.activeElement).toBe(document.body);
  });

  it("leaves focus where the user moved it", () => {
    // The user tabbed to a field outside the panel; closing the panel is not a
    // reason to undo that. The blind restore always pulled focus back.
    const opener = make("button");
    opener.focus();
    const release = rememberFocus();
    const { panel } = panelWithControl();
    const elsewhere = make("button");
    elsewhere.focus();
    release({ panel, tookFocus: true });
    expect(document.activeElement).toBe(elsewhere);
  });

  it("gives nothing back when the panel never took focus", () => {
    const opener = make("button");
    opener.focus();
    const release = rememberFocus();
    const { panel } = panelWithControl();
    const elsewhere = make("button");
    elsewhere.focus();
    release({ panel, tookFocus: false });
    expect(document.activeElement).toBe(elsewhere);
  });
});

describe("trackFocusHeld", () => {
  function panelWithControl(): { panel: HTMLElement; control: HTMLElement } {
    const panel = make();
    const control = document.createElement("button");
    panel.append(control);
    return { panel, control };
  }

  it("counts focus the close took by hiding the panel as still inside", () => {
    const { panel, control } = panelWithControl();
    const tracker = trackFocusHeld(panel);
    control.focus();
    panel.setAttribute("hidden", "");
    control.blur();
    expect(tracker.held()).toBe(true);
    tracker.release();
  });

  it("counts focus a removal took as still inside when the blur fired before the node left", () => {
    const { panel, control } = panelWithControl();
    const tracker = trackFocusHeld(panel);
    control.focus();
    control.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
    control.remove();
    expect(tracker.held()).toBe(true);
    tracker.release();
  });

  it("counts a blur from a control that is still on screen as the user leaving", () => {
    const { panel, control } = panelWithControl();
    const tracker = trackFocusHeld(panel);
    control.focus();
    control.blur();
    expect(tracker.held()).toBe(false);
    tracker.release();
  });

  it("counts focus the close moved to a fallback while making the panel inert as still inside", () => {
    const { panel, control } = panelWithControl();
    const elsewhere = make("button");
    const tracker = trackFocusHeld(panel);
    control.focus();
    panel.setAttribute("inert", "");
    control.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: elsewhere }));
    elsewhere.focus();
    expect(tracker.held()).toBe(true);
    tracker.release();
  });

  it("counts focus moved elsewhere after a removal as the user leaving", () => {
    const { panel, control } = panelWithControl();
    const tracker = trackFocusHeld(panel);
    control.focus();
    control.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
    control.remove();
    make("button").focus();
    expect(tracker.held()).toBe(false);
    tracker.release();
  });
});

describe("prefersReducedMotion", () => {
  it("reads the preference through the media snapshot", () => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        matches: query.includes("prefers-reduced-motion"),
        media: query,
        onchange: null,
        addListener: () => { },
        removeListener: () => { },
        addEventListener: () => { },
        removeEventListener: () => { },
        dispatchEvent: () => false,
      }),
    });
    try {
      expect(prefersReducedMotion()).toBe(true);
    } finally {
      delete (window as { matchMedia?: unknown }).matchMedia;
    }
  });

  it("answers no preference for a document with no window", () => {
    // A document built by the parser has no defaultView; there is nobody to ask,
    // and the snapshot's fallback (no preference) is the answer.
    const detached = document.implementation.createHTMLDocument("detached");
    expect(prefersReducedMotion(detached)).toBe(false);
  });
});

describe("setInertOuter", () => {
  it("inerts body siblings except the layer root and the given exceptions", () => {
    const app = make();
    const keep = make();
    const previouslyInert = make();
    previouslyInert.setAttribute("inert", "");
    const restore = setInertOuter(true, [keep]);
    expect(app.hasAttribute("inert")).toBe(true);
    expect(keep.hasAttribute("inert")).toBe(false);
    expect(layerRoot().hasAttribute("inert")).toBe(false);
    restore();
    expect(app.hasAttribute("inert")).toBe(false);
    expect(previouslyInert.hasAttribute("inert")).toBe(true);
  });

  it("stays inert until the last release", () => {
    const app = make();
    const first = setInertOuter(true);
    const second = setInertOuter(true);
    first();
    expect(app.hasAttribute("inert")).toBe(true);
    second();
    expect(app.hasAttribute("inert")).toBe(false);
  });

  it("restores the page when called with false", () => {
    const app = make();
    setInertOuter(true);
    expect(app.hasAttribute("inert")).toBe(true);
    setInertOuter(false);
    expect(app.hasAttribute("inert")).toBe(false);
  });

  it("leaves the live regions out of the inert background", async () => {
    announce("hello");
    await tick();
    const polite = region("polite");
    const restore = setInertOuter(true);
    expect(polite?.hasAttribute("inert")).toBe(false);
    restore();
  });

  it("updates inert exemptions for nested modals and restores previous modal on release", () => {
    const app = make();
    const modalA = make();
    const modalB = make();
    const releaseA = setInertOuter(true, [modalA]);
    expect(app.hasAttribute("inert")).toBe(true);
    expect(modalA.hasAttribute("inert")).toBe(false);
    expect(modalB.hasAttribute("inert")).toBe(true);

    const releaseB = setInertOuter(true, [modalB]);
    expect(app.hasAttribute("inert")).toBe(true);
    expect(modalA.hasAttribute("inert")).toBe(true);
    expect(modalB.hasAttribute("inert")).toBe(false);

    releaseB();
    expect(app.hasAttribute("inert")).toBe(true);
    expect(modalA.hasAttribute("inert")).toBe(false);
    expect(modalB.hasAttribute("inert")).toBe(true);

    releaseA();
    expect(app.hasAttribute("inert")).toBe(false);
    expect(modalA.hasAttribute("inert")).toBe(false);
    expect(modalB.hasAttribute("inert")).toBe(false);
  });

  it("holds every scroller behind the layer still, and leaves the layer's own alone", () => {
    const app = make();
    const live = make();
    live.setAttribute("role", "log");
    const modal = make();
    const row = document.createElement("div");
    modal.append(row);
    const held = (target: Element, init: WheelEventInit = {}) =>
      !target.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, composed: true, ...init }));

    const release = setInertOuter(true, [modal]);
    expect(held(document.body)).toBe(true);
    expect(held(app)).toBe(true);
    expect(held(live)).toBe(true);
    expect(held(row)).toBe(false);
    expect(held(modal)).toBe(false);
    expect(held(document.body, { ctrlKey: true })).toBe(false);

    release();
    expect(held(document.body)).toBe(false);
  });

  it("keeps wheel and pinch from a canvas that holds the modal's anchor", () => {
    const canvas = make();
    const anchor = document.createElement("span");
    canvas.append(anchor);
    const modal = make();
    const row = document.createElement("div");
    modal.append(row);
    const heard: string[] = [];
    canvas.addEventListener("wheel", () => heard.push("canvas"));
    modal.addEventListener("wheel", () => heard.push("modal"));
    const wheel = (target: Element, init: WheelEventInit = {}) =>
      target.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, composed: true, ...init }));

    const release = setInertOuter(true, [modal, anchor]);
    expect(wheel(canvas)).toBe(false);
    expect(wheel(canvas, { ctrlKey: true })).toBe(true);
    expect(heard).toEqual([]);
    wheel(row);
    expect(heard).toEqual(["modal"]);

    release();
    wheel(canvas);
    expect(heard).toEqual(["modal", "canvas"]);
  });

  it("keeps a layer portalled out of the modal scrolling", () => {
    const modal = make();
    const release = setInertOuter(true, [modal]);
    const portalled = make();
    const wheel = new WheelEvent("wheel", { bubbles: true, cancelable: true });
    portalled.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(false);
    release();
  });

  it("isolates setInertOuter, layers, and announce across documents", async () => {
    const mainApp = make();
    const doc2 = document.implementation.createHTMLDocument("iframe");
    const doc2App = doc2.createElement("div");
    const doc2Modal = doc2.createElement("div");
    doc2.body.append(doc2App, doc2Modal);

    const release2 = setInertOuter(true, [doc2Modal], doc2);
    expect(doc2App.hasAttribute("inert")).toBe(true);
    expect(doc2Modal.hasAttribute("inert")).toBe(false);
    expect(mainApp.hasAttribute("inert")).toBe(false);

    const l2 = pushLayer(doc2Modal);
    expect(layers(doc2)).toEqual([doc2Modal]);
    expect(layers(document)).toEqual([]);

    announce("doc2-msg", { doc: doc2 });
    await tick();
    expect(doc2.querySelector('[data-bevelo-announcer="polite"]')?.textContent).toBe("doc2-msg");
    expect(region("polite")).toBeNull();

    l2.release();
    release2();
    expect(doc2App.hasAttribute("inert")).toBe(false);
  });

  it("traps focus across open shadow roots", () => {
    const host = make();
    const shadow = host.attachShadow({ mode: "open" });
    const first = document.createElement("button");
    first.textContent = "first";
    const last = document.createElement("button");
    last.textContent = "last";
    shadow.append(first, last);

    expect(focusables(host)).toEqual([first, last]);
    track(trapFocus(host));
    last.focus();
    const tab = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    document.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(shadow.activeElement).toBe(first);
  });
});

describe("lockScroll", () => {
  it("locks page scroll and preserves the scrollbar gap", () => {
    stubViewport(1015, 1000);
    document.body.style.paddingRight = "4px";
    const release = lockScroll();
    expect(document.documentElement.style.overflow).toBe("hidden");
    expect(document.body.style.paddingRight).toBe("19px");
    release();
    expect(document.documentElement.style.overflow).toBe("");
    expect(document.body.style.paddingRight).toBe("4px");
  });

  it("counts nested locks and restores on the last release", () => {
    const first = lockScroll();
    const second = lockScroll();
    first();
    expect(document.documentElement.style.overflow).toBe("hidden");
    second();
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("ignores a double release", () => {
    const release = lockScroll();
    release();
    release();
    expect(document.documentElement.style.overflow).toBe("");
  });
});

describe("announce", () => {
  it("writes a polite live region and clears it before the text", async () => {
    announce("Saved");
    const polite = region("polite");
    expect(polite).not.toBeNull();
    expect(polite?.getAttribute("role")).toBe("status");
    expect(polite?.getAttribute("aria-live")).toBe("polite");
    expect(polite?.textContent).toBe("");
    await tick();
    expect(polite?.textContent).toBe("Saved");
  });

  it("uses an assertive alert region for assertive announcements", async () => {
    announce("Error", { priority: "assertive" });
    const assertive = region("assertive");
    expect(assertive?.getAttribute("role")).toBe("alert");
    expect(assertive?.getAttribute("aria-live")).toBe("assertive");
    await tick();
    expect(assertive?.textContent).toBe("Error");
    expect(region("polite")).toBeNull();
  });

  it("clears before writing so the same text is announced again", async () => {
    announce("Saved");
    await tick();
    const polite = region("polite") as HTMLElement;
    expect(polite.textContent).toBe("Saved");
    announce("Saved");
    expect(polite.textContent).toBe("");
    await tick();
    expect(polite.textContent).toBe("Saved");
  });

  it("replaces a pending announcement instead of queueing it", async () => {
    announce("first");
    announce("second");
    await tick();
    expect(region("polite")?.textContent).toBe("second");
  });

  it("reuses one region per priority", async () => {
    announce("one");
    await tick();
    const polite = region("polite");
    announce("two");
    await tick();
    expect(document.querySelectorAll('[data-bevelo-announcer="polite"]')).toHaveLength(1);
    expect(region("polite")).toBe(polite);
  });

  it("routes announcements to a replacement announcer", () => {
    const spy = vi.fn();
    setAnnouncer(spy);
    announce("hi", { priority: "assertive" });
    expect(spy).toHaveBeenCalledWith("hi", { priority: "assertive" });
    expect(document.querySelector("[data-bevelo-announcer]")).toBeNull();
    setAnnouncer(undefined);
    announce("polite again");
    expect(region("polite")).not.toBeNull();
  });

  it("ignores empty text", () => {
    announce("");
    expect(document.querySelector("[data-bevelo-announcer]")).toBeNull();
  });
});

describe("portal", () => {
  it("tracks layerRoot membership and unregistering portal owners cleanly", () => {
    const owner = make();
    const portal = document.createElement("div");
    layerRoot().append(portal);
    registerPortal(portal, owner);
    expect(layerRoot().contains(portal)).toBe(true);
    registerPortal(portal, null);
    expect(portal.parentElement).toBe(layerRoot());
  });
});
