import { describe, expect, it } from "vite-plus/test";
import { accessibleNameOf, type DescribedElement, type NameScope } from "../../src/foundation/text-name";

function el(
  tag: string,
  attributes: Readonly<Record<string, string>> = {},
  children: readonly (DescribedElement | string)[] = [],
  role?: string,
): DescribedElement {
  return role === undefined ? { tag, attributes, children } : { tag, attributes, children, role };
}

function scopeOf(entries: Readonly<Record<string, DescribedElement>>): NameScope {
  return {
    get(id: string): DescribedElement | undefined {
      return entries[id];
    },
  };
}

describe("accessibleNameOf", () => {
  it("takes aria-labelledby first, joining the targets in token order", () => {
    const node = el("button", { "aria-labelledby": "first second" }, ["ignored"]);
    const scope = scopeOf({ first: el("span", {}, ["Save"]), second: el("span", {}, ["as draft"]) });
    expect(accessibleNameOf(node, scope)).toBe("Save as draft");
  });

  it("skips an id that resolves to nothing and falls back to the next source", () => {
    const scope = scopeOf({ first: el("span", {}, ["Save"]) });
    expect(accessibleNameOf(el("button", { "aria-labelledby": "missing", "aria-label": "Keep" }, ["x"]), scope)).toBe(
      "Keep",
    );
    expect(accessibleNameOf(el("button", { "aria-labelledby": "missing" }, ["Contents"]), scope)).toBe("");
  });

  it("reads a labelledby target's own aria-label before its contents", () => {
    const scope = scopeOf({ first: el("span", { "aria-label": "Close dialog" }, ["X"]) });
    expect(accessibleNameOf(el("button", { "aria-labelledby": "first" }), scope)).toBe("Close dialog");
  });

  it("follows one labelledby hop, so a label that points back cannot loop", () => {
    const scope = scopeOf({
      first: el("span", { "aria-labelledby": "second" }, ["First text"]),
      second: el("span", {}, ["Second text"]),
    });
    expect(accessibleNameOf(el("button", { "aria-labelledby": "first" }, ["Own"]), scope)).toBe("First text");
  });

  it("points at itself without recursing", () => {
    const scope = scopeOf({ me: el("span", { "aria-labelledby": "me", "aria-label": "Self" }, []) });
    expect(accessibleNameOf(el("button", { "aria-labelledby": "me" }), scope)).toBe("Self");
  });

  it("falls back through aria-label, the native label and the contents", () => {
    expect(accessibleNameOf(el("button", { "aria-label": "Close" }, ["x"]))).toBe("Close");
    expect(accessibleNameOf({ tag: "input", label: "Email", attributes: {}, children: [] })).toBe("Email");
    expect(accessibleNameOf(el("button", {}, ["Save"], "button"))).toBe("Save");
  });

  it("does not name a generic element by its contents", () => {
    expect(accessibleNameOf(el("div", {}, ["Hello"]))).toBe("");
    expect(accessibleNameOf(el("div", { title: "Panel" }, ["Hello"]))).toBe("Panel");
  });

  it("does not repeat a field's name inside the label that names it", () => {
    const label = el("span", { id: "label" }, ["Email"]);
    const input = el("input", { type: "email" }, []);
    const described: DescribedElement = { tag: "label", attributes: {}, children: [label, input], label: "Email" };
    expect(accessibleNameOf(described)).toBe("Email");
  });

  it("uses an image's alt, and stops there when the alt is empty", () => {
    expect(accessibleNameOf(el("img", { alt: "A cat", title: "ignored" }))).toBe("A cat");
    expect(accessibleNameOf(el("img", { alt: "", title: "Decorative" }))).toBe("");
    expect(accessibleNameOf(el("img", { title: "A cat" }))).toBe("A cat");
    expect(accessibleNameOf(el("input", { type: "image", alt: "Send" }))).toBe("Send");
  });

  it("names a button-shaped input by its value, and a text input by nothing", () => {
    expect(accessibleNameOf(el("input", { type: "submit", value: "Send" }))).toBe("Send");
    expect(accessibleNameOf(el("input", { type: "reset", value: "Clear" }))).toBe("Clear");
    expect(accessibleNameOf(el("input", { type: "text", value: "typed", title: "Search" }))).toBe("Search");
    expect(accessibleNameOf(el("input", { type: "text", value: "typed", placeholder: "Search" }))).toBe("Search");
  });

  it("concatenates mixed content: text, an icon's name and a block's text", () => {
    const described = el("button", {}, [
      "Delete ",
      el("img", { alt: "file" }),
      el("span", {}, ["now"]),
      el("div", {}, ["forever"]),
    ], "button");
    expect(accessibleNameOf(described)).toBe("Delete file now forever");
  });

  it("does not glue two block children's words together", () => {
    const described = el("div", { role: "button" }, [el("div", {}, ["One"]), el("div", {}, ["Two"])], "button");
    expect(accessibleNameOf(described)).toBe("One Two");
  });

  it("names an icon from its title element inside a button", () => {
    const described = el("button", {}, ["Send", el("svg", {}, [el("title", {}, ["paper plane"])])], "button");
    expect(accessibleNameOf(described)).toBe("Send paper plane");
  });

  it("takes an svg's aria-label and skips a drawing with no name", () => {
    expect(accessibleNameOf(el("button", {}, ["Close", el("svg", { "aria-label": "dialog" }, [])], "button"))).toBe(
      "Close dialog",
    );
    expect(accessibleNameOf(el("button", {}, ["Close", el("svg", {}, [el("path", {}, [])])], "button"))).toBe("Close");
  });

  it("still names a hidden element, which is how a collapsed panel is labelled", () => {
    const scope = scopeOf({ tab: el("span", {}, ["Two"]) });
    expect(accessibleNameOf(el("div", { hidden: "", "aria-labelledby": "tab" }, ["Second"]), scope)).toBe("Two");
  });

  it("skips hidden content, including a node hidden from assistive technology", () => {
    const described = el("button", {}, [
      "Visible",
      el("span", { hidden: "" }, ["hidden"]),
      el("span", { "aria-hidden": "true" }, ["also hidden"]),
    ], "button");
    expect(accessibleNameOf(described)).toBe("Visible");
  });

  it("skips a decorative child and a nested form control", () => {
    const described = el("button", {}, [
      "Save",
      el("span", { role: "presentation" }, ["nothing"]),
      el("input", { placeholder: "nope" }, []),
    ], "button");
    expect(accessibleNameOf(described)).toBe("Save");
  });

  it("takes title before placeholder and placeholder last", () => {
    const described = el("input", { title: "Title", placeholder: "Placeholder" }, []);
    expect(accessibleNameOf(described)).toBe("Title");
    expect(accessibleNameOf(el("input", { placeholder: "Placeholder" }, []))).toBe("Placeholder");
  });

  it("collapses the whitespace the markup leaves behind", () => {
    const described = el("button", {}, ["  Save\n\u00a0  and\tcontinue  "], "button");
    expect(accessibleNameOf(described)).toBe("Save and continue");
  });

  it("stops at a depth no real element reaches", () => {
    let described: DescribedElement = el("button", {}, ["deep"], "button");
    for (let step = 0; step < 12; step += 1) {
      described = el("span", {}, [described]);
    }
    expect(accessibleNameOf(described)).toBe("");
  });

  it("answers the empty string for an element with no name source", () => {
    expect(accessibleNameOf(el("div", {}, []))).toBe("");
    expect(accessibleNameOf(el("button", {}, ["   "], "button"))).toBe("");
    expect(accessibleNameOf({ tag: "input", attributes: {} })).toBe("");
  });
});
