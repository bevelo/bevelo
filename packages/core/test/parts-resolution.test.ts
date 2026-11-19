import { afterEach, describe, expect, it } from "vite-plus/test";
import { create, update as updateElement } from "../src/render";
import type { Description } from "../src/render";
import { descriptionOf, partElement, partElements, watchParts } from "../src/parts";

afterEach(() => {
  document.body.innerHTML = "";
});

const TREE: Description = {
  tag: "div",
  attrs: { "data-part": "root" },
  children: [
    { tag: "button", attrs: { "data-part": "trigger", "data-value": "a" } },
    {
      tag: "ul",
      attrs: { "data-part": "list" },
      children: [
        { tag: "li", attrs: { "data-part": "option", "data-value": "one" }, children: ["One"] },
        { tag: "li", attrs: { "data-part": "option", "data-value": "two" }, children: ["Two"] },
      ],
    },
  ],
};

function mount(tree: Description = TREE): HTMLElement {
  const element = create(tree);
  document.body.append(element);
  return element;
}

describe("partElements / partElement", () => {
  it("finds marked descendants in document order, root included", () => {
    const root = mount();
    expect(partElements(root, "root")).toEqual([root]);
    expect(partElements(root, "option")).toHaveLength(2);
    expect(partElement(root, "trigger")?.textContent).toBe("");
    expect(partElement(root, { name: "option", index: 1 })?.getAttribute("data-value")).toBe("two");
  });

  it("scopes inside a named part and matches on attributes", () => {
    const root = mount();
    const list = partElement(root, "list");
    expect(list).toBeDefined();
    const scoped = partElements(root, { name: "option", scope: "list" });
    expect(scoped).toHaveLength(2);
    const matched = partElement(root, { name: "option", match: { "data-value": "one" } });
    expect(matched?.textContent).toBe("One");
    expect(partElements(root, { name: "option", scope: "trigger" })).toHaveLength(0);
  });

  it("throws when the index is past the match count", () => {
    const root = mount();
    expect(() => partElement(root, { name: "option", index: 5 })).toThrow(/out of range/);
    expect(partElement(root, { name: "missing" })).toBeUndefined();
  });

  it("resolves host markup the renderer never created", () => {
    document.body.innerHTML = `<div id="host"><span data-part="a"></span><b data-part="a"></b></div>`;
    const host = document.querySelector<HTMLElement>("#host")!;
    expect(partElements(host, "a")).toHaveLength(2);
    expect(descriptionOf(host.querySelector("span")!)).toBeUndefined();
  });
});

describe("descriptionOf", () => {
  it("returns the description the renderer stored, and tracks patches", () => {
    const root = mount();
    const button = partElement(root, "trigger")!;
    expect(descriptionOf(button)?.tag).toBe("button");
    expect(descriptionOf(button)?.attrs?.["data-value"]).toBe("a");

    // Patch through the same path a component uses.
    const described = descriptionOf(root)!;
    const patched: Description = {
      ...described,
      children: [
        { tag: "button", attrs: { "data-part": "trigger", "data-value": "b" } },
        described.children![1]!,
      ],
    };
    updateElement(root, described, patched);
    expect(descriptionOf(partElement(root, "trigger")!)?.attrs?.["data-value"]).toBe("b");
  });
});

describe("watchParts", () => {
  const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

  it("notifies once per microtask for patches and DOM changes", async () => {
    const root = mount();
    const seen: string[] = [];
    const stop = watchParts(root, () => seen.push("change"));

    // A host-side DOM change: observer microtask, then the debounced notify.
    const extra = document.createElement("i");
    extra.setAttribute("data-part", "late");
    root.append(extra);
    await tick();
    expect(seen).toEqual(["change"]);

    // A renderer patch inside the watched root.
    const described = descriptionOf(root)!;
    updateElement(root, described, {
      ...described,
      children: [...(described.children ?? []), { tag: "u", attrs: { "data-part": "new" } }],
    });
    await tick();
    expect(seen).toEqual(["change", "change"]);

    stop();
    root.append(document.createElement("s"));
    await tick();
    expect(seen).toHaveLength(2);
  });
});
