// The navigation menu on the headless path: the primitive owns the open value,
// the hover clock, the roving tab stop and the keyboard; React owns the bar, the
// one viewport the panels render inside, and the measured position and indicator.

import { act, createRef } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { NavigationMenuItem } from "@bevelo/core";
import { NavigationMenu } from "../src/navigation-menu";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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
const live: (() => void)[] = [];

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  const unmount = () => {
    act(() => root.unmount());
    container?.remove();
  };
  live.push(unmount);
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      const index = live.indexOf(unmount);
      if (index !== -1) {
        live.splice(index, 1);
      }
      unmount();
    },
  };
}

afterEach(() => {
  for (const unmount of Array.from(live)) {
    unmount();
  }
  live.length = 0;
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
  act(() => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

function press(target: Element, key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

function hover(target: Element): void {
  act(() => {
    target.dispatchEvent(new Event("pointerover", { bubbles: true }));
  });
}

function leave(target: Element): void {
  act(() => {
    target.dispatchEvent(new Event("pointerout", { bubbles: true }));
  });
}

function pointerdown(target: Element): Event {
  const event = new Event("pointerdown", { bubbles: true, composed: true, cancelable: true });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

describe("React NavigationMenu", () => {
  it("renders a labelled landmark, one trigger per section and every panel", () => {
    const view = render(<NavigationMenu items={items} label="Main" />);
    const nav = view.container.firstElementChild as HTMLElement;
    expect(nav.tagName).toBe("NAV");
    expect(nav.getAttribute("aria-label")).toBe("Main");
    expect(nav.getAttribute("data-orientation")).toBe("horizontal");
    expect(nav.getAttribute("data-state")).toBe("closed");
    const bar = nav.querySelector("ul");
    expect(bar?.getAttribute("role")).toBe("menubar");
    expect(bar?.children).toHaveLength(3);
    expect(bar?.children[0]?.getAttribute("role")).toBe("none");
    expect(bar?.children[0]?.getAttribute("data-slot")).toBe("navigation-menu-item");

    const docs = buttonOf(nav, "docs");
    expect(docs.tagName).toBe("BUTTON");
    expect(docs.getAttribute("role")).toBe("menuitem");
    expect(docs.getAttribute("data-slot")).toBe("navigation-menu-trigger");
    expect(docs.getAttribute("aria-expanded")).toBe("false");
    expect(docs.textContent).toBe("Docs");
    expect(docs.getAttribute("tabindex")).toBe("0");
    expect(buttonOf(nav, "pricing").getAttribute("tabindex")).toBe("-1");
    expect(docs.getAttribute("aria-controls")).toBe(panelOf("docs")?.id);

    for (const id of ["docs", "pricing", "about"]) {
      const panel = panelOf(id);
      expect(panel?.getAttribute("role")).toBe("region");
      expect(panel?.getAttribute("aria-labelledby")).toBe(buttonOf(nav, id).id);
      expect(panel?.hasAttribute("hidden")).toBe(true);
    }
    // The panel lives inside the one viewport, which is hidden while closed.
    expect(panelOf("docs")?.parentElement).toBe(viewportOf());
    expect(viewportOf().hasAttribute("hidden")).toBe(true);
    expect(indicatorOf().getAttribute("data-state")).toBe("closed");
    expect(indicatorOf().hasAttribute("data-visible")).toBe(false);
    view.unmount();
  });

  it("opens on click, closes on a second click and reports every transition", () => {
    const onOpenChange = vi.fn();
    const view = render(<NavigationMenu items={items} onOpenChange={onOpenChange} />);
    const nav = view.container.firstElementChild as HTMLElement;
    const docs = buttonOf(nav, "docs");
    click(docs);
    expect(onOpenChange).toHaveBeenCalledWith("docs", expect.objectContaining({ reason: "item-press" }));
    expect(docs.getAttribute("aria-expanded")).toBe("true");
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(false);
    expect(panelOf("docs")?.querySelectorAll("a")).toHaveLength(2);
    expect(viewportOf().getAttribute("data-state")).toBe("open");
    expect(viewportOf().hasAttribute("hidden")).toBe(false);
    expect(viewportOf().getAttribute("data-placement")).toBe("bottom-start");

    click(docs);
    expect(onOpenChange).toHaveBeenLastCalledWith(
      undefined,
      expect.objectContaining({ reason: "item-press" }),
    );
    expect(docs.getAttribute("aria-expanded")).toBe("false");
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(true);
    view.unmount();
  });

  it("switches directly to another section and keeps one viewport", () => {
    const view = render(<NavigationMenu items={items} />);
    const nav = view.container.firstElementChild as HTMLElement;
    click(buttonOf(nav, "docs"));
    click(buttonOf(nav, "pricing"));
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(true);
    expect(panelOf("pricing")?.hasAttribute("hidden")).toBe(false);
    expect(document.querySelectorAll('[data-slot="navigation-menu-viewport"]')).toHaveLength(1);
    view.unmount();
  });

  it("reports a controlled gesture without applying it, then follows the prop", () => {
    const onOpenChange = vi.fn();
    const view = render(
      <NavigationMenu items={items} openId="docs" onOpenChange={onOpenChange} />,
    );
    const nav = view.container.firstElementChild as HTMLElement;
    click(buttonOf(nav, "pricing"));
    expect(onOpenChange).toHaveBeenCalledWith("pricing", expect.objectContaining({ reason: "item-press" }));
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(false);
    view.rerender(<NavigationMenu items={items} openId="pricing" onOpenChange={onOpenChange} />);
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(true);
    expect(panelOf("pricing")?.hasAttribute("hidden")).toBe(false);
    view.unmount();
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
    const view = render(
      <NavigationMenu items={items} schedule={schedule} hoverDelay={200} />,
    );
    const nav = view.container.firstElementChild as HTMLElement;
    const docs = buttonOf(nav, "docs");
    hover(docs);
    expect(jobs[0]?.delay).toBe(200);
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(true);
    act(() => jobs[0]?.run());
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(false);
    view.unmount();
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
    const view = render(<NavigationMenu items={items} schedule={schedule} />);
    const nav = view.container.firstElementChild as HTMLElement;
    const docs = buttonOf(nav, "docs");
    hover(docs);
    leave(docs);
    expect(jobs[0]?.cancelled).toBe(true);
    act(() => jobs[0]?.run());
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(true);
    view.unmount();
  });

  it("closes on an outside press and keeps a press inside the bar", () => {
    const view = render(<NavigationMenu items={items} />);
    const nav = view.container.firstElementChild as HTMLElement;
    click(buttonOf(nav, "docs"));
    const inside = pointerdown(buttonOf(nav, "pricing"));
    expect(inside.defaultPrevented).toBe(false);
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(false);
    const outside = document.createElement("div");
    document.body.append(outside);
    pointerdown(outside);
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(true);
    view.unmount();
  });

  it("moves focus with the axis arrows, Home and End", () => {
    const view = render(<NavigationMenu items={items} />);
    const nav = view.container.firstElementChild as HTMLElement;
    const docs = buttonOf(nav, "docs");
    act(() => docs.focus());
    press(docs, "ArrowRight");
    expect(document.activeElement).toBe(buttonOf(nav, "pricing"));
    expect(buttonOf(nav, "pricing").getAttribute("tabindex")).toBe("0");
    expect(buttonOf(nav, "docs").getAttribute("tabindex")).toBe("-1");
    press(document.activeElement as Element, "End");
    expect(document.activeElement).toBe(buttonOf(nav, "about"));
    press(document.activeElement as Element, "Home");
    expect(document.activeElement).toBe(buttonOf(nav, "docs"));
    view.unmount();
  });

  it("opens with Down and moves focus into the panel, Escape returns it", () => {
    const view = render(<NavigationMenu items={items} />);
    const nav = view.container.firstElementChild as HTMLElement;
    const docs = buttonOf(nav, "docs");
    act(() => docs.focus());
    press(docs, "ArrowDown");
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(false);
    expect(document.activeElement?.tagName).toBe("A");
    expect(panelOf("docs")?.querySelector("a")).toBe(document.activeElement);
    const escape = press(document.activeElement as Element, "Escape");
    expect(escape.defaultPrevented).toBe(true);
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(true);
    expect(document.activeElement).toBe(docs);
    view.unmount();
  });

  it("moves on Up/Down and opens on Right when vertical", () => {
    const view = render(<NavigationMenu items={items} orientation="vertical" />);
    const nav = view.container.firstElementChild as HTMLElement;
    expect(nav.getAttribute("data-orientation")).toBe("vertical");
    const docs = buttonOf(nav, "docs");
    act(() => docs.focus());
    press(docs, "ArrowDown");
    expect(document.activeElement).toBe(buttonOf(nav, "pricing"));
    press(document.activeElement as Element, "ArrowRight");
    expect(panelOf("pricing")?.hasAttribute("hidden")).toBe(false);
    view.unmount();
  });

  it("positions the viewport from the open trigger and sizes it from the panel", () => {
    const view = render(<NavigationMenu items={items} />);
    const nav = view.container.firstElementChild as HTMLElement;
    const docs = buttonOf(nav, "docs");
    docs.getBoundingClientRect = () => rect(20, 10, 60, 30);
    const panel = panelOf("docs") as HTMLElement;
    panel.getBoundingClientRect = () => rect(0, 0, 320, 144);
    click(docs);
    const viewport = viewportOf();
    expect([viewport.style.marginLeft, viewport.style.marginTop]).toEqual(["20px", "48px"]);
    expect(viewport.getAttribute("data-placement")).toBe("bottom-start");
    expect(viewport.style.getPropertyValue("--viewport-width")).toBe("320px");
    expect(viewport.style.getPropertyValue("--viewport-height")).toBe("144px");
    view.unmount();
  });

  it("positions the indicator from the open trigger's box inside the bar", () => {
    const view = render(<NavigationMenu items={items} />);
    const nav = view.container.firstElementChild as HTMLElement;
    nav.getBoundingClientRect = () => rect(100, 40, 400, 30);
    const docs = buttonOf(nav, "docs");
    docs.getBoundingClientRect = () => rect(120, 45, 60, 30);
    click(docs);
    const indicator = indicatorOf();
    expect(indicator.hasAttribute("data-visible")).toBe(true);
    expect(indicator.style.getPropertyValue("--active-item-left")).toBe("20px");
    expect(indicator.style.getPropertyValue("--active-item-top")).toBe("5px");
    expect(indicator.style.getPropertyValue("--active-item-width")).toBe("60px");
    expect(indicator.style.getPropertyValue("--active-item-bottom")).toBe("35px");
    click(docs);
    expect(indicator.hasAttribute("data-visible")).toBe(false);
    view.unmount();
  });

  it("does not focus an invisible panel when a controlled host declines the open", () => {
    const onOpenChange = vi.fn();
    const view = render(
      <NavigationMenu items={items} openId="docs" onOpenChange={onOpenChange} />,
    );
    const nav = view.container.firstElementChild as HTMLElement;
    const pricing = buttonOf(nav, "pricing");
    act(() => pricing.focus());
    press(pricing, "ArrowDown");
    expect(onOpenChange).toHaveBeenCalledWith("pricing", expect.objectContaining({ reason: "item-press" }));
    // The host kept "docs" open, so the panel it never showed takes no focus.
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(false);
    expect(document.activeElement).toBe(pricing);
    view.unmount();
  });

  it("does not move focus when a controlled host declines a close", () => {
    const view = render(<NavigationMenu items={items} openId="docs" />);
    const link = panelOf("docs")?.querySelector("a") as HTMLElement;
    act(() => link.focus());
    press(link, "Escape");
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(false);
    expect(document.activeElement).toBe(link);
    view.unmount();
  });

  it("hands ref the root element, and the trigger reports the open section", () => {
    const ref = createRef<HTMLElement>();
    const view = render(<NavigationMenu items={items} ref={ref} />);
    const root = view.container.firstElementChild as HTMLElement;
    expect(ref.current).toBe(root);
    expect(buttonOf(root, "docs").getAttribute("aria-expanded")).toBe("false");
    click(buttonOf(root, "docs"));
    expect(buttonOf(root, "docs").getAttribute("aria-expanded")).toBe("true");
    view.unmount();
  });
});
