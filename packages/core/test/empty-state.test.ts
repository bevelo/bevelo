import { afterEach, describe, expect, it } from "vite-plus/test";
import { emptyState, headingTag } from "../src/components/empty-state";

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof emptyState>[0] = {}) {
  const instance = emptyState(options);
  document.body.append(instance.element);
  return instance;
}

describe("headingTag", () => {
  it("clamps a level into the ones a document has", () => {
    expect(headingTag(0)).toBe("h1");
    expect(headingTag(-2)).toBe("h1");
    expect(headingTag(2.9)).toBe("h2");
    expect(headingTag(7)).toBe("h6");
    expect(headingTag(Number.NaN)).toBe("h2");
  });
});

describe("empty-state", () => {
  it("renders a title as a heading and no description when there is none", () => {
    const element = mount({ title: "No projects" }).element;
    const title = element.querySelector("[data-slot=empty-state-title]");
    expect(title?.tagName).toBe("H2");
    expect(title?.textContent).toBe("No projects");
    expect(element.querySelector("[data-slot=empty-state-description]")).toBeNull();
  });

  it("takes a heading level from the host", () => {
    const element = mount({ headingLevel: 4 }).element;
    expect(element.querySelector("[data-slot=empty-state-title]")?.tagName).toBe("H4");
  });

  it("hides the illustration from the accessibility tree", () => {
    const element = mount({ icon: [{ tag: "svg", attrs: { "data-icon": "box" } }] }).element;
    expect(element.querySelector("[data-slot=empty-state-icon]")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
  });

  it("is not a live region: it is there when the page paints", () => {
    const element = mount().element;
    expect(element.hasAttribute("role")).toBe(false);
    expect(element.hasAttribute("aria-live")).toBe(false);
  });

  it("renders its description, actions and a content slot", () => {
    const instance = mount({ description: "Create one to start.", action: ["Open"] });
    const element = instance.element;
    expect(element.querySelector("[data-slot=empty-state-description]")?.textContent).toBe(
      "Create one to start.",
    );
    expect(element.querySelector("[data-slot=empty-state-action]")?.textContent).toBe("Open");
    expect(instance.slots?.content).toBe(element.querySelector("[data-slot=content]"));
  });

  it("keeps the parts in reading order", () => {
    const element = mount({
      icon: [{ tag: "svg" }],
      description: "d",
      action: [{ tag: "button", children: ["go"] }],
    }).element;
    const slots = Array.from(element.querySelectorAll("[data-slot]")).map((node) =>
      node.getAttribute("data-slot"),
    );
    expect(element.getAttribute("data-slot")).toBe("empty-state");
    expect(slots).toEqual([
      "empty-state-icon",
      "empty-state-title",
      "content",
      "empty-state-description",
      "empty-state-action",
    ]);
  });
});
