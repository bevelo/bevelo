// The server half of the description contract: the same tree, as HTML text.

import { describe, expect, it } from "vite-plus/test";
import { childrenToMarkup, toMarkup } from "../src/markup";

describe("toMarkup", () => {
  it("serialises tag, attributes and text", () => {
    expect(
      toMarkup({
        tag: "button",
        attrs: { type: "button", "aria-pressed": "false" },
        children: ["Save"],
      }),
    ).toBe('<button type="button" aria-pressed="false">Save</button>');
  });

  it("writes true as an empty attribute and drops false, null and undefined", () => {
    expect(
      toMarkup({
        tag: "input",
        attrs: { type: "text", disabled: true, hidden: false, value: undefined, title: null as never },
      }),
    ).toBe('<input type="text" disabled>');
  });

  it("writes void elements without a closing tag", () => {
    expect(toMarkup({ tag: "br" })).toBe("<br>");
    expect(toMarkup({ tag: "img", attrs: { src: "x.png", alt: "x" } })).toBe('<img src="x.png" alt="x">');
  });

  it("escapes text and attribute values", () => {
    expect(toMarkup({ tag: "p", children: ["a < b & c > d"] })).toBe("<p>a &lt; b &amp; c &gt; d</p>");
    expect(toMarkup({ tag: "p", attrs: { title: 'a "b" <c> & d' } })).toBe(
      '<p title="a &quot;b&quot; &lt;c&gt; &amp; d"></p>',
    );
  });

  it("skips null, undefined and false children, keeps numbers", () => {
    expect(
      toMarkup({
        tag: "div",
        children: [null, undefined, false, "a", 0, { tag: "span", children: ["b"] }],
      }),
    ).toBe("<div>a0<span>b</span></div>");
  });

  it("nests children recursively", () => {
    expect(
      toMarkup({
        tag: "ul",
        children: [
          { tag: "li", children: ["one"] },
          { tag: "li", children: ["two"] },
        ],
      }),
    ).toBe("<ul><li>one</li><li>two</li></ul>");
  });

  it("serialises numeric attribute values", () => {
    expect(toMarkup({ tag: "div", attrs: { tabindex: 0, "aria-level": 2 } })).toBe(
      '<div tabindex="0" aria-level="2"></div>',
    );
  });
});

describe("childrenToMarkup", () => {
  it("serialises a child list without a parent", () => {
    expect(childrenToMarkup(["a", { tag: "br" }, 1])).toBe("a<br>1");
  });

  it("is empty for no children", () => {
    expect(childrenToMarkup(undefined)).toBe("");
  });
});
