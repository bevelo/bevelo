// Server markup and the decision the client makes about it.
//
// The server half is a string; the client half is a replacement in place plus a
// focus move. Both are tested without a component, because the interesting cases
// are about trees and positions, not about any one element.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { adoptServerMarkup, renderElementMarkup } from "../src/runtime";
import type { DescribingFactory } from "../src/runtime/hydration";

afterEach(() => {
  // Every test builds its own host, so the body is cleared rather than shared.
  document.body.innerHTML = "";
});

describe("adoptServerMarkup", () => {
  it("adopts a matching root and moves focus to the node in the same place", () => {
    const host = document.createElement("div");
    host.innerHTML = '<div class="server"><button data-one>a</button><button data-two>b</button></div>';
    document.body.append(host);
    const serverSecond = host.querySelector("button:nth-child(2)");
    if (!(serverSecond instanceof HTMLButtonElement)) throw new Error("missing server button");
    serverSecond.focus();
    expect(document.activeElement).toBe(serverSecond);

    const live = document.createElement("div");
    live.innerHTML = "<button data-one>a</button><button data-two>b</button>";
    const status = adoptServerMarkup(host, live);

    expect(status).toBe("adopted");
    expect(host.firstElementChild).toBe(live);
    expect(host.querySelector(".server")).toBeNull();
    expect(document.activeElement).toBe(live.querySelector("button:nth-child(2)"));
    host.remove();
  });

  it("discards markup whose root is not what the client built", () => {
    const host = document.createElement("div");
    host.innerHTML = "<span>stale</span>trailing text";
    document.body.append(host);
    const live = document.createElement("button");
    live.textContent = "live";

    expect(adoptServerMarkup(host, live)).toBe("discarded");
    expect(host.childNodes).toHaveLength(0);
    host.remove();
  });

  it("answers `empty` and touches nothing when there is no server markup", () => {
    const host = document.createElement("div");
    host.append("authored");
    document.body.append(host);
    const live = document.createElement("button");

    expect(adoptServerMarkup(host, live)).toBe("empty");
    expect(host.firstChild?.nodeValue).toBe("authored");
    host.remove();
  });

  it("does not move focus when the live tree has no node at that position", () => {
    const host = document.createElement("div");
    host.innerHTML = "<div><button>a</button><button>b</button></div>";
    document.body.append(host);
    const second = host.querySelector("button:nth-child(2)");
    if (!(second instanceof HTMLButtonElement)) throw new Error("missing server button");
    second.focus();

    const live = document.createElement("div");
    live.innerHTML = "<button>only</button>";
    expect(adoptServerMarkup(host, live)).toBe("adopted");
    expect(document.activeElement).not.toBe(live.querySelector("button"));
    host.remove();
  });
});

describe("renderElementMarkup", () => {
  const factory = {
    describe(props: Record<string, unknown> = {}) {
      return {
        description: {
          tag: "div",
          attrs: { "data-label": String(props["label"] ?? "") },
          children: [String(props["label"] ?? "")],
        },
        dispose() {
          /* nothing to release in this fake */
        },
      };
    },
  } as unknown as DescribingFactory<Record<string, unknown>>;

  it("writes the string-form props as host attributes and the component's markup inside", () => {
    const markup = renderElementMarkup(
      factory,
      { tag: "bevelo-fake", bindings: { label: "text", count: "number", on: "boolean" } },
      { label: 'a "quoted" label', count: 4, on: true },
    );
    // Attributes come out in binding order, and the values are escaped by the
    // core serializer (there is no second escaper here to disagree with it).
    expect(markup).toBe(
      '<bevelo-fake label="a &quot;quoted&quot; label" count="4" on><div data-label="a &quot;quoted&quot; label">a "quoted" label</div></bevelo-fake>',
    );
  });

  it("leaves out an absent prop and marks hydration when asked", () => {
    const markup = renderElementMarkup(factory, { tag: "bevelo-fake", bindings: { label: "text" } }, {});
    // An empty attribute value is written as the bare name, as the DOM renderer
    // does: `data-label` and `data-label=""` are the same attribute.
    expect(markup).toBe("<bevelo-fake><div data-label></div></bevelo-fake>");

    const hydrating = renderElementMarkup(
      factory,
      { tag: "bevelo-fake", bindings: { label: "text" }, hydrate: true },
      { label: "x" },
    );
    expect(hydrating.startsWith('<bevelo-fake label="x" hydrate>')).toBe(true);
  });

  it("refuses a factory that cannot describe itself", () => {
    expect(() =>
      renderElementMarkup({} as unknown as DescribingFactory<Record<string, unknown>>, { tag: "ui-x" }, {}),
    ).toThrow(/cannot be rendered on a server/u);
  });
});
