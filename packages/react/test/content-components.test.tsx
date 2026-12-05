// The content and collection statics on the headless path: one component's own
// markup, its parts' attributes, and the data-driven collections' derived states.

import { act } from "react";
import { createElement, createRef, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Avatar, AvatarFallback, AvatarImage } from "../src/avatar";
import { Badge, InlineBadge } from "../src/badge";
import { Breadcrumb } from "../src/breadcrumb";
import { Card } from "../src/card";
import { Steps } from "../src/steps";
import { Timeline } from "../src/timeline";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.innerHTML = "";
});

function mount(node: ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

function rerender(node: ReactElement): void {
  act(() => {
    root?.render(node);
  });
}

function one(host: HTMLElement, selector: string): HTMLElement {
  const element = host.querySelector<HTMLElement>(selector);
  if (element === null) {
    throw new Error("no element for " + selector);
  }
  return element;
}

describe("Badge", () => {
  it("renders one span with the component's hooks and no container", () => {
    const host = mount(createElement(Badge, { label: "Beta", variant: "secondary", size: "lg" }));
    expect(host.children.length).toBe(1);
    const badge = host.children[0] as HTMLElement;
    expect(badge.tagName).toBe("SPAN");
    expect(badge.getAttribute("data-slot")).toBe("badge");
    expect(badge.getAttribute("data-variant")).toBe("secondary");
    expect(badge.getAttribute("data-size")).toBe("lg");
    expect(badge.hasAttribute("role")).toBe(false);
    expect(badge.textContent).toBe("Beta");
  });

  it("renders the dot only when asked, hidden from the accessibility tree", () => {
    const host = mount(createElement(Badge, { label: "3", dot: true }));
    const dot = one(host, "[data-slot=badge-dot]");
    expect(dot.getAttribute("aria-hidden")).toBe("true");
    rerender(createElement(Badge, { label: "3" }));
    expect(host.querySelector("[data-slot=badge-dot]")).toBeNull();
  });

  it("accepts the host's channels and removes one that goes away", () => {
    const node = (tone: boolean): ReactElement =>
      createElement(Badge, {
        label: "New",
        className: tone ? "tone" : undefined,
        "data-tone": tone ? "quiet" : undefined,
      });
    const host = mount(node(true));
    const badge = one(host, "[data-slot=badge]");
    expect(badge.classList.contains("tone")).toBe(true);
    expect(badge.getAttribute("data-tone")).toBe("quiet");
    rerender(node(false));
    expect(badge.classList.contains("tone")).toBe(false);
    expect(badge.hasAttribute("data-tone")).toBe(false);
  });

  it("hands ref the component element", () => {
    const ref = createRef<HTMLElement>();
    const host = mount(createElement(Badge, { ref, label: "New" }));
    expect(ref.current).toBe(one(host, "[data-slot=badge]"));
  });

  it("prefers children to the label and still accepts description children", () => {
    const host = mount(createElement(Badge, { label: "ignored" }, createElement("b", null, "9")));
    expect(one(host, "[data-slot=badge]").textContent).toBe("9");
    rerender(
      createElement(Badge, { children: [{ tag: "strong", children: ["7"] }], label: "ignored" }),
    );
    expect(host.querySelector("strong")?.textContent).toBe("7");
  });

  it("keeps InlineBadge a single element inside a paragraph", () => {
    const host = mount(
      createElement("p", null, "Inbox ", createElement(InlineBadge, { label: "3", dot: true })),
    );
    const paragraph = host.children[0] as HTMLElement;
    expect(paragraph.querySelector("div")).toBeNull();
    expect(paragraph.querySelector('[data-slot="badge"]')?.textContent).toContain("3");
  });
});

describe("Avatar", () => {
  const part = (host: HTMLElement, name: string): HTMLElement | null =>
    host.querySelector<HTMLElement>('[data-part="' + name + '"]');

  it("renders the initials fallback when there is no source", () => {
    const host = mount(createElement(Avatar, { name: "Ada Lovelace" }));
    const avatar = one(host, "[data-slot=avatar]");
    expect(avatar.getAttribute("data-state")).toBe("error");
    expect(avatar.getAttribute("role")).toBe("img");
    expect(avatar.getAttribute("aria-label")).toBe("Ada Lovelace");
    expect(part(host, "initials")?.textContent).toBe("AL");
    expect(part(host, "image")).toBeNull();
  });

  it("shows the fallback until the image loads, and keeps it when the image fails", () => {
    const statuses: string[] = [];
    const reasons: string[] = [];
    const host = mount(
      createElement(Avatar, {
        src: "/ada.png",
        alt: "Ada",
        name: "Ada Lovelace",
        onStatusChange: (status, details) => {
          statuses.push(status);
          reasons.push(details.reason);
        },
      }),
    );
    const avatar = one(host, "[data-slot=avatar]");
    const image = part(host, "image") as HTMLImageElement;
    expect(image.getAttribute("src")).toBe("/ada.png");
    expect(image.getAttribute("loading")).toBe("lazy");
    // Downloading, so the picture is out of sight and names nothing yet; the
    // initials are what is on screen.
    expect(image.getAttribute("aria-hidden")).toBe("true");
    expect(image.getAttribute("style")).toContain("opacity: 0");
    expect(part(host, "initials")?.textContent).toBe("AL");
    // While nothing inside names the person, the root does.
    expect(avatar.getAttribute("aria-label")).toBe("Ada");

    act(() => {
      image.dispatchEvent(new Event("error"));
    });
    expect(statuses).toEqual(["error"]);
    expect(reasons).toEqual(["image-error"]);
    expect(avatar.getAttribute("data-state")).toBe("error");
    expect(part(host, "initials")?.textContent).toBe("AL");

    act(() => {
      image.dispatchEvent(new Event("load"));
    });
    // error is terminal: a late load from the source that failed is a race.
    expect(avatar.getAttribute("data-state")).toBe("error");
  });

  it("shows the picture alone once it has loaded", () => {
    const host = mount(
      createElement(Avatar, { src: "/ada.png", alt: "Ada", name: "Ada Lovelace" }),
    );
    const image = part(host, "image") as HTMLImageElement;
    act(() => {
      image.dispatchEvent(new Event("load"));
    });
    expect(image.hasAttribute("aria-hidden")).toBe(false);
    expect(image.getAttribute("style") ?? "").not.toContain("opacity: 0");
    expect(part(host, "initials")).toBeNull();
    // The alt is the image's label, so the root stays silent.
    expect(one(host, "[data-slot=avatar]").hasAttribute("role")).toBe(false);
  });

  it("marks the image decorative when the name labels the avatar", () => {
    const host = mount(createElement(Avatar, { src: "/ada.png", name: "Ada Lovelace" }));
    const image = part(host, "image");
    expect(image?.getAttribute("alt")).toBe("");
    expect(image?.getAttribute("aria-hidden")).toBe("true");
    expect(one(host, "[data-slot=avatar]").getAttribute("aria-label")).toBe("Ada Lovelace");
  });

  it("composes out of parts: the host's elements, both parts in the tree", () => {
    const host = mount(
      createElement(
        Avatar,
        null,
        createElement(AvatarImage, { src: "https://example.test/ada.png", alt: "Ada Lovelace" }),
        createElement(AvatarFallback, null, "AL"),
      ),
    );
    const avatar = one(host, "[data-slot=avatar]");
    expect(avatar.getAttribute("data-state")).toBe("loading");
    const image = part(host, "image") as HTMLImageElement;
    expect(image.getAttribute("alt")).toBe("Ada Lovelace");
    expect(image.getAttribute("src")).toBe("https://example.test/ada.png");
    const fallback = part(host, "initials");
    expect(fallback?.textContent).toBe("AL");
    expect(fallback?.hasAttribute("hidden")).toBe(false);

    act(() => {
      image.dispatchEvent(new Event("load"));
    });
    expect(part(host, "image")?.hasAttribute("hidden")).toBe(false);
    expect(part(host, "initials")?.hasAttribute("hidden")).toBe(true);

    act(() => {
      image.dispatchEvent(new Event("error"));
    });
    expect(part(host, "initials")?.hasAttribute("hidden")).toBe(false);
  });

  it("derives the fallback initials in composition when the host gave none", () => {
    const host = mount(
      createElement(
        Avatar,
        { name: "Grace Hopper" },
        createElement(AvatarImage, { src: "/grace.png" }),
        createElement(AvatarFallback, null),
      ),
    );
    expect(part(host, "initials")?.textContent).toBe("GH");
  });

  it("says how to wire a part used outside the composition root", () => {
    expect(() => mount(createElement(AvatarImage, { src: "/a.png" }))).toThrow(
      /must be rendered inside <Avatar>/u,
    );
  });
});

describe("Breadcrumb", () => {
  const trail = [
    { id: "root", label: "Workspace", href: "#root" },
    { id: "docs", label: "Documents", href: "#docs" },
    { id: "page", label: "Q4 planning" },
  ];

  it("renders a labelled nav with one li per entry", () => {
    const host = mount(createElement(Breadcrumb, { items: trail }));
    const nav = one(host, "[data-slot=breadcrumb]");
    expect(nav.tagName).toBe("NAV");
    expect(nav.getAttribute("aria-label")).toBe("Breadcrumb");
    expect(nav.querySelector("ol")).not.toBeNull();
    expect(nav.querySelectorAll("li")).toHaveLength(3);
    expect(nav.querySelector('a[href="#root"]')?.textContent).toBe("Workspace");
    expect(one(host, "[data-slot=breadcrumb-page]").getAttribute("aria-current")).toBe("page");
    expect(one(host, "[data-slot=breadcrumb-page]").textContent).toBe("Q4 planning");
  });

  it("puts a decorative separator between entries but not after the last", () => {
    const host = mount(createElement(Breadcrumb, { items: trail, separator: "\u203a" }));
    const separators = host.querySelectorAll("[data-slot=breadcrumb-separator]");
    expect(separators).toHaveLength(2);
    expect(separators[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(separators[0]?.textContent).toBe("\u203a");
  });

  it("reports a followed link with its event", () => {
    const onNavigate = vi.fn();
    const host = mount(createElement(Breadcrumb, { items: trail, onNavigate }));
    act(() => {
      one(host, "a").click();
    });
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(onNavigate.mock.calls[0]?.[0]).toEqual(trail[0]);
  });

  it("collapses the middle into an announced gap", () => {
    const deep = Array.from({ length: 6 }, (_, index) => ({
      id: "item-" + String(index),
      label: "Level " + String(index),
      href: "#" + String(index),
    }));
    const host = mount(createElement(Breadcrumb, { items: deep, maxItems: 4 }));
    expect(host.querySelectorAll("li")).toHaveLength(4);
    const gap = one(host, "[data-slot=breadcrumb-ellipsis]");
    expect(gap.getAttribute("aria-hidden")).toBe("true");
    expect(gap.textContent).toBe("\u2026");
  });

  it("follows a new trail", () => {
    const host = mount(createElement(Breadcrumb, { items: trail.slice(0, 2) }));
    expect(host.querySelectorAll("li")).toHaveLength(2);
    rerender(createElement(Breadcrumb, { items: trail }));
    expect(host.querySelectorAll("li")).toHaveLength(3);
  });
});

describe("Card", () => {
  it("names a titled card from its heading", () => {
    const host = mount(
      createElement(Card, { title: "Billing", description: "Update your payment method." }),
    );
    const card = one(host, "[data-slot=card]");
    expect(card.getAttribute("role")).toBe("group");
    const title = one(host, "[data-slot=card-title]");
    expect(title.textContent).toBe("Billing");
    expect(card.getAttribute("aria-labelledby")).toBe(title.id);
    expect(one(host, "[data-slot=card-description]").textContent).toBe("Update your payment method.");
    expect(card.hasAttribute("data-size")).toBe(true);
  });

  it("renders no role and no header for an untitled card", () => {
    const host = mount(createElement(Card, null, "body"));
    const card = one(host, "[data-slot=card]");
    expect(card.hasAttribute("role")).toBe(false);
    expect(card.hasAttribute("aria-labelledby")).toBe(false);
    expect(host.querySelector("[data-slot=card-header]")).toBeNull();
    expect(one(host, "[data-slot=card-content]").textContent).toBe("body");
  });

  it("renders the action and footer rows, JSX or description lists", () => {
    const host = mount(
      createElement(
        Card,
        {
          title: "Invite",
          action: createElement("button", { type: "button" }, "Open"),
          footer: [{ tag: "span", children: ["fine print"] }],
        },
        createElement("b", null, "body"),
      ),
    );
    expect(one(host, "[data-slot=card-action]").querySelector("button")?.textContent).toBe("Open");
    expect(one(host, "[data-slot=card-footer]").textContent).toBe("fine print");
    expect(one(host, "[data-slot=card-content]").querySelector("b")?.textContent).toBe("body");
  });

  it("drops the footer when the value empties", () => {
    const host = mount(createElement(Card, { footer: ["x"] }));
    expect(host.querySelector("[data-slot=card-footer]")).not.toBeNull();
    rerender(createElement(Card, { footer: [] }));
    expect(host.querySelector("[data-slot=card-footer]")).toBeNull();
  });
});

describe("Steps", () => {
  const items = [
    { id: "account", label: "Account" },
    { id: "plan", label: "Plan", description: "Pick one" },
    { id: "pay", label: "Payment" },
  ];

  it("renders a labelled list with the current step marked", () => {
    const host = mount(createElement(Steps, { items, current: "plan" }));
    const nav = one(host, "[data-slot=steps]");
    expect(nav.getAttribute("aria-label")).toBe("Steps");
    expect(nav.querySelectorAll("li")).toHaveLength(3);
    const rows = host.querySelectorAll("[data-slot=steps-step]");
    expect(rows[0]?.getAttribute("data-state")).toBe("complete");
    expect(rows[1]?.getAttribute("data-state")).toBe("current");
    expect(rows[1]?.getAttribute("aria-current")).toBe("step");
    expect(rows[0]?.querySelector("[data-slot=steps-indicator]")?.textContent).toBe("1");
    expect(one(host, "[data-slot=steps-description]").textContent).toBe("Pick one");
  });

  it("renders no buttons when no step can be selected", () => {
    const host = mount(createElement(Steps, { items, current: "plan" }));
    expect(host.querySelectorAll("button")).toHaveLength(0);
  });

  it("makes steps buttons when the host can be told, and reports the id", () => {
    const onSelect = vi.fn();
    const host = mount(createElement(Steps, { items, current: "account", onSelect }));
    const buttons = host.querySelectorAll<HTMLButtonElement>("button[data-slot=steps-step]");
    expect(buttons).toHaveLength(3);
    act(() => {
      buttons[2]?.click();
    });
    expect(onSelect).toHaveBeenCalledWith("pay");
  });

  it("does not report a disabled step", () => {
    const onSelect = vi.fn();
    const locked = [
      { id: "a", label: "A" },
      { id: "b", label: "B", disabled: true },
    ];
    const host = mount(createElement(Steps, { items: locked, current: "a", onSelect }));
    const disabled = one(host, "button[disabled]") as HTMLButtonElement;
    expect(disabled.getAttribute("aria-disabled")).toBe("true");
    act(() => {
      disabled.click();
    });
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("reports its orientation and drops an empty name", () => {
    expect(
      one(mount(createElement(Steps, { items, orientation: "vertical" })), "[data-slot=steps]")
        .getAttribute("data-orientation"),
    ).toBe("vertical");
    expect(
      one(mount(createElement(Steps, { items, label: "" })), "[data-slot=steps]").hasAttribute(
        "aria-label",
      ),
    ).toBe(false);
  });
});

describe("Timeline", () => {
  const items = [
    { id: "done", title: "Read the file", time: "2024-03-01", status: "complete" as const },
    {
      id: "running",
      title: "Writing contacts",
      description: "11,900 written.",
      time: "yesterday",
      status: "active" as const,
    },
    { id: "queued", title: "Writing companies" },
  ];

  it("renders a labelled ordered list of events", () => {
    const host = mount(createElement(Timeline, { items, label: "Import run" }));
    const list = one(host, "[data-slot=timeline]");
    expect(list.tagName).toBe("OL");
    expect(list.getAttribute("aria-label")).toBe("Import run");
    expect(list.getAttribute("data-orientation")).toBe("vertical");
    expect(host.querySelectorAll("[data-part=item]")).toHaveLength(3);
    expect(one(host, "[data-part=title]").textContent).toBe("Read the file");
  });

  it("writes the status as a word and a hook, defaulting to pending", () => {
    const host = mount(createElement(Timeline, { items }));
    const rows = host.querySelectorAll("[data-part=item]");
    expect(rows[0]?.getAttribute("data-status")).toBe("complete");
    expect(rows[2]?.getAttribute("data-status")).toBe("pending");
    const statuses = [...host.querySelectorAll("[data-part=status]")].map(
      (element) => element.textContent,
    );
    expect(statuses).toEqual(["complete", "active", "pending"]);
  });

  it("writes an ISO time into datetime and leaves display text as text", () => {
    const host = mount(createElement(Timeline, { items }));
    const times = host.querySelectorAll<HTMLTimeElement>("[data-part=time]");
    expect(times[0]?.getAttribute("datetime")).toBe("2024-03-01");
    expect(times[1]?.hasAttribute("datetime")).toBe(false);
    expect(host.querySelectorAll("[data-part=time]")).toHaveLength(2);
  });

  it("marks the last item and hides the decorative parts", () => {
    const host = mount(createElement(Timeline, { items }));
    const rows = host.querySelectorAll("[data-part=item]");
    expect(rows[2]?.hasAttribute("data-last")).toBe(true);
    expect(one(host, "[data-part=icon]").getAttribute("aria-hidden")).toBe("true");
    expect(one(host, "[data-part=connector]").getAttribute("aria-hidden")).toBe("true");
  });

  it("renders an empty list when there are no items", () => {
    const host = mount(createElement(Timeline, { items: [] }));
    expect(host.querySelectorAll("[data-part=item]")).toHaveLength(0);
    expect(host.children[0]?.tagName).toBe("OL");
  });
});
