// The content and collection statics on the Solid path: one component's own
// markup, its parts' attributes, and the data-driven collections' derived states.
// The avatar's two forms (whole and composed) are both covered.

import { createSignal } from "solid-js";
import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Avatar, AvatarFallback, AvatarImage } from "../src/avatar";
import { Badge } from "../src/badge";
import { Breadcrumb } from "../src/breadcrumb";
import { Card } from "../src/card";
import { Steps } from "../src/steps";
import { Timeline } from "../src/timeline";

let dispose: (() => void) | undefined;
let container: HTMLDivElement | undefined;

function mount(node: () => JSX.Element): HTMLDivElement {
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

function one(host: HTMLElement, selector: string): HTMLElement {
  const element = host.querySelector<HTMLElement>(selector);
  if (element === null) {
    throw new Error("no element for " + selector);
  }
  return element;
}

const part = (host: HTMLElement, name: string): HTMLElement | null =>
  host.querySelector<HTMLElement>('[data-part="' + name + '"]');

describe("Badge (Solid)", () => {
  it("renders one span with the component's hooks and no container", () => {
    const host = mount(() => <Badge label="Beta" variant="secondary" size="lg" />);
    expect(host.children.length).toBe(1);
    const badge = host.children[0] as HTMLElement;
    expect(badge.tagName).toBe("SPAN");
    expect(badge.getAttribute("data-slot")).toBe("badge");
    expect(badge.getAttribute("data-variant")).toBe("secondary");
    expect(badge.getAttribute("data-size")).toBe("lg");
    expect(badge.textContent).toBe("Beta");
  });

  it("renders the dot only when asked, hidden from the accessibility tree", () => {
    const host = mount(() => <Badge label="3" dot />);
    expect(one(host, "[data-slot=badge-dot]").getAttribute("aria-hidden")).toBe("true");
  });

  it("follows a signal-driven variant and label without gaining a node", () => {
    const [variant, setVariant] = createSignal<"default" | "destructive">("default");
    const [label, setLabel] = createSignal("Live");
    const host = mount(() => (
      <div>
        <button
          data-host
          type="button"
          onclick={() => {
            setVariant("destructive");
            setLabel("Down");
          }}
        >
          host
        </button>
        <Badge label={label()} variant={variant()} />
      </div>
    ));
    const badge = one(host, "[data-slot=badge]");
    one(host, "[data-host]").click();
    expect(one(host, "[data-slot=badge]")).toBe(badge);
    expect(badge.getAttribute("data-variant")).toBe("destructive");
    expect(badge.textContent).toBe("Down");
  });

  it("joins the host's class and keeps it reactive", () => {
    const [tone, setTone] = createSignal("quiet");
    const host = mount(() => (
      <div>
        <button data-host type="button" onclick={() => setTone("loud")}>
          host
        </button>
        <Badge label="x" class={tone()} />
      </div>
    ));
    const badge = one(host, "[data-slot=badge]");
    expect(badge.classList.contains("quiet")).toBe(true);
    one(host, "[data-host]").click();
    expect(badge.classList.contains("loud")).toBe(true);
  });
});

describe("Avatar (Solid)", () => {
  it("renders the initials fallback when there is no source", () => {
    const host = mount(() => <Avatar name="Ada Lovelace" />);
    const avatar = one(host, "[data-slot=avatar]");
    expect(avatar.getAttribute("data-state")).toBe("error");
    expect(avatar.getAttribute("role")).toBe("img");
    expect(avatar.getAttribute("aria-label")).toBe("Ada Lovelace");
    expect(part(host, "initials")?.textContent).toBe("AL");
    expect(part(host, "image")).toBeNull();
  });

  it("shows the initials while the image loads and after it fails", () => {
    const host = mount(() => (
      <Avatar src="/a-file-that-is-not-there.png" name="Mira Patel" />
    ));
    const avatar = one(host, "[data-slot=avatar]");
    const image = part(host, "image") as HTMLImageElement;
    expect(image.getAttribute("loading")).toBe("lazy");
    expect(avatar.getAttribute("data-state")).toBe("loading");
    expect(part(host, "initials")?.textContent).toBe("MP");
    image.dispatchEvent(new Event("error"));
    expect(avatar.getAttribute("data-state")).toBe("error");
    expect(part(host, "initials")?.textContent).toBe("MP");
  });

  it("composes out of parts: the host's elements, both parts in the tree", () => {
    const host = mount(() => (
      <Avatar>
        <AvatarImage src="https://example.test/ada.png" alt="Ada Lovelace" />
        <AvatarFallback>AL</AvatarFallback>
      </Avatar>
    ));
    const avatar = one(host, "[data-slot=avatar]");
    const image = part(host, "image") as HTMLImageElement;
    expect(image.getAttribute("src")).toBe("https://example.test/ada.png");
    expect(image.getAttribute("alt")).toBe("Ada Lovelace");
    expect(part(host, "initials")?.textContent).toBe("AL");
    expect(part(host, "initials")?.hasAttribute("hidden")).toBe(false);

    image.dispatchEvent(new Event("load"));
    expect(avatar.getAttribute("data-state")).toBe("loaded");
    expect(part(host, "image")?.hasAttribute("hidden")).toBe(false);
    expect(part(host, "initials")?.hasAttribute("hidden")).toBe(true);

    image.dispatchEvent(new Event("error"));
    expect(avatar.getAttribute("data-state")).toBe("error");
    expect(part(host, "initials")?.hasAttribute("hidden")).toBe(false);
  });

  it("derives the fallback initials in composition when the host gave none", () => {
    const host = mount(() => (
      <Avatar name="Grace Hopper">
        <AvatarImage src="/grace.png" />
        <AvatarFallback />
      </Avatar>
    ));
    expect(part(host, "initials")?.textContent).toBe("GH");
  });

  it("carries the size and the eager loading hook", () => {
    const host = mount(() => <Avatar name="Ada" size="sm" loading={false} />);
    expect(one(host, "[data-slot=avatar]").getAttribute("data-size")).toBe("sm");
    const eager = mount(() => <Avatar src="/ada.png" loading={false} />);
    expect((part(eager, "image") as HTMLImageElement).getAttribute("loading")).toBe("eager");
  });

  it("says how to wire a part used outside the composition root", () => {
    expect(() => mount(() => <AvatarImage src="/a.png" />)).toThrow(
      /must be rendered inside <Avatar>/u,
    );
  });
});

describe("Breadcrumb (Solid)", () => {
  const trail = [
    { id: "root", label: "Workspace", href: "#root" },
    { id: "docs", label: "Documents", href: "#docs" },
    { id: "page", label: "Q4 planning" },
  ];

  it("renders a labelled nav with one li per entry", () => {
    const host = mount(() => <Breadcrumb items={trail} />);
    const nav = one(host, "[data-slot=breadcrumb]");
    expect(nav.tagName).toBe("NAV");
    expect(nav.getAttribute("aria-label")).toBe("Breadcrumb");
    expect(host.querySelectorAll("li")).toHaveLength(3);
    expect(host.querySelector('a[href="#root"]')?.textContent).toBe("Workspace");
    expect(one(host, "[data-slot=breadcrumb-page]").textContent).toBe("Q4 planning");
  });

  it("puts a decorative separator between entries but not after the last", () => {
    const host = mount(() => <Breadcrumb items={trail} separator="›" />);
    const separators = host.querySelectorAll("[data-slot=breadcrumb-separator]");
    expect(separators).toHaveLength(2);
    expect(separators[0]?.textContent).toBe("›");
    expect(separators[0]?.getAttribute("aria-hidden")).toBe("true");
  });

  it("reports a followed link with its event", () => {
    const onNavigate = vi.fn();
    const host = mount(() => <Breadcrumb items={trail} onNavigate={onNavigate} />);
    one(host, "a").click();
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(onNavigate.mock.calls[0]?.[0]).toEqual(trail[0]);
  });

  it("collapses the middle into an announced gap", () => {
    const deep = Array.from({ length: 6 }, (_, index) => ({
      id: "item-" + String(index),
      label: "Level " + String(index),
      href: "#" + String(index),
    }));
    const host = mount(() => <Breadcrumb items={deep} maxItems={4} />);
    expect(host.querySelectorAll("li")).toHaveLength(4);
    const gap = one(host, "[data-slot=breadcrumb-ellipsis]");
    expect(gap.getAttribute("aria-hidden")).toBe("true");
    expect(gap.textContent).toBe("…");
  });
});

describe("Card (Solid)", () => {
  it("names a titled card from its heading", () => {
    const host = mount(() => <Card title="Billing" description="Update your payment method." />);
    const card = one(host, "[data-slot=card]");
    expect(card.getAttribute("role")).toBe("group");
    const title = one(host, "[data-slot=card-title]");
    expect(title.textContent).toBe("Billing");
    expect(card.getAttribute("aria-labelledby")).toBe(title.id);
  });

  it("renders no role and no header for an untitled card", () => {
    const host = mount(() => <Card>body</Card>);
    const card = one(host, "[data-slot=card]");
    expect(card.hasAttribute("role")).toBe(false);
    expect(host.querySelector("[data-slot=card-header]")).toBeNull();
    expect(one(host, "[data-slot=card-content]").textContent).toBe("body");
  });

  it("renders the action and footer rows, JSX or description lists", () => {
    const host = mount(() => (
      <Card
        title="Invite"
        action={<button type="button">Open</button>}
        footer={[{ tag: "span", children: ["fine print"] }]}
      >
        <b>body</b>
      </Card>
    ));
    expect(one(host, "[data-slot=card-action]").querySelector("button")?.textContent).toBe("Open");
    expect(one(host, "[data-slot=card-footer]").textContent).toBe("fine print");
    expect(one(host, "[data-slot=card-content]").querySelector("b")?.textContent).toBe("body");
  });
});

describe("Steps (Solid)", () => {
  const items = [
    { id: "account", label: "Account" },
    { id: "plan", label: "Plan", description: "Pick one" },
    { id: "pay", label: "Payment" },
  ];

  it("renders a labelled list with the current step marked", () => {
    const host = mount(() => <Steps items={items} current="plan" />);
    const nav = one(host, "[data-slot=steps]");
    expect(nav.getAttribute("aria-label")).toBe("Steps");
    expect(nav.querySelectorAll("li")).toHaveLength(3);
    const rows = host.querySelectorAll("[data-slot=steps-step]");
    expect(rows[0]?.getAttribute("data-state")).toBe("complete");
    expect(rows[1]?.getAttribute("aria-current")).toBe("step");
    expect(rows[0]?.querySelector("[data-slot=steps-indicator]")?.textContent).toBe("1");
    expect(one(host, "[data-slot=steps-description]").textContent).toBe("Pick one");
  });

  it("renders no buttons when no step can be selected", () => {
    const host = mount(() => <Steps items={items} current="plan" />);
    expect(host.querySelectorAll("button")).toHaveLength(0);
  });

  it("makes steps buttons when the host can be told, and reports the id", () => {
    const onSelect = vi.fn();
    const host = mount(() => <Steps items={items} current="account" onSelect={onSelect} />);
    const buttons = host.querySelectorAll<HTMLButtonElement>("button[data-slot=steps-step]");
    expect(buttons).toHaveLength(3);
    buttons[2]?.click();
    expect(onSelect).toHaveBeenCalledWith("pay");
  });

  it("does not report a disabled step", () => {
    const onSelect = vi.fn();
    const locked = [
      { id: "a", label: "A" },
      { id: "b", label: "B", disabled: true },
    ];
    const host = mount(() => <Steps items={locked} current="a" onSelect={onSelect} />);
    const disabled = one(host, "button[disabled]") as HTMLButtonElement;
    expect(disabled.getAttribute("aria-disabled")).toBe("true");
    disabled.click();
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe("Timeline (Solid)", () => {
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
    const host = mount(() => <Timeline items={items} label="Import run" />);
    const list = one(host, "[data-slot=timeline]");
    expect(list.tagName).toBe("OL");
    expect(list.getAttribute("aria-label")).toBe("Import run");
    expect(host.querySelectorAll("[data-part=item]")).toHaveLength(3);
    expect(one(host, "[data-part=title]").textContent).toBe("Read the file");
  });

  it("writes the status as a word and a hook, defaulting to pending", () => {
    const host = mount(() => <Timeline items={items} />);
    const rows = host.querySelectorAll("[data-part=item]");
    expect(rows[0]?.getAttribute("data-status")).toBe("complete");
    expect(rows[2]?.getAttribute("data-status")).toBe("pending");
    const statuses = [...host.querySelectorAll("[data-part=status]")].map(
      (element) => element.textContent,
    );
    expect(statuses).toEqual(["complete", "active", "pending"]);
  });

  it("writes an ISO time into datetime and leaves display text as text", () => {
    const host = mount(() => <Timeline items={items} />);
    const times = host.querySelectorAll<HTMLTimeElement>("[data-part=time]");
    expect(times[0]?.getAttribute("datetime")).toBe("2024-03-01");
    expect(times[1]?.hasAttribute("datetime")).toBe(false);
  });

  it("reports a horizontal orientation", () => {
    const host = mount(() => <Timeline items={items} orientation="horizontal" />);
    expect(one(host, "[data-slot=timeline]").getAttribute("data-orientation")).toBe("horizontal");
  });

  it("marks the last item and renders an empty list", () => {
    const host = mount(() => <Timeline items={items} />);
    expect(host.querySelectorAll("[data-part=item]")[2]?.hasAttribute("data-last")).toBe(true);
    expect(one(host, "[data-part=connector]").getAttribute("aria-hidden")).toBe("true");

    dispose?.();
    dispose = undefined;
    document.body.innerHTML = "";
    const empty = mount(() => <Timeline items={[]} />);
    expect(empty.querySelectorAll("[data-part=item]")).toHaveLength(0);
    expect(empty.children[0]?.tagName).toBe("OL");
  });
});
