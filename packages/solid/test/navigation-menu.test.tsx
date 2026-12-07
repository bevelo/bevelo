// The navigation menu on Solid's headless path.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import type { NavigationMenuItem } from "@bevelo/core";
import { NavigationMenu } from "../src/navigation-menu";

const items: NavigationMenuItem[] = [
  {
    id: "docs",
    label: "Docs",
    content: [
      { tag: "a", attrs: { href: "#guides" }, children: ["Guides"] },
      { tag: "a", attrs: { href: "#api" }, children: ["API"] },
    ],
  },
  { id: "pricing", label: "Pricing", content: [{ tag: "p", children: ["Plans"] }] },
  { id: "about", label: "About" },
];

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
});

const buttonOf = (root: HTMLElement, id: string): HTMLButtonElement => {
  const found = root.querySelector<HTMLButtonElement>(`[data-value="${id}"]`);
  if (found === null) {
    throw new Error("missing trigger " + id);
  }
  return found;
};

const panelOf = (id: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-menu-panel="${id}"]`);

const viewportOf = (): HTMLElement => {
  const found = document.querySelector<HTMLElement>('[data-slot="navigation-menu-viewport"]');
  if (found === null) {
    throw new Error("missing viewport");
  }
  return found;
};

const indicatorOf = (): HTMLElement => {
  const found = document.querySelector<HTMLElement>('[data-slot="navigation-menu-indicator"]');
  if (found === null) {
    throw new Error("missing indicator");
  }
  return found;
};

function rect(x: number, y: number, width: number, height: number): DOMRect {
  return {
    x,
    y,
    width,
    height,
    top: y,
    left: x,
    right: x + width,
    bottom: y + height,
    toJSON: () => ({}),
  } as DOMRect;
}

function click(target: Element): void {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
}

function press(target: Element, key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

function hover(target: Element): void {
  target.dispatchEvent(new Event("pointerenter"));
}

function leave(target: Element): void {
  target.dispatchEvent(new Event("pointerleave"));
}

function pointerdown(target: Element): Event {
  const event = new Event("pointerdown", { bubbles: true, composed: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

describe("Solid NavigationMenu", () => {
  it("renders a labelled landmark, one trigger per section and every panel", () => {
    const view = renderView(() => <NavigationMenu items={items} label="Main" />);
    const nav = view.firstElementChild as HTMLElement;
    expect(nav.tagName).toBe("NAV");
    expect(nav.getAttribute("aria-label")).toBe("Main");
    expect(nav.getAttribute("data-state")).toBe("closed");
    const bar = nav.querySelector("ul");
    expect(bar?.getAttribute("role")).toBe("menubar");
    expect(bar?.children).toHaveLength(3);
    const docs = buttonOf(nav, "docs");
    expect(docs.getAttribute("role")).toBe("menuitem");
    expect(docs.getAttribute("aria-expanded")).toBe("false");
    expect(docs.textContent).toBe("Docs");
    expect(docs.getAttribute("tabindex")).toBe("0");
    expect(docs.getAttribute("aria-controls")).toBe(panelOf("docs")?.id);
    for (const id of ["docs", "pricing", "about"]) {
      expect(panelOf(id)?.getAttribute("role")).toBe("region");
      expect(panelOf(id)?.hasAttribute("hidden")).toBe(true);
    }
    expect(panelOf("docs")?.parentElement).toBe(viewportOf());
    expect(viewportOf().hasAttribute("hidden")).toBe(true);
    expect(indicatorOf().getAttribute("data-state")).toBe("closed");
  });

  it("opens on click, closes on a second click and reports every transition", () => {
    const onOpenChange = vi.fn();
    const view = renderView(() => (
      <NavigationMenu items={items} onOpenChange={onOpenChange} />
    ));
    const nav = view.firstElementChild as HTMLElement;
    const docs = buttonOf(nav, "docs");
    click(docs);
    expect(onOpenChange).toHaveBeenCalledWith(
      "docs",
      expect.objectContaining({ reason: "item-press" }),
    );
    expect(docs.getAttribute("aria-expanded")).toBe("true");
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(false);
    expect(panelOf("docs")?.querySelectorAll("a")).toHaveLength(2);
    expect(viewportOf().getAttribute("data-state")).toBe("open");
    expect(viewportOf().getAttribute("data-placement")).toBe("bottom-start");
    click(docs);
    expect(onOpenChange).toHaveBeenLastCalledWith(
      undefined,
      expect.objectContaining({ reason: "item-press" }),
    );
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(true);
  });

  it("follows a controlled value and reports without applying", () => {
    const [openId, setOpenId] = createSignal<string | undefined>("docs");
    const onOpenChange = vi.fn();
    const view = renderView(() => (
      <NavigationMenu items={items} openId={openId()} onOpenChange={onOpenChange} />
    ));
    const nav = view.firstElementChild as HTMLElement;
    click(buttonOf(nav, "pricing"));
    expect(onOpenChange).toHaveBeenCalledWith(
      "pricing",
      expect.objectContaining({ reason: "item-press" }),
    );
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(false);
    setOpenId("pricing");
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(true);
    expect(panelOf("pricing")?.hasAttribute("hidden")).toBe(false);
  });

  it("opens on hover only after the injected delay", () => {
    const jobs: { run: () => void; delay: number; cancelled: boolean }[] = [];
    const schedule = (run: () => void, delay: number) => {
      const job = { run, delay, cancelled: false };
      jobs.push(job);
      return {
        cancel() {
          job.cancelled = true;
        },
      };
    };
    const view = renderView(() => (
      <NavigationMenu items={items} schedule={schedule} hoverDelay={200} />
    ));
    const nav = view.firstElementChild as HTMLElement;
    const docs = buttonOf(nav, "docs");
    hover(docs);
    expect(jobs[0]?.delay).toBe(200);
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(true);
    jobs[0]?.run();
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(false);
  });

  it("cancels a pending hover open when the pointer leaves first", () => {
    const jobs: { run: () => void; cancelled: boolean }[] = [];
    const schedule = (run: () => void) => {
      const job = { run, cancelled: false };
      jobs.push(job);
      return {
        cancel() {
          job.cancelled = true;
        },
      };
    };
    const view = renderView(() => (
      <NavigationMenu items={items} schedule={schedule} />
    ));
    const nav = view.firstElementChild as HTMLElement;
    const docs = buttonOf(nav, "docs");
    hover(docs);
    leave(docs);
    expect(jobs[0]?.cancelled).toBe(true);
    jobs[0]?.run();
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(true);
  });

  it("closes on an outside press and keeps a press inside the bar", () => {
    const view = renderView(() => <NavigationMenu items={items} />);
    const nav = view.firstElementChild as HTMLElement;
    click(buttonOf(nav, "docs"));
    const inside = pointerdown(buttonOf(nav, "pricing"));
    expect(inside.defaultPrevented).toBe(false);
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(false);
    const outside = document.createElement("div");
    document.body.append(outside);
    pointerdown(outside);
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(true);
  });

  it("moves focus with the axis arrows, Home and End", () => {
    const view = renderView(() => <NavigationMenu items={items} />);
    const nav = view.firstElementChild as HTMLElement;
    const docs = buttonOf(nav, "docs");
    docs.focus();
    press(docs, "ArrowRight");
    expect(document.activeElement).toBe(buttonOf(nav, "pricing"));
    expect(buttonOf(nav, "pricing").getAttribute("tabindex")).toBe("0");
    expect(buttonOf(nav, "docs").getAttribute("tabindex")).toBe("-1");
    press(document.activeElement as Element, "End");
    expect(document.activeElement).toBe(buttonOf(nav, "about"));
    press(document.activeElement as Element, "Home");
    expect(document.activeElement).toBe(buttonOf(nav, "docs"));
  });

  it("opens with Down and moves focus into the panel, Escape returns it", () => {
    const view = renderView(() => <NavigationMenu items={items} />);
    const nav = view.firstElementChild as HTMLElement;
    const docs = buttonOf(nav, "docs");
    docs.focus();
    press(docs, "ArrowDown");
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(false);
    expect(document.activeElement?.tagName).toBe("A");
    const escape = press(document.activeElement as Element, "Escape");
    expect(escape.defaultPrevented).toBe(true);
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(true);
    expect(document.activeElement).toBe(docs);
  });

  it("moves on Up/Down and opens on Right when vertical", () => {
    const view = renderView(() => <NavigationMenu items={items} orientation="vertical" />);
    const nav = view.firstElementChild as HTMLElement;
    expect(nav.getAttribute("data-orientation")).toBe("vertical");
    const docs = buttonOf(nav, "docs");
    docs.focus();
    press(docs, "ArrowDown");
    expect(document.activeElement).toBe(buttonOf(nav, "pricing"));
    press(document.activeElement as Element, "ArrowRight");
    expect(panelOf("pricing")?.hasAttribute("hidden")).toBe(false);
  });

  it("positions the viewport from the open trigger and sizes it from the panel", () => {
    const view = renderView(() => <NavigationMenu items={items} />);
    const nav = view.firstElementChild as HTMLElement;
    const docs = buttonOf(nav, "docs");
    docs.getBoundingClientRect = () => rect(20, 10, 60, 30);
    const panel = panelOf("docs") as HTMLElement;
    panel.getBoundingClientRect = () => rect(0, 0, 320, 144);
    click(docs);
    const viewport = viewportOf();
    expect([viewport.style.marginLeft, viewport.style.marginTop]).toEqual(["20px", "48px"]);
    expect(viewport.style.getPropertyValue("--viewport-width")).toBe("320px");
    expect(viewport.style.getPropertyValue("--viewport-height")).toBe("144px");
  });

  it("positions the indicator from the open trigger's box inside the bar", () => {
    const view = renderView(() => <NavigationMenu items={items} />);
    const nav = view.firstElementChild as HTMLElement;
    nav.getBoundingClientRect = () => rect(100, 40, 400, 30);
    const docs = buttonOf(nav, "docs");
    docs.getBoundingClientRect = () => rect(120, 45, 60, 30);
    click(docs);
    const indicator = indicatorOf();
    expect(indicator.hasAttribute("data-visible")).toBe(true);
    expect(indicator.style.getPropertyValue("--active-item-left")).toBe("20px");
    expect(indicator.style.getPropertyValue("--active-item-top")).toBe("5px");
    expect(indicator.style.getPropertyValue("--active-item-width")).toBe("60px");
  });

  it("reports the primitive through the ref channel", () => {
    let handle: any = null;
    const view = renderView(() => (
      <NavigationMenu items={items} ref={(value) => (handle = value)} />
    ));
    expect(handle?.element).toBe(view.firstElementChild);
    expect(handle?.api.openId()).toBeUndefined();
    click(buttonOf(view.firstElementChild as HTMLElement, "docs"));
    expect(handle?.api.openId()).toBe("docs");
  });
});
