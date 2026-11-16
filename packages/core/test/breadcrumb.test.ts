import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { breadcrumb, breadcrumbTrail } from "../src/components/breadcrumb";
import type { BreadcrumbItem } from "../src/components/breadcrumb";

afterEach(() => {
  document.body.innerHTML = "";
});

const trail: BreadcrumbItem[] = [
  { id: "home", label: "Home", href: "/" },
  { id: "a", label: "A", href: "/a" },
  { id: "b", label: "B", href: "/b" },
  { id: "c", label: "C", href: "/c" },
  { id: "d", label: "D", href: "/d" },
  { id: "now", label: "Now" },
];

function mount(options: Parameters<typeof breadcrumb>[0] = {}) {
  const instance = breadcrumb(options);
  document.body.append(instance.element);
  return instance;
}

describe("breadcrumbTrail", () => {
  it("keeps every entry that fits", () => {
    expect(breadcrumbTrail(trail.slice(0, 3), 4)).toHaveLength(3);
    expect(breadcrumbTrail(trail, 10)).toHaveLength(6);
  });

  it("keeps the root, one gap and the tail that ends where the user is", () => {
    const entries = breadcrumbTrail(trail, 3);
    expect(entries.map((entry) => entry.kind)).toEqual(["item", "gap", "item"]);
    const first = entries[0];
    const last = entries[2];
    expect(first?.kind === "item" ? first.item.id : undefined).toBe("home");
    expect(last?.kind === "item" ? last.item.id : undefined).toBe("now");
  });

  it("raises a max below three, because two slots cannot name both ends", () => {
    for (const max of [0, 1, 2, -5]) {
      const entries = breadcrumbTrail(trail, max);
      expect(entries.map((entry) => entry.kind)).toEqual(["item", "gap", "item"]);
    }
  });

  it("disables truncation for a max that is not a number", () => {
    expect(breadcrumbTrail(trail, Number.NaN)).toHaveLength(6);
    expect(breadcrumbTrail(trail, Number.POSITIVE_INFINITY)).toHaveLength(6);
  });
});

describe("breadcrumb", () => {
  it("renders a labelled nav with a list", () => {
    const element = mount({ items: trail.slice(0, 2) }).element;
    expect(element.tagName).toBe("NAV");
    expect(element.getAttribute("aria-label")).toBe("Breadcrumb");
    expect(element.querySelector("ol")).not.toBeNull();
    expect(element.querySelectorAll("li")).toHaveLength(2);
  });

  it("names the current page instead of linking to it", () => {
    const element = mount({ items: trail.slice(0, 2) }).element;
    const items = element.querySelectorAll("li");
    const current = items[1]?.querySelector("[data-slot=breadcrumb-page]");
    expect(current?.getAttribute("aria-current")).toBe("page");
    expect(current?.tagName).toBe("SPAN");
    expect(items[0]?.querySelector("a")?.getAttribute("href")).toBe("/");
  });

  it("puts a decorative separator between entries but not after the last", () => {
    const element = mount({ items: trail.slice(0, 3), separator: "\u203a" }).element;
    const separators = element.querySelectorAll("[data-slot=breadcrumb-separator]");
    expect(separators).toHaveLength(2);
    expect(separators[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(separators[0]?.textContent).toBe("\u203a");
  });

  it("reports a followed link with its event, and leaves plain text alone", () => {
    const onNavigate = vi.fn();
    const items: BreadcrumbItem[] = [{ id: "root", label: "Root" }, { id: "here", label: "Here" }];
    const element = mount({ items, onNavigate }).element;
    expect(element.querySelector("a")).toBeNull();
    const linked = mount({ items: trail.slice(0, 2), onNavigate }).element;
    linked.querySelector<HTMLAnchorElement>("a")?.click();
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(onNavigate.mock.calls[0]?.[0]).toEqual(trail[0]);
  });

  it("renders a gap marker and keeps it out of the accessibility tree", () => {
    const element = mount({ items: trail, maxItems: 3 }).element;
    const gap = element.querySelector("[data-slot=breadcrumb-ellipsis]");
    expect(gap?.getAttribute("aria-hidden")).toBe("true");
    expect(element.querySelectorAll("li")).toHaveLength(3);
  });
});
